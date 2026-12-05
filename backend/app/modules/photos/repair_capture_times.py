"""Review and optionally repair the capture times of legacy uploads."""

import argparse
import asyncio
from datetime import UTC
from io import BytesIO

from app.db.session import async_session_factory
from app.integrations.storage.provider import photo_storage
from app.modules.photos.exif import EXIF_ERRORS, exif_capture_time
from app.modules.photos.models import Photo, PhotoStatus
from app.modules.routes.service import invalidate_changed_day, route_point
from PIL import Image
from sqlalchemy import select


async def repair(apply: bool) -> None:
    async with async_session_factory() as db:
        ids = list(
            await db.scalars(
                select(Photo.id).where(
                    Photo.status != PhotoStatus.REMOVED,
                    Photo.captured_at.is_not(None),
                    Photo.exif_present.is_(True),
                )
            )
        )
    found = 0
    unreadable = 0
    for photo_id in ids:
        async with async_session_factory.begin() as db:
            photo = await db.get(Photo, photo_id, with_for_update=apply)
            if (
                photo is None
                or photo.status == PhotoStatus.REMOVED
                or photo.captured_at is None
                or (photo.exif_private or {}).get("capture_source")
            ):
                continue
            try:
                content = await photo_storage().get(photo.original_key)
                if not content:
                    unreadable += 1
                    continue
                with Image.open(BytesIO(content)) as image:
                    exif = image.getexif()
                    old = exif_capture_time(exif, legacy=True)
                    corrected = exif_capture_time(exif)
            except EXIF_ERRORS:
                unreadable += 1
                continue
            captured = photo.captured_at
            if captured.utcoffset() is None:
                captured = captured.replace(tzinfo=UTC)
            if captured != old or corrected is None or captured == corrected:
                continue
            found += 1
            if apply:
                before = route_point(photo)
                photo.captured_at = corrected
                photo.exif_private = {
                    **(photo.exif_private or {}),
                    "capture_source": "exif",
                }
                await invalidate_changed_day(db, before, photo, preserve_approved=True)
    mode = "Corrigidos" if apply else "Candidatos à correção"
    print(f"{mode}: {found}. Originais indisponíveis ou ilegíveis: {unreadable}.")


if __name__ == "__main__":
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--apply", action="store_true")
    options = parser.parse_args()
    asyncio.run(repair(options.apply))
