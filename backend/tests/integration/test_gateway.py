import time
from datetime import UTC, datetime, timedelta
from io import BytesIO

import pytest
from app.core import gateway
from app.core.config import Settings, settings
from app.integrations.storage.local import DiskPhotoStorage
from app.modules.auth.seed import seed_accounts
from PIL import Image
from pydantic import SecretStr, ValidationError
from sqlalchemy.ext.asyncio import async_sessionmaker

KEY = "unit-test-only-" * 3


def headers(path, session="", method="GET", offset=0, client="a" * 32):
    stamp = str(int(time.time()) + offset)
    return {
        "x-atlas-request": "1",
        "x-atlas-time": stamp,
        "x-atlas-client": client,
        "x-atlas-signature": gateway.signature(
            KEY.encode(), "proxy", stamp, method, path, client, session
        ),
    }


async def test_gateway_blocks_direct_access(async_client, monkeypatch):
    monkeypatch.setattr(settings, "ENVIRONMENT", "production")
    monkeypatch.setattr(settings, "ATLAS_GATEWAY_KEY", SecretStr(KEY))
    path = "/api/v1/auth/me"
    assert (await async_client.get(path)).status_code == 403
    assert (await async_client.get(path, headers=headers(path))).status_code == 401
    for invalid in (
        headers(path, offset=-90),
        headers(path, session="other"),
        headers("/api/v1/photos"),
        headers(path, method="POST"),
    ):
        assert (await async_client.get(path, headers=invalid)).status_code == 403
    monkeypatch.setattr(settings, "ATLAS_GATEWAY_KEY", None)
    assert (await async_client.get(path, headers=headers(path))).status_code == 403
    assert (await async_client.get("/health")).status_code == 200


async def test_login_and_one_use_large_upload(async_client, db_session, monkeypatch):
    await seed_accounts(db_session)
    disk = DiskPhotoStorage(settings.STORAGE_LOCAL_DIR)
    monkeypatch.setattr("app.modules.photos.service.photo_storage", lambda: disk)
    monkeypatch.setattr(settings, "COOKIE_SECURE", False)
    monkeypatch.setattr(settings, "ENVIRONMENT", "staging")
    monkeypatch.setattr(settings, "ATLAS_GATEWAY_KEY", SecretStr(KEY))
    monkeypatch.setattr(
        gateway,
        "async_session_factory",
        async_sessionmaker(db_session.bind, expire_on_commit=False),
    )
    login = "/api/v1/auth/login"
    response = await async_client.post(
        login,
        headers=headers(login, method="POST"),
        json={"email": "ana@atlas.test", "password": "Santos2026!"},
    )
    assert response.status_code == 200
    session = response.cookies["atlas_session"]
    path = "/api/v1/photos/upload-ticket"
    granted = await async_client.post(path, headers=headers(path, session, "POST"))
    ticket = granted.json()["ticket"]
    assert session not in ticket and KEY not in ticket
    upload = "/api/v1/photos"
    image = BytesIO()
    Image.new("RGB", (10, 10)).save(image, format="JPEG")
    photo = image.getvalue().ljust(15 * 1024 * 1024, b"\x00")

    monkeypatch.setattr(settings, "CORS_ORIGINS", ["https://atlas.test"])

    async def send(proof, **extra):
        return await async_client.post(
            upload,
            headers={
                "x-atlas-request": "1",
                "x-atlas-upload": proof,
                "origin": "https://atlas.test",
                "sec-fetch-site": "same-origin",
                **extra,
            },
            files={"file": ("foto.jpg", photo, "image/jpeg")},
        )

    assert (await send(gateway.upload_ticket("another"))).status_code == 403
    with monkeypatch.context() as m:
        before = time.time() - gateway.TICKET_SECONDS - 5
        m.setattr(gateway.time, "time", lambda: before)
        expired = gateway.upload_ticket(session)
    assert (await send(expired)).status_code == 403
    # Uma origem rejeitada não pode gastar a autorização de um envio válido.
    assert (await send(ticket, origin="https://atlas.test.other")).status_code == 403
    assert (await send(ticket, **{"sec-fetch-site": "same-site"})).status_code == 403
    assert (await send(ticket, **{"x-atlas-request": "0"})).status_code == 403
    monkeypatch.setattr(settings, "ATLAS_GATEWAY_KEY", SecretStr("new-only-" * 5))
    monkeypatch.setattr(settings, "ATLAS_GATEWAY_PREVIOUS_KEY", SecretStr(KEY))
    assert (await send(ticket)).status_code == 403
    monkeypatch.setattr(
        settings,
        "ATLAS_GATEWAY_PREVIOUS_UNTIL",
        datetime.now(UTC) + timedelta(minutes=5),
    )
    assert (await send(ticket)).status_code == 200
    assert (await send(ticket)).status_code == 403


async def test_gateway_rotation_has_a_deadline(async_client, monkeypatch):
    new = "next-test-only-" * 3
    now = datetime.now(UTC)
    with pytest.raises(ValidationError):
        Settings(ATLAS_GATEWAY_PREVIOUS_UNTIL=now + timedelta(hours=2))
    with pytest.raises(ValidationError):
        Settings(ATLAS_GATEWAY_PREVIOUS_UNTIL="2026-01-01T12:00:00")
    monkeypatch.setattr(settings, "ENVIRONMENT", "production")
    monkeypatch.setattr(settings, "ATLAS_GATEWAY_KEY", SecretStr(new))
    monkeypatch.setattr(settings, "ATLAS_GATEWAY_PREVIOUS_KEY", SecretStr(KEY))
    monkeypatch.setattr(
        settings, "ATLAS_GATEWAY_PREVIOUS_UNTIL", now + timedelta(seconds=20)
    )
    path = "/api/v1/auth/me"
    signed = headers(path)
    assert (await async_client.get(path, headers=signed)).status_code == 401
    stamp, nonce, proof = gateway.upload_ticket("session").split(".")
    assert proof == gateway.signature(new.encode(), "upload", stamp, nonce, "session")
    with monkeypatch.context() as clock:
        clock.setattr(gateway.time, "time", lambda: now.timestamp() + 21)
        assert (await async_client.get(path, headers=signed)).status_code == 403
        assert gateway.verification_keys() == (new.encode(),)
    monkeypatch.setattr(settings, "ATLAS_GATEWAY_KEY", None)
    assert gateway.verification_keys() == ()


async def test_login_rate_limit_before_password_check(async_client, monkeypatch):
    monkeypatch.setattr(settings, "ENVIRONMENT", "production")
    monkeypatch.setattr(settings, "ATLAS_GATEWAY_KEY", SecretStr(KEY))
    monkeypatch.setattr(settings, "LOGIN_ACCOUNT_PER_MINUTE", 1)
    monkeypatch.setattr(settings, "LOGINS_PER_MINUTE", 3)
    path = "/api/v1/auth/login"

    async def attempt(email, client="b" * 32):
        return await async_client.post(
            path,
            headers=headers(path, method="POST", client=client),
            json={"email": email, "password": "local-password"},
        )

    assert (await attempt("student@example.org")).status_code == 401
    response = await attempt("Student@example.org")
    assert response.status_code == 429 and int(response.headers["Retry-After"]) > 0
    assert (await attempt("another@example.org")).status_code == 401
    assert (await attempt("third@example.org")).status_code == 429
    assert (await attempt("student@example.org", "c" * 32)).status_code == 401


async def test_request_limit_expires(async_client, monkeypatch):
    monkeypatch.setattr(settings, "ENVIRONMENT", "production")
    monkeypatch.setattr(settings, "ATLAS_GATEWAY_KEY", SecretStr(KEY))
    monkeypatch.setattr(settings, "REQUESTS_PER_MINUTE", 1)
    path = "/api/v1/auth/me"
    signed = headers(path, client="d" * 32)
    assert (await async_client.get(path, headers=signed)).status_code == 401
    assert (await async_client.get(path, headers=signed)).status_code == 429
    after = time.monotonic() + 61
    monkeypatch.setattr("app.core.rate_limit.monotonic", lambda: after)
    assert (await async_client.get(path, headers=signed)).status_code == 401
