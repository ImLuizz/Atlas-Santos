import logging
from datetime import UTC, datetime, timedelta
from typing import Literal
from zoneinfo import ZoneInfo

from app.core.config import settings
from app.db.audit import AuditLog
from app.db.session import async_session_factory
from sqlalchemy import func, select, text

logger = logging.getLogger(__name__)
LOCAL_TIME = ZoneInfo("America/Sao_Paulo")
Service = Literal["gemini", "directions"]
LOCKS = {"gemini": 703421, "directions": 703422}


class DailyLimitReached(Exception):
    pass


def daily_limits():
    return {
        "gemini": settings.GEMINI_DAILY_LIMIT,
        "directions": settings.MAPBOX_DIRECTIONS_DAILY_LIMIT,
    }


async def calls_today(db, service: Service, now: datetime):
    start = now.astimezone(LOCAL_TIME).replace(
        hour=0, minute=0, second=0, microsecond=0
    )
    return await db.scalar(
        select(func.count(AuditLog.id)).where(
            AuditLog.action == "external_request",
            AuditLog.entity_type == service,
            AuditLog.created_at >= start.astimezone(UTC),
            AuditLog.created_at < (start + timedelta(days=1)).astimezone(UTC),
        )
    )


async def reserve_call(service: Service):
    """Reserva por tentativa antes do envio, inclusive em caso de timeout."""
    limit = daily_limits()[service]
    async with async_session_factory.begin() as db:
        # A API e o worker compartilham a cota, inclusive entre réplicas.
        if db.get_bind().dialect.name == "postgresql":
            await db.execute(
                text("SELECT pg_advisory_xact_lock(:key)"), {"key": LOCKS[service]}
            )
        now = datetime.now(UTC)
        count = await calls_today(db, service, now)
        if count >= limit:
            raise DailyLimitReached(service)
        db.add(
            AuditLog(
                action="external_request",
                entity_type=service,
                entity_id=now.astimezone(LOCAL_TIME).date().isoformat(),
                created_at=now,
            )
        )
    if count + 1 in {(limit * 4 + 4) // 5, limit}:
        logger.warning(
            "Consumo de %s atingiu %d de %d chamadas diárias", service, count + 1, limit
        )
