from datetime import UTC, datetime, timedelta

from app.core.config import settings
from app.integrations.usage import reserve_call
from app.main import create_app
from app.modules.auth.seed import seed_accounts
from app.worker.models import JobRecord, JobStatus
from httpx import ASGITransport, AsyncClient


async def test_security_headers_and_cors(async_client):
    for path in ("/health", "/api/v1/auth/me", "/api/v1/unknown"):
        response = await async_client.get(path)
        assert "no-store" in response.headers["cache-control"]
        assert response.headers["x-content-type-options"] == "nosniff"
        assert response.headers["x-frame-options"] == "DENY"
        assert "default-src 'none'" in response.headers["content-security-policy"]

    headers = {
        "origin": settings.CORS_ORIGINS[0],
        "access-control-request-method": "POST",
        "access-control-request-headers": "x-atlas-request, x-atlas-upload",
    }
    path = "/api/v1/photos"
    assert (await async_client.options(path, headers=headers)).status_code == 200
    headers["access-control-request-headers"] = "x-atlas-signature"
    assert (await async_client.options(path, headers=headers)).status_code == 400


async def test_production_docs_off_even_with_debug(monkeypatch):
    monkeypatch.setattr(settings, "ENVIRONMENT", "production")
    monkeypatch.setattr(settings, "DEBUG", True)
    assert not settings.local_debug
    async with AsyncClient(
        transport=ASGITransport(app=create_app()), base_url="http://test"
    ) as client:
        for path in ["/docs", "/redoc", "/openapi.json"]:
            assert (await client.get(path)).status_code == 404


async def login_admin(client, db_session, monkeypatch):
    monkeypatch.setattr(settings, "COOKIE_SECURE", False)
    await seed_accounts(db_session)
    assert (await client.get("/api/v1/health/monitor")).json() == {"status": "healthy"}

    async def login(name):
        result = await client.post(
            "/api/v1/auth/login",
            headers={"X-Atlas-Request": "1"},
            json={"email": name + "@atlas.test", "password": "Santos2026!"},
        )
        assert result.status_code == 200

    details = [
        "/api/v1/health/" + s for s in ["queue", "usage", "media-backup", "security"]
    ]
    for url in details:
        assert (await client.get(url)).status_code == 401
    await login("ana")
    for url in details:
        assert (await client.get(url)).status_code == 403
    await login("admin")


async def test_route_health_minimal_and_current(async_client, db_session, monkeypatch):
    await login_admin(async_client, db_session, monkeypatch)
    path = "/api/v1/health/queue"
    assert (await async_client.get(path)).status_code == 200
    old = datetime.now(UTC) - timedelta(hours=1)
    job = JobRecord(job_type="pedestrian-route", created_at=old)
    db_session.add(job)
    await db_session.commit()
    response = await async_client.get(path)
    assert response.status_code == 503
    assert response.json() == {"status": "degraded"}
    assert (await async_client.get("/api/v1/health/monitor")).status_code == 503
    job.status = JobStatus.PROCESSING
    job.started_at = old
    await db_session.commit()
    assert (await async_client.get(path)).status_code == 503
    job.status = JobStatus.COMPLETED
    await db_session.commit()
    assert (await async_client.get(path)).status_code == 200


async def test_usage_and_optional_backup(async_client, db_session, monkeypatch):
    await login_admin(async_client, db_session, monkeypatch)
    path = "/api/v1/health/usage"
    monkeypatch.setattr(settings, "GEMINI_DAILY_LIMIT", 5)
    for _ in range(3):
        await reserve_call("gemini")
    assert (await async_client.get(path)).status_code == 200
    await reserve_call("gemini")
    assert (await async_client.get(path)).status_code == 503
    path = "/api/v1/health/media-backup"
    monkeypatch.setattr(settings, "PHOTO_BACKUP_ENABLED", False)
    assert (await async_client.get(path)).json() == {"status": "disabled"}
    monkeypatch.setattr(settings, "PHOTO_BACKUP_ENABLED", True)
    assert (await async_client.get(path)).status_code == 503
