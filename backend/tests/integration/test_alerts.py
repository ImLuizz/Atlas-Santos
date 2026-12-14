from datetime import UTC, datetime, timedelta

import pytest
from app.core import alerts
from app.core.config import settings
from app.db.audit import AuditLog
from app.main import create_app
from app.modules.auth.seed import seed_accounts
from httpx import ASGITransport, AsyncClient
from sqlalchemy import select, update
from sqlalchemy.ext.asyncio import async_sessionmaker


@pytest.mark.parametrize(
    ("path", "code", "name"),
    [
        ("/api/v1/auth/login", 401, "login"),
        ("/api/v1/photos", 403, "forbidden"),
        ("/api/v1/photos", 429, "rate_limit"),
    ],
)
async def test_alert_window_and_cooldown(db_session, monkeypatch, path, code, name):
    monkeypatch.setattr(
        alerts,
        "async_session_factory",
        async_sessionmaker(db_session.bind, expire_on_commit=False),
    )
    now = 100
    monkeypatch.setattr(alerts, "monotonic", lambda: now)
    tracker = alerts.SecurityAlerts()
    limit = alerts.LIMITS[name]
    for _ in range(limit - 1):
        await tracker.observe(path, code)
        await tracker.observe("/api/v1/auth/me", 401)
    now += 61
    await tracker.observe(path, code)
    assert await alerts.recent_alerts(db_session) == []
    for _ in range(limit * 3):
        await tracker.observe(path, code)
    rows = list(await db_session.scalars(select(AuditLog)))
    assert len(rows) == 1
    assert rows[0].actor_id is None
    assert rows[0].entity_id == name
    assert rows[0].details == {"threshold_per_minute": limit}
    assert tracker.quiet_until[name] == now + alerts.COOLDOWN


async def test_public_monitor_hides_security_details(
    async_client, db_session, monkeypatch
):
    await seed_accounts(db_session)
    monkeypatch.setattr(settings, "COOKIE_SECURE", False)
    monkeypatch.setattr(
        alerts,
        "async_session_factory",
        async_sessionmaker(db_session.bind, expire_on_commit=False),
    )
    # Simula recusas em uma instância isolada. O monitor de outra instância
    # deve ler o alerta no banco sem depender do contador em memória.
    with monkeypatch.context() as env:
        env.setattr(settings, "ENVIRONMENT", "production")
        env.setattr(settings, "ATLAS_ENFORCE_GATEWAY", True)
        async with AsyncClient(
            transport=ASGITransport(app=create_app()), base_url="http://test"
        ) as client:
            for _ in range(alerts.LIMITS["forbidden"]):
                assert (await client.get("/api/v1/auth/me")).status_code == 403

    monitor = "/api/v1/health/monitor"
    result = await async_client.get(monitor)
    assert result.status_code == 503
    assert result.json() == {"status": "degraded"}
    login = await async_client.post(
        "/api/v1/auth/login",
        headers={"X-Atlas-Request": "1"},
        json={"email": "admin@atlas.test", "password": "Santos2026!"},
    )
    assert login.status_code == 200
    detail = await async_client.get("/api/v1/health/security")
    assert detail.status_code == 503
    event = detail.json()["alerts"][0]
    assert set(event) == {"category", "at"}
    assert event["category"] == "forbidden"
    await db_session.execute(
        update(AuditLog)
        .where(AuditLog.action == "security_alert")
        .values(created_at=datetime.now(UTC) - timedelta(minutes=61))
    )
    await db_session.commit()
    assert (await async_client.get(monitor)).json() == {"status": "healthy"}
