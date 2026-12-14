from typing import Annotated
from uuid import UUID

from app.core.gateway import upload_ticket
from app.db.session import get_db
from app.integrations.storage.provider import photo_storage
from app.modules.auth.dependencies import get_current_user, require_roles
from app.modules.auth.models import User, UserRole
from app.modules.photos import curation, service
from app.modules.photos.models import Photo, PhotoStatus
from app.modules.photos.schemas import PhotoEdit, PhotoResponse
from app.modules.photos.visibility import can_view_image, gallery_query, photo_response
from fastapi import (
    APIRouter,
    Depends,
    File,
    Form,
    HTTPException,
    Query,
    Request,
    UploadFile,
)
from fastapi.responses import Response
from sqlalchemy import select
from sqlalchemy.ext.asyncio import AsyncSession

router = APIRouter()


@router.get("", response_model=list[PhotoResponse])
async def gallery(
    team_id: str | None = Query(default=None),
    travel_day: int | None = Query(default=None, ge=1, le=7),
    include_pending: bool = Query(default=False),
    db: AsyncSession = Depends(get_db),
    user: User = Depends(get_current_user),
):
    query = gallery_query(user, include_pending)
    if team_id:
        query = query.where(Photo.team_id == team_id)
    if travel_day:
        query = query.where(Photo.travel_day == travel_day)
    query = query.order_by(
        Photo.captured_at.desc().nullslast(), Photo.created_at.desc()
    )
    photos = (await db.execute(query)).scalars().all()
    return [photo_response(p) for p in photos]


@router.get("/mine", response_model=list[PhotoResponse])
async def my_photos(
    db: AsyncSession = Depends(get_db), user: User = Depends(get_current_user)
):
    photos = await db.scalars(
        select(Photo)
        .where(Photo.owner_id == user.id, Photo.status != PhotoStatus.REMOVED)
        .order_by(Photo.created_at.desc(), Photo.id)
    )
    return [photo_response(photo) for photo in photos]


@router.post("/upload-ticket")
async def authorize_upload(
    request: Request,
    _user: User = Depends(require_roles(UserRole.PARTICIPANTE, UserRole.CAPITAO)),
):
    return {"ticket": upload_ticket(request.cookies["atlas_session"])}


@router.post("", response_model=PhotoResponse)
async def upload_photo(
    file: Annotated[UploadFile, File(...)],
    caption: Annotated[str | None, Form(max_length=500)] = None,
    reflection: Annotated[str | None, Form(max_length=5000)] = None,
    theme_id: Annotated[str | None, Form()] = None,
    travel_day: Annotated[int | None, Form(ge=1, le=7)] = None,
    latitude: Annotated[float | None, Form(ge=-90, le=90)] = None,
    longitude: Annotated[float | None, Form(ge=-180, le=180)] = None,
    location_authorized: Annotated[bool, Form()] = False,
    captured_at: Annotated[str | None, Form()] = None,
    upload_id: Annotated[UUID | None, Form()] = None,
    db: AsyncSession = Depends(get_db),
    user: User = Depends(require_roles(UserRole.PARTICIPANTE, UserRole.CAPITAO)),
):
    return await service.upload_photo(
        file=file,
        location_authorized=location_authorized,
        caption=caption,
        reflection=reflection,
        theme_id=theme_id,
        travel_day=travel_day,
        latitude=latitude,
        longitude=longitude,
        captured_at=captured_at,
        upload_id=upload_id,
        db=db,
        user=user,
    )


@router.patch("/{photo_id}", response_model=PhotoResponse)
async def edit_photo(
    photo_id: str,
    payload: PhotoEdit,
    db: AsyncSession = Depends(get_db),
    user: User = Depends(get_current_user),
):
    return await service.edit_photo(
        photo_id=photo_id, payload=payload, db=db, user=user
    )


@router.delete("/{photo_id}")
async def delete_photo(
    photo_id: str,
    db: AsyncSession = Depends(get_db),
    user: User = Depends(get_current_user),
):
    return await service.delete_photo(photo_id=photo_id, db=db, user=user)


@router.get("/{photo_id}", response_model=PhotoResponse)
async def photo_detail(
    photo_id: str,
    db: AsyncSession = Depends(get_db),
    user: User = Depends(get_current_user),
):
    photo = await db.get(Photo, photo_id)
    if (
        photo is None
        or photo.status == PhotoStatus.REMOVED
        or not can_view_image(user, photo)
    ):
        raise HTTPException(status_code=404, detail="Fotografia não encontrada.")
    return photo_response(photo)


@router.get("/{photo_id}/image")
async def photo_image(
    photo_id: str,
    db: AsyncSession = Depends(get_db),
    user: User = Depends(get_current_user),
):
    photo = await db.get(Photo, photo_id)
    if photo is None or photo.status == PhotoStatus.REMOVED:
        raise HTTPException(status_code=404, detail="Fotografia não encontrada.")
    if not can_view_image(user, photo):
        raise HTTPException(
            status_code=403, detail="Fotografia não autorizada para exibição."
        )
    content = await photo_storage().get(photo.derived_key)
    if content is None:
        raise HTTPException(status_code=404, detail="Arquivo derivado não disponível.")
    return Response(
        content=content,
        media_type="image/jpeg",
        headers={"Cache-Control": "private, no-store"},
    )


router.include_router(curation.router)
