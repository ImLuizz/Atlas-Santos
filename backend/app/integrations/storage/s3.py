import asyncio

from app.core.config import settings
from app.integrations.storage.base import ObjectStorageAdapter


class S3ObjectStorage(ObjectStorageAdapter):
    """Railway Bucket adapter using the S3-compatible boto3 API."""

    def __init__(self, *, backup=False) -> None:
        import boto3

        if backup:
            bucket = settings.BACKUP_BUCKET_NAME
            endpoint = settings.BACKUP_ENDPOINT_URL
            region = settings.BACKUP_REGION
            key = settings.BACKUP_ACCESS_KEY_ID
            secret = settings.BACKUP_SECRET_ACCESS_KEY
            if (
                not bucket
                or bucket == settings.STORAGE_BUCKET_NAME
                or not endpoint
                or not endpoint.startswith("https://")
                or not key
                or not secret
                or key == settings.STORAGE_ACCESS_KEY_ID
            ):
                raise ValueError(
                    "Configure um bucket separado com credenciais próprias."
                )
        else:
            bucket = settings.STORAGE_BUCKET_NAME
            endpoint = settings.STORAGE_ENDPOINT_URL
            region = settings.STORAGE_REGION
            key = settings.STORAGE_ACCESS_KEY_ID
            secret = settings.STORAGE_SECRET_ACCESS_KEY
        kwargs: dict[str, object] = {}
        if endpoint:
            kwargs["endpoint_url"] = endpoint
        if region:
            kwargs["region_name"] = region
        if key and secret:
            kwargs["aws_access_key_id"] = key.get_secret_value()
            kwargs["aws_secret_access_key"] = secret.get_secret_value()
        self.client = boto3.client("s3", **kwargs)
        self.bucket = bucket

    async def generate_presigned_upload_url(
        self,
        object_key: str,
        expires_in_seconds: int = 600,
        max_size_bytes: int = 15 * 1024 * 1024,
    ) -> str:
        return self.client.generate_presigned_post(
            self.bucket,
            object_key,
            Fields={"acl": "private"},
            Conditions=[
                {"acl": "private"},
                ["content-length-range", 1, max_size_bytes],
            ],
            ExpiresIn=expires_in_seconds,
        )["url"]

    async def generate_presigned_download_url(
        self, object_key: str, expires_in_seconds: int = 300
    ) -> str:
        return self.client.generate_presigned_url(
            "get_object",
            Params={"Bucket": self.bucket, "Key": object_key},
            ExpiresIn=expires_in_seconds,
        )

    async def check_object_exists(self, object_key: str) -> bool:
        from botocore.exceptions import ClientError

        try:
            await asyncio.to_thread(
                self.client.head_object, Bucket=self.bucket, Key=object_key
            )
            return True
        except ClientError as exc:
            if exc.response["Error"]["Code"] in {"NoSuchKey", "404"}:
                return False
            raise

    async def put(self, key: str, content: bytes):
        await asyncio.to_thread(
            self.client.put_object, Bucket=self.bucket, Key=key, Body=content
        )

    async def get(self, key: str):
        from botocore.exceptions import ClientError

        def download():
            try:
                response = self.client.get_object(Bucket=self.bucket, Key=key)
            except ClientError as exc:
                if exc.response["Error"]["Code"] in {"NoSuchKey", "404"}:
                    return None
                raise
            stream = response["Body"]
            try:
                return stream.read()
            finally:
                stream.close()

        return await asyncio.to_thread(download)

    async def delete_object(self, object_key: str) -> bool:
        await asyncio.to_thread(
            self.client.delete_object, Bucket=self.bucket, Key=object_key
        )
        return True
