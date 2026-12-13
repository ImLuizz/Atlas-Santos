"""Cópia privada incremental e conferência isolada, sem gravar no banco restaurado."""

import argparse
import asyncio
import json
import logging
from datetime import UTC, datetime, timedelta
from hashlib import sha256
from pathlib import Path

from app.core.config import settings
from app.db import metadata as _metadata  # noqa: F401
from app.db.audit import AuditLog
from app.db.session import async_session_factory
from app.integrations.storage.local import DiskPhotoStorage
from app.integrations.storage.provider import photo_storage
from app.integrations.storage.s3 import S3ObjectStorage
from app.modules.photos.models import Photo, PhotoStatus
from sqlalchemy import func, select

logger = logging.getLogger(__name__)
PREFIX = "atlas-v1/"


def active(photo):
    return photo.removed_at is None and photo.status in (
        PhotoStatus.PENDING,
        PhotoStatus.APPROVED,
    )


def identity(photo):
    return {
        "id": photo.id,
        "owner": photo.owner_id,
        "team": photo.team_id,
        "keys": [photo.original_key, photo.derived_key],
    }


def state(photo):
    return {
        **identity(photo),
        "status": photo.status.value,
        "location_authorized": photo.location_authorized,
    }


async def mirror(photo, source, archive):
    index = PREFIX + photo.id + ".json"
    raw = await archive.get(index)
    previous = json.loads(raw) if raw else {}
    keys = identity(photo)["keys"]
    if not active(photo):
        # Impede que um banco antigo reative a foto na recuperação.
        if previous.get("withdrawn") and previous.get("purged"):
            return
        await archive.put(index, b'{"withdrawn":true}')
        for key in keys:
            await archive.delete_object(PREFIX + key)
        await archive.put(index, b'{"withdrawn":true,"purged":true}')
        return

    digests = dict(previous.get("sha256", {}))
    if digests and any(previous.get(k) != v for k, v in identity(photo).items()):
        raise ValueError("Vínculo de fotografia divergente.")
    for key in keys:
        if key in digests and await archive.check_object_exists(PREFIX + key):
            continue
        data = await source.get(key)
        if not data:
            raise ValueError("Arquivo de origem indisponível.")
        digest = sha256(data).hexdigest()
        if digests.get(key, digest) != digest:
            raise ValueError("O arquivo de origem mudou.")
        await archive.put(PREFIX + key, data)
        if data != await archive.get(PREFIX + key):
            raise ValueError("Falha na conferência da cópia.")
        digests[key] = digest
    record = {**state(photo), "sha256": digests}
    if record != previous:
        await archive.put(index, json.dumps(record).encode())


async def restore(photo, archive, target):
    if not active(photo):
        return False
    raw = await archive.get(PREFIX + photo.id + ".json")
    if raw is None:
        raise ValueError("Manifesto ausente.")
    manifest = json.loads(raw)
    if manifest.get("withdrawn"):
        return False
    if any(manifest.get(k) != v for k, v in state(photo).items()):
        raise ValueError("Vínculo, publicação ou consentimento divergente.")
    verified = {}
    for key in manifest["keys"]:
        data = await archive.get(PREFIX + key)
        if not data or sha256(data).hexdigest() != manifest["sha256"][key]:
            raise ValueError("Falha de integridade da cópia.")
        if await target.check_object_exists(key):
            raise ValueError("O destino já contém arquivos.")
        verified[key] = data
    for key, data in verified.items():
        await target.put(key, data)
    return True


async def last_backup(db):
    return await db.scalar(
        select(func.max(AuditLog.created_at)).where(
            AuditLog.action == "photo_backup_complete"
        )
    )


async def run_backup():
    if not settings.PHOTO_BACKUP_ENABLED:
        return
    async with async_session_factory() as db:
        last = await last_backup(db)
        if last and last.replace(tzinfo=UTC) > datetime.now(UTC) - timedelta(days=1):
            return
        photos = (await db.scalars(select(Photo))).all()
    source = photo_storage()
    archive = S3ObjectStorage(backup=True)
    errors = 0
    for photo in sorted(photos, key=active):
        try:
            await mirror(photo, source, archive)
        except Exception as exc:
            logger.error("Falha na cópia de fotografia (%s)", type(exc).__name__)
            errors += 1
    if errors:
        raise RuntimeError("Cópia incompleta.")
    async with async_session_factory.begin() as db:
        db.add(
            AuditLog(
                action="photo_backup_complete",
                entity_type="storage",
                entity_id="atlas-v1",
            )
        )
    logger.info("Cópia das fotografias concluída.")


async def backup_loop():
    while True:
        try:
            await run_backup()
        except Exception as exc:
            logger.error("Cópia de segurança interrompida (%s)", type(exc).__name__)
        await asyncio.sleep(3600)


async def restore_isolated(directory: Path):
    if settings.ENVIRONMENT not in {"staging", "test", "development"}:
        raise RuntimeError("Recuperação bloqueada em produção.")
    directory.mkdir(mode=0o700, parents=True, exist_ok=False)
    archive = S3ObjectStorage(backup=True)
    target = DiskPhotoStorage(str(directory))
    async with async_session_factory() as db:
        photos = (await db.scalars(select(Photo))).all()
    restored = 0
    for photo in photos:
        if await restore(photo, archive, target):
            restored += 1
    print(f"{restored} registros recuperados e conferidos.")


if __name__ == "__main__":
    parser = argparse.ArgumentParser()
    parser.add_argument("--restore-into", type=Path, required=True)
    asyncio.run(restore_isolated(parser.parse_args().restore_into))
