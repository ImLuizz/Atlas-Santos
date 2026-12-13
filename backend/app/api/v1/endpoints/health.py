from datetime import UTC, datetime, timedelta
from typing import Literal

from app.core.config import settings
from app.db.session import check_db_connection, get_db
from app.integrations.storage.backup import last_backup
from app.integrations.usage import calls_today, daily_limits
from app.modules.routes.models import Route
from app.worker.models import JobRecord, JobStatus
from fastapi import APIRouter, Depends, Response
from pydantic import BaseModel, Field
from sqlalchemy import and_, or_, select
from sqlalchemy.ext.asyncio import AsyncSession

router = APIRouter()


class HealthResponse(BaseModel):
    status: Literal["healthy", "degraded"] = Field(
        description="Overall service health status"
    )
    app_name: str = Field(description="Name of the application")
    version: str = Field(description="Application semantic version")
    environment: str = Field(description="Runtime environment")
    timestamp: datetime = Field(description="Current UTC timestamp")
    database: Literal["connected", "disconnected"] = Field(
        description="Database connectivity status"
    )


@router.get(
    "/health",
    response_model=HealthResponse,
    responses={503: {"model": HealthResponse, "description": "Database unavailable"}},
    summary="Health check probe",
    description="Returns service availability, version, and database connectivity.",
)
async def get_health(
    response: Response, session: AsyncSession = Depends(get_db)
) -> HealthResponse:
    db_ok = await check_db_connection(session)
    if not db_ok:
        response.status_code = 503
    return HealthResponse(
        status="healthy" if db_ok else "degraded",
        app_name=settings.APP_NAME,
        version=settings.APP_VERSION,
        environment=settings.ENVIRONMENT,
        timestamp=datetime.now(UTC),
        database="connected" if db_ok else "disconnected",
    )


def probe(response: Response, healthy: bool):
    if not healthy:
        response.status_code = 503
    response.headers["Cache-Control"] = "no-store"
    return {"status": "healthy" if healthy else "degraded"}


@router.get("/health/queue")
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


@router.get("/health/usage")
async def check_usage(response: Response, db: AsyncSession = Depends(get_db)):
    now = datetime.now(UTC)
    for service, limit in daily_limits().items():
        if limit and (await calls_today(db, service, now)) * 5 >= limit * 4:
            return probe(response, False)
    return probe(response, True)


@router.get("/health/media-backup")
async def check_backup(response: Response, db: AsyncSession = Depends(get_db)):
    if not settings.PHOTO_BACKUP_ENABLED:
        return {"status": "disabled"}
    last = await last_backup(db)
    threshold = datetime.now(UTC) - timedelta(hours=26)
    return probe(response, last is not None and last.replace(tzinfo=UTC) >= threshold)
