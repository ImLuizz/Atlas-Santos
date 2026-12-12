from datetime import UTC

from app.modules.auth.models import User, UserRole
from app.modules.photos.models import Photo, PhotoStatus
from app.modules.photos.schemas import PhotoResponse
from sqlalchemy import select


def mapped_photos(team_id=None, travel_day=None):
    query = select(Photo).where(
        Photo.status == PhotoStatus.APPROVED,
        Photo.removed_at.is_(None),
        Photo.location_authorized.is_(True),
        Photo.latitude.is_not(None),
        Photo.longitude.is_not(None),
    )
    if team_id:
        query = query.where(Photo.team_id == team_id)
    if travel_day:
        query = query.where(Photo.travel_day == travel_day)
    return query


def photo_response(photo: Photo) -> PhotoResponse:
    show_location = (
        photo.status == PhotoStatus.APPROVED
        and photo.removed_at is None
        and photo.location_authorized
        and photo.latitude is not None
        and photo.longitude is not None
    )
    captured = photo.captured_at
    if captured is not None and captured.utcoffset() is None:
        captured = captured.replace(tzinfo=UTC)
    return PhotoResponse(
        id=photo.id,
        owner_id=photo.owner_id,
        team_id=photo.team_id,
        status=photo.status,
        caption=photo.caption,
        reflection=photo.reflection,
        ai_description=photo.ai_description,
        rejection_reason=photo.rejection_reason,
        captured_at=captured,
        latitude=photo.latitude if show_location else None,
        longitude=photo.longitude if show_location else None,
        travel_day=photo.travel_day,
        theme_id=photo.theme_id,
    )


def gallery_query(user: User, include_pending: bool):
    query = select(Photo).where(
        Photo.status != PhotoStatus.REMOVED, Photo.removed_at.is_(None)
    )
    if not include_pending or user.role == UserRole.PARTICIPANTE:
        query = query.where(Photo.status == PhotoStatus.APPROVED)
    elif user.role == UserRole.CAPITAO:
        query = query.where(
            (Photo.status == PhotoStatus.APPROVED) | (Photo.team_id == user.team_id)
        )
    return query


def can_view_image(user: User, photo: Photo) -> bool:
    if photo.status == PhotoStatus.REMOVED or photo.removed_at is not None:
        return False
    allowed = photo.status == PhotoStatus.APPROVED or photo.owner_id == user.id
    if user.role == UserRole.CAPITAO:
        allowed = allowed or user.team_id == photo.team_id
    if user.role == UserRole.ADMINISTRACAO:
        allowed = True
    return allowed
