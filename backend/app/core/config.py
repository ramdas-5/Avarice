"""Application configuration loaded from environment variables."""

from __future__ import annotations

import json
import logging
from functools import lru_cache
from typing import Annotated, Literal
from urllib.parse import parse_qsl, urlencode, urlsplit, urlunsplit

from pydantic import field_validator, model_validator
from pydantic_settings import BaseSettings, NoDecode, SettingsConfigDict

logger = logging.getLogger(__name__)

DEFAULT_CORS_ORIGINS: list[str] = ["http://localhost:5173", "http://127.0.0.1:5173"]


class Settings(BaseSettings):
    """Typed application settings.

    Values are read from environment variables first, then from `backend/.env`.
    All secrets are required explicitly so a misconfigured deployment fails fast.
    """

    model_config = SettingsConfigDict(
        env_file=".env",
        env_file_encoding="utf-8",
        case_sensitive=False,
        extra="ignore",
    )

    # ----- Application -----------------------------------------------------
    app_name: str = "Avarice Banking API"
    app_env: Literal["development", "test", "production"] = "development"
    debug: bool = False
    api_v1_prefix: str = "/api/v1"

    # ----- Database (Neon PostgreSQL) -------------------------------------
    database_url: str
    db_pool_size: int = 5
    db_max_overflow: int = 10
    db_pool_recycle_seconds: int = 300
    db_statement_cache_size: int = 0

    # ----- Authentication --------------------------------------------------
    jwt_secret_key: str
    jwt_algorithm: str = "HS256"
    jwt_issuer: str = "avarice"
    jwt_audience: str = "avarice-api"
    access_token_expire_minutes: int = 15
    refresh_token_expire_days: int = 7
    refresh_cookie_name: str = "avarice_refresh_token"
    refresh_cookie_path: str = "/api/v1/auth"
    cookie_secure: bool = True
    cookie_samesite: Literal["strict", "lax", "none"] = "strict"

    # ----- CORS ------------------------------------------------------------
    # Accepts a JSON array, a comma-separated list, or a single origin. The env
    # var is read as raw text (NoDecode) so a host UI that strips brackets or
    # quotes cannot crash the process at import time.
    cors_origins: Annotated[list[str], NoDecode] = list(DEFAULT_CORS_ORIGINS)

    @field_validator("cors_origins", mode="before")
    @classmethod
    def parse_cors_origins(cls, value: object) -> object:
        origins = _parse_cors_origins(value)
        if origins:
            return origins

        logger.warning(
            "CORS_ORIGINS is empty or unparseable; falling back to %s. "
            "Set it to your deployed frontend origin.",
            DEFAULT_CORS_ORIGINS,
        )
        return list(DEFAULT_CORS_ORIGINS)

    # ----- First-run ADMIN bootstrap (used by seed.py only) ----------------
    initial_admin_email: str = "admin@avaricebank.com"
    initial_admin_password: str | None = None
    initial_admin_full_name: str = "System Administrator"
    initial_admin_phone: str | None = None

    @model_validator(mode="after")
    def validate_database_url(self) -> Settings:
        self.database_url = _normalize_database_url(self.database_url, self.app_env)
        return self

    @model_validator(mode="after")
    def validate_production_security(self) -> Settings:
        if "*" in self.cors_origins:
            raise ValueError(
                "CORS_ORIGINS cannot contain '*' because credentialed cookies are enabled; "
                "list the exact frontend origins instead (e.g. https://app.vercel.app)."
            )

        if self.app_env == "production":
            if len(self.jwt_secret_key) < 32:
                raise ValueError("JWT_SECRET_KEY must be at least 32 characters in production.")
            if not self.cookie_secure:
                raise ValueError("COOKIE_SECURE must be true in production.")
            if all(_is_local_origin(origin) for origin in self.cors_origins):
                logger.warning(
                    "CORS_ORIGINS contains no public origin (%s). Browser requests from the "
                    "deployed frontend will be blocked until the Vercel domain is added.",
                    self.cors_origins,
                )
        return self


def _parse_cors_origins(value: object) -> list[str]:
    """Normalize the many shapes a CORS env var arrives in into a clean list.

    Host panels routinely store this as `["https://a.app"]`, `https://a.app` or
    `https://a.app,https://b.app`. All three are accepted, plus an empty value,
    which callers turn into the development defaults.
    """

    if value is None:
        return []

    if isinstance(value, str):
        raw = value.strip()
        if not raw:
            return []
        candidates: list[object]
        if raw.startswith("["):
            try:
                parsed = json.loads(raw)
            except json.JSONDecodeError:
                candidates = raw.strip("[]").split(",")
            else:
                candidates = parsed if isinstance(parsed, list) else [parsed]
        else:
            candidates = raw.split(",")
    elif isinstance(value, (list, tuple, set)):
        candidates = list(value)
    else:
        return []

    origins: list[str] = []
    for item in candidates:
        if not isinstance(item, str):
            continue
        origin = item.strip().strip("\"'").strip().rstrip("/")
        if origin and origin not in origins:
            origins.append(origin)
    return origins


def _is_local_origin(origin: str) -> bool:
    """True for loopback/LAN development origins that a browser cannot reach."""

    host = (urlsplit(origin).hostname or "").lower()
    if not host:
        return True
    return (
        host in {"localhost", "127.0.0.1", "0.0.0.0", "::1"}
        or host.endswith(".localhost")
        or host.startswith("192.168.")
        or host.startswith("10.")
    )


def _normalize_database_url(value: str, app_env: str) -> str:
    """Normalize Neon/Postgres URLs for SQLAlchemy's asyncpg driver.

    Neon hands out `postgresql://...?sslmode=require`. SQLAlchemy needs the
    async driver and asyncpg expects `ssl` rather than `sslmode`, so we rewrite
    the scheme and translate the handful of libpq-only query parameters that
    would otherwise raise at connection time.
    """

    url = value.strip()
    if not url:
        raise ValueError("DATABASE_URL is required.")

    if url.startswith("postgres://"):
        url = "postgresql+asyncpg://" + url[len("postgres://") :]
    elif url.startswith("postgresql://"):
        url = "postgresql+asyncpg://" + url[len("postgresql://") :]
    elif url.startswith("postgresql+") and not url.startswith("postgresql+asyncpg://"):
        raise ValueError(
            "DATABASE_URL must use the asyncpg driver "
            "(postgresql+asyncpg://) because the backend is fully async."
        )

    parts = urlsplit(url)
    query = dict(parse_qsl(parts.query, keep_blank_values=True))

    if "sslmode" in query:
        query.setdefault("ssl", query.pop("sslmode"))
    if "connect_timeout" in query:
        query.setdefault("timeout", query.pop("connect_timeout"))

    # libpq-only parameters that asyncpg does not understand.
    for key in ("channel_binding", "pgbouncer"):
        query.pop(key, None)

    normalized = urlunsplit(
        (parts.scheme, parts.netloc, parts.path, urlencode(query), parts.fragment)
    )

    if app_env == "production" and "ssl" not in query:
        # Neon requires TLS; make the secure default explicit rather than
        # silently falling back to plaintext when the query string is omitted.
        normalized = f"{normalized}{'&' if '?' in normalized else '?'}ssl=require"

    return normalized


@lru_cache(maxsize=1)
def get_settings() -> Settings:
    """Return the process-wide settings singleton."""

    return Settings()  # type: ignore[call-arg]
