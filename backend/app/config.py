"""Explicit, fail-closed configuration. No owner or secret defaults."""

from typing import Literal
from urllib.parse import urlsplit

from pydantic import Field, SecretStr, model_validator
from pydantic_settings import BaseSettings, SettingsConfigDict
from sqlalchemy.engine import make_url


class Settings(BaseSettings):
    model_config = SettingsConfigDict(
        env_prefix="DOABLE_", env_file=None, extra="forbid", hide_input_in_errors=True
    )
    env: Literal["development", "production"]
    database_url: SecretStr
    google_client_id: str = Field(min_length=10, max_length=255)
    owner_google_issuer: Literal["https://accounts.google.com"]
    owner_google_sub: SecretStr
    session_secret: SecretStr
    allowed_origins: list[str] = Field(min_length=1, max_length=5)
    session_seconds: int = Field(default=28800, ge=900, le=86400)
    auth_rate_limit: int = Field(default=10, ge=1, le=60)
    mutation_rate_limit: int = Field(default=60, ge=1, le=300)
    sync_device_rate_limit: int = Field(default=30, ge=1, le=300)
    sync_owner_rate_limit: int = Field(default=120, ge=1, le=600)

    @model_validator(mode="after")
    def validate_security(self):
        if not self.google_client_id.endswith(".apps.googleusercontent.com"):
            raise ValueError("A Google web client ID must be explicitly configured")
        subject = self.owner_google_sub.get_secret_value()
        if not subject.strip() or len(subject) > 255:
            raise ValueError("An authorised owner subject is required")
        secret = self.session_secret.get_secret_value()
        if len(secret) < 32 or len(set(secret)) < 12:
            raise ValueError(
                "Use a cryptographically random session secret of at least 32 characters"
            )
        try:
            db = make_url(self.database_url.get_secret_value())
        except Exception:
            raise ValueError("Invalid database configuration") from None
        if db.drivername != "postgresql+psycopg" or not db.database or not db.username:
            raise ValueError("An explicit PostgreSQL psycopg connection is required")
        if self.env == "production" and db.host not in {"localhost", "127.0.0.1", "::1"}:
            if db.query.get("sslmode") != "verify-full":
                raise ValueError("Remote production PostgreSQL requires verified TLS")
        for origin in self.allowed_origins:
            parsed = urlsplit(origin)
            if (
                parsed.scheme not in {"http", "https"}
                or not parsed.hostname
                or parsed.username
                or parsed.password
                or parsed.path
                or parsed.query
                or parsed.fragment
                or "*" in origin
            ):
                raise ValueError("Origins must be exact scheme/host/port values")
            if parsed.scheme != "https" and (
                self.env == "production" or parsed.hostname not in {"localhost", "127.0.0.1", "::1"}
            ):
                raise ValueError("HTTP is permitted only for local development")
        if self.env == "production" and len(self.allowed_origins) != 1:
            raise ValueError("Production requires one same-origin HTTPS site")
        return self

    @property
    def session_cookie(self):
        return "__Host-doable_session" if self.env == "production" else "doable_session"

    @property
    def challenge_cookie(self):
        return "__Host-doable_login" if self.env == "production" else "doable_login"
