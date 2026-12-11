"""Settings parsing tests — the shapes a CORS_ORIGINS env var arrives in.

Host panels (Render, Railway, Fly) store this value as free text, so the app must
survive a JSON array, a bare origin, a comma-separated list, or an empty value.
"""

from __future__ import annotations

import pytest
from pydantic import ValidationError

from app.core.config import DEFAULT_CORS_ORIGINS, Settings

BASE_ENV = {
    "database_url": "postgresql://user:pass@localhost:5432/avarice",
    "jwt_secret_key": "x" * 64,
}


def make_settings(**overrides: object) -> Settings:
    return Settings(_env_file=None, **{**BASE_ENV, **overrides})  # type: ignore[arg-type]


def test_json_array_is_accepted() -> None:
    settings = make_settings(cors_origins='["https://avarice.vercel.app"]')
    assert settings.cors_origins == ["https://avarice.vercel.app"]


def test_bare_origin_is_accepted() -> None:
    settings = make_settings(cors_origins="https://avarice.vercel.app")
    assert settings.cors_origins == ["https://avarice.vercel.app"]


def test_comma_separated_list_is_trimmed_and_deduplicated() -> None:
    settings = make_settings(
        cors_origins=" https://a.vercel.app/ , https://b.vercel.app ,https://a.vercel.app "
    )
    assert settings.cors_origins == ["https://a.vercel.app", "https://b.vercel.app"]


def test_empty_value_falls_back_to_localhost_defaults() -> None:
    settings = make_settings(cors_origins="")
    assert settings.cors_origins == DEFAULT_CORS_ORIGINS


def test_malformed_json_does_not_raise() -> None:
    settings = make_settings(cors_origins='["https://avarice.vercel.app", ]')
    assert settings.cors_origins == ["https://avarice.vercel.app"]


def test_wildcard_is_rejected_with_credentials() -> None:
    with pytest.raises(ValidationError, match="cannot contain"):
        make_settings(cors_origins="*")


def test_production_requires_real_secrets() -> None:
    with pytest.raises(ValidationError, match="JWT_SECRET_KEY"):
        make_settings(app_env="production", jwt_secret_key="short")

    with pytest.raises(ValidationError, match="COOKIE_SECURE"):
        make_settings(app_env="production", cookie_secure=False)
