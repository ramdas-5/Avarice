"""Password and JWT security primitives.

* Passwords: Argon2id via pwdlib.
* Access token: 15-minute JWT held in memory by the SPA.
* Refresh token: 7-day JWT in an HttpOnly/Secure/SameSite=Strict cookie, with
  DB-backed rotation, reuse detection, and immediate invalidation through the
  user's `token_version`.
"""

from __future__ import annotations

import hashlib
import hmac
import re
import secrets
import string
import uuid
from datetime import UTC, datetime, timedelta
from typing import Any, Literal

import jwt
from pwdlib import PasswordHash
from pwdlib.exceptions import HashVerificationError, UnknownHashError

from app.core.config import get_settings

PASSWORD_MIN_LENGTH = 12
PASSWORD_SPECIAL_CHARS = "!@#$%^&*()-_=+[]{};:,.?/"

# `PasswordHash.recommended()` resolves to Argon2id because
# `pwdlib[argon2]` is installed.
_password_hasher = PasswordHash.recommended()


class InvalidTokenError(ValueError):
    """Raised when a JWT is missing, malformed, expired, or the wrong type."""


# ---------------------------------------------------------------------------
# Passwords
# ---------------------------------------------------------------------------
def hash_password(password: str) -> str:
    if not password:
        raise ValueError("Password must not be empty.")
    return _password_hasher.hash(password)


def verify_password(plain_password: str, password_hash: str) -> bool:
    """Constant-time verification; malformed hashes fail closed."""

    try:
        return _password_hasher.verify(plain_password, password_hash)
    except (UnknownHashError, HashVerificationError, ValueError):
        return False


def verify_and_update_password(
    plain_password: str, password_hash: str
) -> tuple[bool, str | None]:
    """Verify a login password and return a replacement hash when needed."""

    try:
        return _password_hasher.verify_and_update(plain_password, password_hash)
    except (UnknownHashError, HashVerificationError, ValueError):
        return False, None


def validate_password_strength(password: str) -> None:
    """Enforce the banking password policy (12+ chars, 4 character classes)."""

    errors: list[str] = []
    if len(password) < PASSWORD_MIN_LENGTH:
        errors.append(f"at least {PASSWORD_MIN_LENGTH} characters")
    if not re.search(r"[A-Z]", password):
        errors.append("an uppercase letter")
    if not re.search(r"[a-z]", password):
        errors.append("a lowercase letter")
    if not re.search(r"\d", password):
        errors.append("a digit")
    if not any(char in PASSWORD_SPECIAL_CHARS for char in password):
        errors.append("a special character")

    if errors:
        raise ValueError("Password must contain " + ", ".join(errors) + ".")


def generate_temporary_password(length: int = 20) -> str:
    """Generate a strong temporary credential for admin-provisioned users."""

    alphabet = string.ascii_letters + string.digits + PASSWORD_SPECIAL_CHARS
    while True:
        candidate = "".join(secrets.choice(alphabet) for _ in range(length))
        try:
            validate_password_strength(candidate)
        except ValueError:
            continue
        return candidate


# ---------------------------------------------------------------------------
# Tokens
# ---------------------------------------------------------------------------
def create_access_token(
    *,
    user_id: uuid.UUID,
    role: str,
    token_version: int,
) -> tuple[str, datetime]:
    settings = get_settings()
    now = datetime.now(UTC)
    expires_at = now + timedelta(minutes=settings.access_token_expire_minutes)
    payload: dict[str, Any] = {
        "sub": str(user_id),
        "type": "access",
        "role": role,
        "ver": token_version,
        "jti": str(uuid.uuid4()),
        "iat": now,
        "exp": expires_at,
        "iss": settings.jwt_issuer,
        "aud": settings.jwt_audience,
    }
    token = jwt.encode(payload, settings.jwt_secret_key, algorithm=settings.jwt_algorithm)
    return token, expires_at


def create_refresh_token(
    *,
    user_id: uuid.UUID,
    token_version: int,
    jti: uuid.UUID | None = None,
) -> tuple[str, uuid.UUID, datetime]:
    settings = get_settings()
    now = datetime.now(UTC)
    expires_at = now + timedelta(days=settings.refresh_token_expire_days)
    token_jti = jti or uuid.uuid4()
    payload: dict[str, Any] = {
        "sub": str(user_id),
        "type": "refresh",
        "ver": token_version,
        "jti": str(token_jti),
        "iat": now,
        "exp": expires_at,
        "iss": settings.jwt_issuer,
        "aud": settings.jwt_audience,
    }
    token = jwt.encode(payload, settings.jwt_secret_key, algorithm=settings.jwt_algorithm)
    return token, token_jti, expires_at


def decode_token(token: str, *, expected_type: Literal["access", "refresh"]) -> dict[str, Any]:
    settings = get_settings()
    try:
        payload = jwt.decode(
            token,
            settings.jwt_secret_key,
            algorithms=[settings.jwt_algorithm],
            audience=settings.jwt_audience,
            issuer=settings.jwt_issuer,
        )
    except jwt.PyJWTError as exc:
        raise InvalidTokenError("Token is invalid or expired.") from exc

    if payload.get("type") != expected_type:
        raise InvalidTokenError("Token type is invalid.")
    if not payload.get("sub") or "ver" not in payload:
        raise InvalidTokenError("Token claims are incomplete.")
    return payload


def hash_token(token: str) -> str:
    """Store only a SHA-256 digest of refresh tokens."""

    return hashlib.sha256(token.encode("utf-8")).hexdigest()


def tokens_match(raw_token: str, stored_hash: str) -> bool:
    return hmac.compare_digest(hash_token(raw_token), stored_hash)
