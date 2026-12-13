from unittest.mock import Mock

import pytest
from app.core.config import settings
from app.integrations.storage import backup
from app.integrations.storage.local import DiskPhotoStorage
from app.integrations.storage.provider import photo_storage
from app.modules.auth.models import User
from app.modules.auth.seed import seed_accounts
from app.modules.photos.models import Photo, PhotoStatus
from sqlalchemy import select
from sqlalchemy.ext.asyncio import async_sessionmaker


async def test_no_automatic_spending(monkeypatch, tmp_path):
    monkeypatch.setattr(settings, "PHOTO_BACKUP_ENABLED", False)
    client = Mock()
    monkeypatch.setattr(backup, "S3ObjectStorage", client)
    await backup.run_backup()
    monkeypatch.setattr(settings, "ENVIRONMENT", "production")
    with pytest.raises(RuntimeError):
        await backup.restore_isolated(tmp_path / "destination")
    client.assert_not_called()


async def test_private_mirror_and_isolated_recovery(db_session, monkeypatch, tmp_path):
    await seed_accounts(db_session)
    owner = await db_session.scalar(select(User).where(User.email == "ana@atlas.test"))
    photo = Photo(
        owner_id=owner.id,
        team_id=owner.team_id,
        status=PhotoStatus.APPROVED,
        location_authorized=True,
        original_key="originals/orla.bin",
        derived_key="derived/orla.jpg",
    )
    db_session.add(photo)
    await db_session.commit()
    sessions = async_sessionmaker(db_session.bind, expire_on_commit=False)
    monkeypatch.setattr(backup, "async_session_factory", sessions)
    monkeypatch.setattr(settings, "PHOTO_BACKUP_ENABLED", True)
    source = photo_storage()
    archive = DiskPhotoStorage(str(tmp_path / "archive"))
    monkeypatch.setattr(backup, "S3ObjectStorage", lambda backup: archive)
    await source.put(photo.original_key, b"original")
    await source.put(photo.derived_key, b"preview")
    await backup.run_backup()
    assert await backup.last_backup(db_session)
    await source.delete_object(photo.original_key)
    await backup.restore_isolated(tmp_path / "restore")
    target = DiskPhotoStorage(str(tmp_path / "restore"))
    assert await target.get(photo.original_key) == b"original"
    assert await target.get(photo.derived_key) == b"preview"
    assert await source.get(photo.original_key) is None
    with pytest.raises(ValueError, match="destino"):
        await backup.restore(photo, archive, target)
    photo.location_authorized = False
    with pytest.raises(ValueError, match="consentimento"):
        await backup.restore(photo, archive, target)
    photo.location_authorized = True
    await archive.put(backup.PREFIX + photo.original_key, b"incorrect")
    with pytest.raises(ValueError, match="integridade"):
        await backup.restore(photo, archive, target)
    photo.status = PhotoStatus.REJECTED
    await backup.mirror(photo, source, archive)
    assert not await archive.get(backup.PREFIX + photo.original_key)
    assert not await archive.get(backup.PREFIX + photo.derived_key)
    # Uma versão antiga do banco ainda marca a foto como aprovada.
    photo.status = PhotoStatus.APPROVED
    assert not await backup.restore(photo, archive, target)
