import asyncio
import logging
import re
from datetime import UTC, datetime
from io import BytesIO
from uuid import NAMESPACE_URL, UUID, uuid4, uuid5

from app.core.config import settings
from app.db.audit import AuditLog
from app.integrations.storage.provider import photo_storage
from app.modules.auth.models import User, UserRole
from app.modules.photos.exif import (
    EXIF_ERRORS,
    as_capture_utc,
    exif_capture_time,
    exif_gps,
)
from app.modules.photos.models import Photo, PhotoStatus
from app.modules.photos.schemas import PhotoEdit
from app.modules.photos.visibility import photo_response
from app.modules.routes.service import invalidate_changed_day, route_point
from fastapi import HTTPException, UploadFile
from PIL import Image, ImageOps, UnidentifiedImageError
from sqlalchemy import func, select
from sqlalchemy.ext.asyncio import AsyncSession

MAX_IMAGE_SIZE = settings.MAX_UPLOAD_SIZE_MB * 1024 * 1024
ALLOWED_FORMATS = {"JPEG", "PNG", "WEBP"}
MAX_PREVIEW_EDGE = 2560
logger = logging.getLogger(__name__)


def photo_text(value: str | None) -> str | None:
    """Preserva o texto original e as quebras de linha, sem interpretar HTML."""
    if value is None:
        return None
    if re.search(r"[\x00-\x08\x0b\x0c\x0e-\x1f\x7f-\x9f]", value):
        raise HTTPException(
            status_code=422, detail="Remova os caracteres de controle do texto."
        )
    return value.replace("\r\n", "\n").replace("\r", "\n")


def read_photo(content: bytes) -> tuple[Image.Exif, bytes]:
    try:
        with Image.open(BytesIO(content)) as source:
            if source.format not in ALLOWED_FORMATS:
                raise HTTPException(
                    status_code=415, detail="Use uma fotografia JPG, PNG ou WebP."
                )
            if (
                max(source.size) > 16_384
                or source.width * source.height > settings.MAX_UPLOAD_PIXELS
                or getattr(source, "is_animated", False)
            ):
                raise HTTPException(
                    status_code=413,
                    detail="Use uma foto estática de resolução menor.",
                )
            source.verify()
        with Image.open(BytesIO(content)) as source:
            # For large JPEGs, thumbnail uses the decoder's reduced-size mode.
            source.thumbnail((MAX_PREVIEW_EDGE, MAX_PREVIEW_EDGE))
            try:
                exif = source.getexif()
            except EXIF_ERRORS:
                logger.info("Metadados EXIF ilegíveis em fotografia válida")
                exif = Image.Exif()
            try:
                ImageOps.exif_transpose(source, in_place=True)
            except EXIF_ERRORS:
                logger.info("Orientação EXIF ilegível em fotografia válida")
            with BytesIO() as output:
                source.convert("RGB").save(output, "JPEG", quality=88, exif=b"")
                return exif, output.getvalue()
    except UnidentifiedImageError:
        logger.info("Formato de fotografia não reconhecido (%d bytes)", len(content))
        raise HTTPException(
            status_code=415,
            detail="O formato do arquivo não foi reconhecido. Abra e salve como JPG.",
        ) from None
    except (Image.DecompressionBombError, *EXIF_ERRORS) as exc:
        logger.info("Falha ao decodificar fotografia (%s)", type(exc).__name__)
        raise HTTPException(
            status_code=415,
            detail=(
                "O arquivo não pôde ser aberto. Salve uma cópia como JPG "
                "e tente novamente."
            ),
        ) from None


async def upload_photo(
    *,
    file: UploadFile,
    location_authorized: bool,
    caption: str | None,
    reflection: str | None,
    theme_id: str | None,
    travel_day: int | None,
    latitude: float | None,
    longitude: float | None,
    captured_at: str | None,
    db: AsyncSession,
    user: User,
    upload_id: UUID | None = None,
):
    if not user.team_id:
        raise HTTPException(status_code=422, detail="Usuário sem equipe vinculada.")
    caption = photo_text(caption)
    reflection = photo_text(reflection)
    content = await file.read(MAX_IMAGE_SIZE + 1)
    if len(content) > MAX_IMAGE_SIZE:
        raise HTTPException(
            status_code=413, detail="Arquivo excede o limite permitido."
        )
    if not content:
        raise HTTPException(status_code=422, detail="Arquivo vazio.")
    exif, preview = await asyncio.to_thread(read_photo, content)
    exif_present = bool(exif)
    exif_private = (
        {
            name: value if isinstance(value, str) else None
            for name, value in (("camera", exif.get(272)), ("software", exif.get(305)))
        }
        if exif_present
        else None
    )
    gps_lat, gps_lon = exif_gps(exif) if location_authorized else (None, None)
    captured = exif_capture_time(exif)
    if captured_at:
        try:
            captured = as_capture_utc(datetime.fromisoformat(captured_at))
        except ValueError:
            raise HTTPException(
                status_code=422, detail="Data de captura inválida."
            ) from None
    if captured is not None:
        exif_private = {
            **(exif_private or {}),
            "capture_source": "manual" if captured_at else "exif",
        }
    await db.refresh(user, with_for_update=True)
    photo_id = (
        uuid5(NAMESPACE_URL, f"atlas-photo:{user.id}:{upload_id}").hex
        if upload_id
        else uuid4().hex
    )
    if upload_id:
        existing = await db.get(Photo, photo_id)
        if existing is not None:
            if existing.owner_id != user.id or existing.status == PhotoStatus.REMOVED:
                raise HTTPException(
                    status_code=409, detail="Este envio já foi utilizado."
                )
            return photo_response(existing)
    count = (
        await db.execute(
            select(func.count(Photo.id)).where(
                Photo.owner_id == user.id, Photo.status != PhotoStatus.REMOVED
            )
        )
    ).scalar_one()
    if count >= user.effective_photo_quota:
        raise HTTPException(
            status_code=409,
            detail=f"Cota de {user.effective_photo_quota} fotografias atingida.",
        )
    original_key = f"originals/{user.id}/{photo_id}.bin"
    derived_key = f"derived/{user.id}/{photo_id}.jpg"
    photo = Photo(
        id=photo_id,
        owner_id=user.id,
        team_id=user.team_id,
        theme_id=theme_id,
        status=PhotoStatus.APPROVED
        if user.role == UserRole.CAPITAO
        else PhotoStatus.PENDING,
        location_authorized=location_authorized,
        original_key=original_key,
        derived_key=derived_key,
        caption=caption,
        reflection=reflection,
        captured_at=captured,
        latitude=latitude if location_authorized and latitude is not None else gps_lat,
        longitude=longitude
        if location_authorized and longitude is not None
        else gps_lon,
        travel_day=travel_day,
        exif_present=exif_present,
        exif_private=exif_private,
    )
    db.add(photo)
    db.add(
        AuditLog(
            actor_id=user.id,
            action="photo_uploaded",
            entity_type="photo",
            entity_id=photo.id,
            details={"status": photo.status.value},
        )
    )
    await invalidate_changed_day(db, None, photo)
    await db.flush()
    try:
        await photo_storage().put(original_key, content)
        await photo_storage().put(derived_key, preview)
        await db.commit()
    except Exception:
        await db.rollback()
        await photo_storage().delete_object(original_key)
        await photo_storage().delete_object(derived_key)
        raise
    await db.refresh(photo)
    return photo_response(photo)


async def edit_photo(photo_id: str, payload: PhotoEdit, db: AsyncSession, user: User):
    photo = await db.get(Photo, photo_id, with_for_update=True)
    if photo is None or photo.status == PhotoStatus.REMOVED:
        raise HTTPException(status_code=404, detail="Fotografia não encontrada.")
    if photo.owner_id != user.id:
        raise HTTPException(
            status_code=403, detail="Você só pode editar seus próprios registros."
        )
    changes = payload.model_dump(exclude_unset=True)
    for field in ("caption", "reflection", "ai_description"):
        if field in changes:
            changes[field] = photo_text(changes[field])
    if "captured_at" in changes:
        if changes["captured_at"] is not None:
            changes["captured_at"] = as_capture_utc(changes["captured_at"])
        photo.exif_private = {**(photo.exif_private or {}), "capture_source": "manual"}
    if not changes.get("location_authorized", photo.location_authorized):
        changes.update(latitude=None, longitude=None)
    location_fields = {"latitude", "longitude", "location_authorized"}
    if (
        changes
        and changes.keys() <= location_fields
        and all(getattr(photo, field) == value for field, value in changes.items())
    ):
        return photo_response(photo)
    before = route_point(photo)
    for field, value in changes.items():
        setattr(photo, field, value)
    photo.status = (
        PhotoStatus.APPROVED if user.role == UserRole.CAPITAO else PhotoStatus.PENDING
    )
    photo.rejection_reason = None
    await invalidate_changed_day(db, before, photo)
    db.add(
        AuditLog(
            actor_id=user.id,
            action="photo_edited",
            entity_type="photo",
            entity_id=photo.id,
        )
    )
    await db.commit()
    await db.refresh(photo)
    return photo_response(photo)


async def delete_photo(photo_id: str, db: AsyncSession, user: User):
    photo = await db.get(Photo, photo_id, with_for_update=True)
    if photo is None:
        raise HTTPException(status_code=404, detail="Fotografia não encontrada.")
    if user.role == UserRole.ADMINISTRACAO:
        pass
    elif photo.owner_id == user.id:
        pass
    else:
        raise HTTPException(status_code=403, detail="Permissão insuficiente.")
    if photo.status == PhotoStatus.REMOVED:
        await photo_storage().delete_object(photo.derived_key)
        await photo_storage().delete_object(photo.original_key)
        return {"ok": True}
    before = route_point(photo)
    photo.status = PhotoStatus.REMOVED
    photo.location_authorized = False
    photo.latitude = photo.longitude = None
    photo.exif_private = None
    await invalidate_changed_day(db, before, photo)
    photo.removed_at = datetime.now(UTC)
    db.add(
        AuditLog(
            actor_id=user.id,
            action="photo_removed",
            entity_type="photo",
            entity_id=photo.id,
        )
    )
    await db.commit()
    await photo_storage().delete_object(photo.derived_key)
    await photo_storage().delete_object(photo.original_key)
    return {"ok": True}
