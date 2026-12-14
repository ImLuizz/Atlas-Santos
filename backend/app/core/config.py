from datetime import UTC, datetime, timedelta
from typing import Literal

from pydantic import AwareDatetime, Field, SecretStr, field_validator
from pydantic_settings import BaseSettings, SettingsConfigDict


class Settings(BaseSettings):
    """Application settings with environment variable overrides."""

    model_config = SettingsConfigDict(
        env_file=".env",
        env_file_encoding="utf-8",
        extra="ignore",
    )

    # General
    ENVIRONMENT: str = Field(default="production")
    DEBUG: bool = Field(default=True)
    APP_NAME: str = Field(default="Atlas Santos API")
    APP_VERSION: str = Field(default="0.1.0")
    HOST: str = Field(default="0.0.0.0")
    PORT: int = Field(default=8000)

    # Security
    ATLAS_GATEWAY_KEY: SecretStr | None = None
    ATLAS_GATEWAY_PREVIOUS_KEY: SecretStr | None = None
    ATLAS_GATEWAY_PREVIOUS_UNTIL: AwareDatetime | None = None
    ATLAS_ENFORCE_GATEWAY: bool = True
    REQUESTS_PER_MINUTE: int = Field(default=1800, ge=1)
    LOGINS_PER_MINUTE: int = Field(default=120, ge=1)
    LOGIN_ACCOUNT_PER_MINUTE: int = Field(default=8, ge=1)
    SECRET_KEY: SecretStr | None = None
    ACCESS_TOKEN_EXPIRE_MINUTES: int = Field(default=1440, gt=0)
    COOKIE_SECURE: bool = Field(default=True)
    COOKIE_SAMESITE: Literal["lax", "strict", "none"] = "lax"

    # Database
    DATABASE_URL: str = Field(
        default="postgresql+psycopg://postgres:postgres@localhost:5432/atlas_santos"
    )
    DATABASE_ECHO: bool = Field(default=False)
    DATABASE_POOL_SIZE: int = Field(default=10)
    DATABASE_MAX_OVERFLOW: int = Field(default=20)

    # CORS
    CORS_ORIGINS: list[str] = Field(
        default=["http://localhost:5173", "http://localhost:3000"]
    )

    # Storage (Railway Buckets / S3)
    STORAGE_LOCAL_DIR: str = ".atlas-media"
    STORAGE_BUCKET_NAME: str = Field(default="atlas-santos-media-dev")
    STORAGE_ENDPOINT_URL: str | None = None
    STORAGE_ACCESS_KEY_ID: SecretStr | None = None
    STORAGE_SECRET_ACCESS_KEY: SecretStr | None = None
    STORAGE_REGION: str | None = None

    PHOTO_BACKUP_ENABLED: bool = False
    BACKUP_BUCKET_NAME: str | None = None
    BACKUP_ENDPOINT_URL: str | None = None
    BACKUP_ACCESS_KEY_ID: SecretStr | None = None
    BACKUP_SECRET_ACCESS_KEY: SecretStr | None = None
    BACKUP_REGION: str | None = None

    # Operational Parameters (Configurable proposals)
    DEFAULT_PHOTO_QUOTA: int = Field(default=20)
    MAX_UPLOAD_SIZE_MB: int = Field(default=15, gt=0)
    MAX_UPLOAD_PIXELS: int = Field(default=50_000_000, gt=0)
    MAX_CONCURRENT_UPLOADS: int = Field(default=1, ge=1, le=8)
    RESERVATION_TTL_MINUTES: int = Field(default=30)
    PRESIGNED_UPLOAD_TTL_MINUTES: int = Field(default=10)
    PRESIGNED_DOWNLOAD_TTL_MINUTES: int = Field(default=5)
    GEMINI_API_KEY: SecretStr | None = None
    MAPBOX_ACCESS_TOKEN: SecretStr | None = None
    GEMINI_DAILY_LIMIT: int = Field(default=100, ge=0)
    MAPBOX_DIRECTIONS_DAILY_LIMIT: int = Field(default=1000, ge=0)
    JOB_TIMEOUT_SECONDS: int = Field(default=300, gt=0)

    @property
    def local_debug(self) -> bool:
        return self.DEBUG and self.ENVIRONMENT in {"development", "test"}

    @property
    def allows_test_accounts(self) -> bool:
        return self.ENVIRONMENT in {"development", "test", "staging"}

    @field_validator("ATLAS_GATEWAY_PREVIOUS_UNTIL")
    @classmethod
    def limit_gateway_overlap(cls, value: datetime | None) -> datetime | None:
        if value and value > datetime.now(UTC) + timedelta(hours=1):
            raise ValueError("A transição entre chaves deve durar no máximo uma hora.")
        return value

    @field_validator("DATABASE_URL")
    @classmethod
    def normalize_database_driver(cls, value: str) -> str:
        scheme, separator, address = value.partition("://")
        if scheme in {"postgres", "postgresql"} and separator:
            return f"postgresql+psycopg://{address}"
        if scheme == "sqlite" and separator:
            return f"sqlite+aiosqlite://{address}"
        return value


settings = Settings()
