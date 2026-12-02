from functools import lru_cache

from app.core.config import settings
from app.integrations.storage.local import DiskPhotoStorage
from app.integrations.storage.s3 import S3ObjectStorage


@lru_cache
def photo_storage():
    if settings.STORAGE_ENDPOINT_URL:
        return S3ObjectStorage()
    if settings.ENVIRONMENT not in {"development", "test"}:
        raise RuntimeError("Configure o bucket privado de fotografias.")
    return DiskPhotoStorage(settings.STORAGE_LOCAL_DIR)
