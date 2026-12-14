"""Alertas agregados por processo, sem endereços, usuários ou conteúdo enviado."""

import asyncio
import logging
from collections import deque
from datetime import UTC, datetime, timedelta
from time import monotonic
from uuid import NAMESPACE_URL, uuid5

from app.db.audit import AuditLog
from app.db.session import async_session_factory
from sqlalchemy import select
from sqlalchemy.exc import IntegrityError, SQLAlchemyError
from sqlalchemy.ext.asyncio import AsyncSession

logger = logging.getLogger(__name__)
LIMITS = {"login": 12, "forbidden": 20, "rate_limit": 10}
COOLDOWN = 15 * 60


def category(path: str, status: int) -> str | None:
    if status == 401 and path.rstrip("/") == "/api/v1/auth/login":
        return "login"
    if status == 403:
        return "forbidden"
    if status == 429:
        return "rate_limit"
    return None


class SecurityAlerts:
    def __init__(self):
        self.times = {name: deque(maxlen=limit) for name, limit in LIMITS.items()}
        self.quiet_until = {}

    async def observe(self, path: str, status: int):
        name = category(path, status)
        if not name:
            return
        now = monotonic()
        times = self.times[name]
        times.append(now)
        if (
            len(times) < LIMITS[name]
            or now - times[0] >= 60
            or now < self.quiet_until.get(name, 0)
        ):
            return
        self.quiet_until[name] = now + COOLDOWN
        logger.warning("Alerta de segurança do Atlas (%s, %d/min)", name, LIMITS[name])
        # A chave determinística deduplica alertas de réplicas no mesmo intervalo.
        bucket = int(datetime.now(UTC).timestamp()) // COOLDOWN
        row = AuditLog(
            id=str(uuid5(NAMESPACE_URL, f"atlas-alert:{name}:{bucket}")),
            action="security_alert",
            entity_type="security",
            entity_id=name,
            details={"threshold_per_minute": LIMITS[name]},
        )
        try:
            async with asyncio.timeout(2), async_session_factory.begin() as db:
                db.add(row)
        except IntegrityError:
            return
        except (SQLAlchemyError, TimeoutError):
            # Uma falha de telemetria não deve modificar a resposta de autorização.
            self.quiet_until[name] = now + 60
            logger.error("Falha ao registrar alerta de segurança (%s)", name)


async def recent_alerts(db: AsyncSession):
    rows = await db.scalars(
        select(AuditLog)
        .where(
            AuditLog.action == "security_alert",
            AuditLog.created_at >= datetime.now(UTC) - timedelta(hours=1),
        )
        .order_by(AuditLog.created_at.desc())
        .limit(20)
    )
    return [{"category": row.entity_id, "at": row.created_at} for row in rows]
