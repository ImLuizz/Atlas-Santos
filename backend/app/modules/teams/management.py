from app.core.config import settings
from app.core.security import hash_password
from app.db.audit import AuditLog
from app.db.session import get_db
from app.modules.auth.dependencies import active_accounts, require_roles
from app.modules.auth.models import (
    MAX_PHOTO_QUOTA,
    STUDENT_PHOTO_QUOTA,
    ParticipantKind,
    User,
    UserRole,
    photo_quota_ceiling,
)
from app.modules.photos.models import Photo, PhotoStatus
from app.modules.teams.models import Team
from fastapi import APIRouter, Depends, HTTPException
from pydantic import BaseModel, Field
from sqlalchemy import func, select
from sqlalchemy.ext.asyncio import AsyncSession

router = APIRouter()


class TeamCreate(BaseModel):
    name: str = Field(min_length=2, max_length=120)
    atlas_name: str | None = Field(default=None, max_length=120)


class TeamResponse(BaseModel):
    id: str
    name: str
    atlas_name: str | None


class UserCreate(BaseModel):
    email: str = Field(max_length=255)
    name: str = Field(min_length=2, max_length=160)
    role: UserRole
    participant_kind: ParticipantKind
    team_id: str | None = None
    photo_quota: int | None = Field(default=None, ge=1, le=MAX_PHOTO_QUOTA)


def validate_quota(quota: int, kind: ParticipantKind) -> int:
    ceiling = photo_quota_ceiling(kind)
    if quota > ceiling:
        raise HTTPException(
            status_code=422,
            detail=f"A cota de estudantes pode ser de até {ceiling} fotografias.",
        )
    return quota


@router.post("/users", response_model=dict)
async def create_user(
    payload: UserCreate,
    db: AsyncSession = Depends(get_db),
    actor: User = Depends(require_roles(UserRole.ADMINISTRACAO)),
):
    existing = (
        await db.execute(
            select(User).where(User.email == payload.email.strip().lower())
        )
    ).scalar_one_or_none()
    if existing:
        raise HTTPException(
            status_code=409, detail="Já existe uma conta com este e-mail."
        )
    default_quota = (
        STUDENT_PHOTO_QUOTA
        if payload.participant_kind == ParticipantKind.ESTUDANTE
        else settings.DEFAULT_PHOTO_QUOTA
    )
    quota = validate_quota(
        payload.photo_quota if payload.photo_quota is not None else default_quota,
        payload.participant_kind,
    )
    import secrets

    temporary_password = secrets.token_urlsafe(12)
    user = User(
        email=payload.email.strip().lower(),
        name=payload.name,
        role=payload.role,
        participant_kind=payload.participant_kind,
        team_id=payload.team_id,
        photo_quota=quota,
        password_hash=hash_password(temporary_password),
    )
    db.add(user)
    await db.flush()
    db.add(
        AuditLog(
            actor_id=actor.id,
            action="user_created",
            entity_type="user",
            entity_id=user.id,
            details={"role": user.role.value, "team_id": user.team_id},
        )
    )
    await db.commit()
    await db.refresh(user)
    return {
        "id": user.id,
        "email": user.email,
        "name": user.name,
        "role": user.role.value,
        "team_id": user.team_id,
        "temporary_password": temporary_password,
        "delivery": "mock-email-service",
    }


@router.get("", response_model=list[TeamResponse])
async def list_teams(
    db: AsyncSession = Depends(get_db),
    _user: User = Depends(
        require_roles(UserRole.PARTICIPANTE, UserRole.CAPITAO, UserRole.ADMINISTRACAO)
    ),
):
    teams = (await db.execute(select(Team).order_by(Team.name))).scalars().all()
    return [TeamResponse(id=t.id, name=t.name, atlas_name=t.atlas_name) for t in teams]


@router.post("", response_model=TeamResponse)
async def create_team(
    payload: TeamCreate,
    db: AsyncSession = Depends(get_db),
    actor: User = Depends(require_roles(UserRole.ADMINISTRACAO)),
):
    team = Team(
        name=payload.name,
        atlas_name=payload.atlas_name or f"Atlas da equipe {payload.name}",
    )
    db.add(team)
    await db.flush()
    db.add(
        AuditLog(
            actor_id=actor.id,
            action="team_created",
            entity_type="team",
            entity_id=team.id,
            details={"name": team.name},
        )
    )
    await db.commit()
    await db.refresh(team)
    return TeamResponse(
        id=team.id,
        name=team.name,
        atlas_name=team.atlas_name,
    )


@router.post("/{team_id}/captain/{user_id}", response_model=TeamResponse)
async def set_captain(
    team_id: str,
    user_id: str,
    db: AsyncSession = Depends(get_db),
    actor: User = Depends(require_roles(UserRole.ADMINISTRACAO)),
):
    team = await db.get(Team, team_id)
    user = await db.get(User, user_id)
    if team is None or user is None:
        raise HTTPException(status_code=404, detail="Equipe ou usuário não encontrado.")
    if user.team_id != team_id:
        raise HTTPException(status_code=422, detail="O usuário não pertence à equipe.")
    old_role = user.role
    previous = await db.scalar(
        select(User).where(User.team_id == team_id, User.role == UserRole.CAPITAO)
    )
    if previous and previous.id != user.id:
        previous.role = UserRole.PARTICIPANTE
        await db.flush()
    user.role = UserRole.CAPITAO
    db.add(
        AuditLog(
            actor_id=actor.id,
            action="captain_changed",
            entity_type="team",
            entity_id=team.id,
            details={"captain_id": user.id, "previous_role": old_role.value},
        )
    )
    await db.commit()
    await db.refresh(team)
    return TeamResponse(
        id=team.id,
        name=team.name,
        atlas_name=team.atlas_name,
    )


@router.get("/users")
async def users(
    db: AsyncSession = Depends(get_db),
    _admin: User = Depends(require_roles(UserRole.ADMINISTRACAO)),
):
    used = (
        select(func.count(Photo.id))
        .where(Photo.owner_id == User.id, Photo.status != PhotoStatus.REMOVED)
        .correlate(User)
        .scalar_subquery()
    )
    rows = (
        await db.execute(
            active_accounts().add_columns(used).order_by(User.name, User.id)
        )
    ).all()
    return [
        {
            "id": u.id,
            "name": u.name,
            "email": u.email,
            "role": u.role,
            "participant_kind": u.participant_kind,
            "team_id": u.team_id,
            "photo_quota": u.effective_photo_quota,
            "max_photo_quota": photo_quota_ceiling(u.participant_kind),
            "used": count,
        }
        for u, count in rows
    ]


class QuotaChange(BaseModel):
    photo_quota: int = Field(ge=1, le=MAX_PHOTO_QUOTA)


@router.patch("/users/{user_id}/quota")
async def update_quota(
    user_id: str,
    payload: QuotaChange,
    db: AsyncSession = Depends(get_db),
    admin: User = Depends(require_roles(UserRole.ADMINISTRACAO)),
):
    user = await db.scalar(active_accounts().where(User.id == user_id))
    if user is None:
        raise HTTPException(status_code=404, detail="Participante não encontrado.")
    user.photo_quota = validate_quota(payload.photo_quota, user.participant_kind)
    db.add(
        AuditLog(
            actor_id=admin.id,
            action="quota_updated",
            entity_type="user",
            entity_id=user_id,
            details={"quota": payload.photo_quota},
        )
    )
    await db.commit()
    return {"ok": True}
