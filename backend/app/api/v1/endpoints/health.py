from datetime import UTC, datetime, timedelta

from app.core.alerts import recent_alerts
from app.core.config import settings
from app.db.session import check_db_connection, get_db
from app.integrations.storage.backup import last_backup
from app.integrations.usage import calls_today, daily_limits
from app.modules.auth.dependencies import require_roles
from app.modules.auth.models import UserRole
from app.modules.routes.models import Route
from app.worker.models import JobRecord, JobStatus
from fastapi import APIRouter, Depends, Response
from sqlalchemy import and_, or_, select
from sqlalchemy.ext.asyncio import AsyncSession

router = APIRouter()


admin = [Depends(require_roles(UserRole.ADMINISTRACAO))]


@router.get("/health")
async def get_health(response: Response, session: AsyncSession = Depends(get_db)):
    return probe(response, await check_db_connection(session))


def probe(response: Response, healthy: bool):
    if not healthy:
        response.status_code = 503
    response.headers["Cache-Control"] = "no-store"
    return {"status": "healthy" if healthy else "degraded"}


@router.get("/health/queue", dependencies=admin)
async def check_routes(response: Response, db: AsyncSession = Depends(get_db)):
    now = datetime.now(UTC)
    stale = now - timedelta(seconds=2 * settings.JOB_TIMEOUT_SECONDS)
    blocked = await db.scalar(
        select(JobRecord.id)
        .where(
            JobRecord.job_type == "pedestrian-route",
            or_(
                and_(
                    JobRecord.status == JobStatus.QUEUED,
                    JobRecord.created_at < now - timedelta(minutes=15),
                ),
                and_(
                    JobRecord.status == JobStatus.PROCESSING,
                    or_(
                        JobRecord.started_at < stale,
                        and_(
                            JobRecord.started_at.is_(None), JobRecord.created_at < stale
                        ),
                    ),
                ),
                and_(
                    JobRecord.status == JobStatus.FAILED,
                    JobRecord.id.in_(select(Route.id)),
                ),
            ),
        )
        .limit(1)
    )
    return probe(response, blocked is None)


@router.get("/health/usage", dependencies=admin)
async def check_usage(response: Response, db: AsyncSession = Depends(get_db)):
    now = datetime.now(UTC)
    for service, limit in daily_limits().items():
        if limit and (await calls_today(db, service, now)) * 5 >= limit * 4:
            return probe(response, False)
    return probe(response, True)


@router.get("/health/media-backup", dependencies=admin)
async def check_backup(response: Response, db: AsyncSession = Depends(get_db)):
    if not settings.PHOTO_BACKUP_ENABLED:
        return {"status": "disabled"}
    last = await last_backup(db)
    threshold = datetime.now(UTC) - timedelta(hours=26)
    return probe(response, last is not None and last.replace(tzinfo=UTC) >= threshold)


@router.get("/health/security", dependencies=admin)
async def security(response: Response, db: AsyncSession = Depends(get_db)):
    alerts = await recent_alerts(db)
    return {**probe(response, not alerts), "alerts": alerts}


@router.get("/health/monitor")
async def monitor(response: Response, db: AsyncSession = Depends(get_db)):
    # O monitor só precisa saber se alguém deve intervir.
    for check in (check_routes, check_usage, check_backup, security):
        if (await check(response, db))["status"] == "degraded":
            return probe(response, False)
    return probe(response, True)
