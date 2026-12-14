import time
from io import BytesIO

from app.core import gateway
from app.core.config import settings
from app.integrations.storage.local import DiskPhotoStorage
from app.modules.auth.seed import seed_accounts
from PIL import Image
from pydantic import SecretStr
from sqlalchemy.ext.asyncio import async_sessionmaker

KEY = "unit-test-only-" * 3


def headers(path, session="", method="GET", offset=0):
    stamp = str(int(time.time()) + offset)
    client = "a" * 32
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

    async def send(proof):
        return await async_client.post(
            upload,
            headers={"x-atlas-request": "1", "x-atlas-upload": proof},
            files={"file": ("foto.jpg", photo, "image/jpeg")},
        )

    assert (await send(gateway.upload_ticket("another"))).status_code == 403
    with monkeypatch.context() as m:
        before = time.time() - gateway.TICKET_SECONDS - 5
        m.setattr(gateway.time, "time", lambda: before)
        expired = gateway.upload_ticket(session)
    assert (await send(expired)).status_code == 403
    assert (await send(ticket)).status_code == 200
    assert (await send(ticket)).status_code == 403
