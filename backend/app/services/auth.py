"""Authentication and refresh-session lifecycle.

Security properties implemented here:

* Access tokens are short-lived and carry the user's `token_version`.
* Refresh tokens are JWTs stored in HttpOnly cookies. Only a SHA-256 digest is
  persisted, so a database leak cannot be replayed.
* Every refresh rotates the token. Reuse of a revoked token revokes the whole
  family and bumps `token_version`, killing outstanding access tokens too.
* Password changes, user deactivation, and forced logout bump `token_version`.
"""

from __future__ import annotations

import uuid
from dataclasses import dataclass
from datetime import UTC, datetime
from typing import Any

from fastapi import Response
from sqlalchemy import select, update
from sqlalchemy.ext.asyncio import AsyncSession

from app.core.config import get_settings
from app.core.errors import AppError
from app.core.security import (
    InvalidTokenError,
    create_access_token,
    create_refresh_token,
    decode_token,
    hash_password,
    hash_token,
    tokens_match,
    validate_password_strength,
    verify_and_update_password,
    verify_password,
)
from app.models import RefreshToken, User
from app.services.audit import log_action

# A valid Argon2id hash used to keep failed-login timing close to success
# timing, limiting account enumeration through response latency.
_DUMMY_HASH = hash_password("avarice-dummy-password-for-timing")


@dataclass(slots=True)
class IssuedSession:
    access_token: str
    access_expires_at: datetime
    refresh_token: str
    refresh_expires_at: datetime
    refresh_jti: uuid.UUID


def _now() -> datetime:
    return datetime.now(UTC)


def _token_version_of(payload: dict[str, Any]) -> int:
    try:
        return int(payload["ver"])
    except (KeyError, TypeError, ValueError) as exc:
        raise AppError(401, "INVALID_TOKEN", "Session is invalid or expired.") from exc


def _uuid_claim(payload: dict[str, Any], key: str) -> uuid.UUID:
    try:
        return uuid.UUID(str(payload[key]))
    except (KeyError, TypeError, ValueError) as exc:
        raise AppError(401, "INVALID_TOKEN", "Session is invalid or expired.") from exc


async def authenticate(
    session: AsyncSession, *, email: str, password: str
) -> User:
    """Verify credentials without revealing whether the email exists."""

    user = await session.scalar(
        select(User).where(User.email == email.strip().lower())
    )
    if user is None:
        # Constant-ish work factor for unknown emails.
        verify_password(password, _DUMMY_HASH)
        raise AppError(401, "INVALID_CREDENTIALS", "Email or password is incorrect.")

    valid, updated_hash = verify_and_update_password(password, user.password_hash)
    if not valid:
        raise AppError(401, "INVALID_CREDENTIALS", "Email or password is incorrect.")
    if updated_hash:
        user.password_hash = updated_hash

    if not user.is_active:
        raise AppError(403, "ACCOUNT_DISABLED", "This account has been deactivated.")
    return user


async def issue_session(
    session: AsyncSession,
    *,
    user: User,
    ip_address: str | None,
    user_agent: str | None,
) -> IssuedSession:
    """Create a fresh access/refresh pair and persist the refresh allowlist row."""

    access_token, access_expires_at = create_access_token(
        user_id=user.id,
        role=user.role.value,
        token_version=user.token_version,
    )
    refresh_token, jti, refresh_expires_at = create_refresh_token(
        user_id=user.id,
        token_version=user.token_version,
    )
    session.add(
        RefreshToken(
            user_id=user.id,
            jti=jti,
            token_hash=hash_token(refresh_token),
            expires_at=refresh_expires_at,
            ip_address=ip_address,
            user_agent=(user_agent or "")[:255] or None,
        )
    )
    await session.flush()
    return IssuedSession(
        access_token=access_token,
        access_expires_at=access_expires_at,
        refresh_token=refresh_token,
        refresh_expires_at=refresh_expires_at,
        refresh_jti=jti,
    )


async def login(
    session: AsyncSession,
    *,
    email: str,
    password: str,
    ip_address: str | None,
    user_agent: str | None,
) -> tuple[User, IssuedSession]:
    user = await authenticate(session, email=email, password=password)
    issued = await issue_session(
        session, user=user, ip_address=ip_address, user_agent=user_agent
    )
    await log_action(
        session,
        actor_id=user.id,
        action="AUTH_LOGIN",
        target_type="user",
        target_id=str(user.id),
        metadata={"role": user.role.value},
        ip_address=ip_address,
    )
    await session.commit()
    return user, issued


async def _revoke_all(
    session: AsyncSession,
    *,
    user_id: uuid.UUID,
    bump_version: bool,
) -> None:
    await session.execute(
        update(RefreshToken)
        .where(RefreshToken.user_id == user_id, RefreshToken.revoked_at.is_(None))
        .values(revoked_at=_now())
    )
    if bump_version:
        user = await session.get(User, user_id)
        if user is not None:
            user.token_version += 1


async def revoke_all_sessions(
    session: AsyncSession, *, user_id: uuid.UUID, bump_version: bool = True
) -> None:
    """Public helper used by user administration endpoints."""

    await _revoke_all(session, user_id=user_id, bump_version=bump_version)


async def refresh_session(
    session: AsyncSession,
    *,
    raw_token: str | None,
    ip_address: str | None,
    user_agent: str | None,
) -> tuple[User, IssuedSession]:
    if not raw_token:
        raise AppError(401, "MISSING_REFRESH_TOKEN", "No active session cookie was found.")

    try:
        payload = decode_token(raw_token, expected_type="refresh")
    except InvalidTokenError as exc:
        raise AppError(401, "INVALID_REFRESH_TOKEN", "Session is invalid or expired.") from exc

    user_id = _uuid_claim(payload, "sub")
    jti = _uuid_claim(payload, "jti")
    token_version = _token_version_of(payload)

    record = await session.scalar(
        select(RefreshToken).where(RefreshToken.jti == jti).with_for_update()
    )
    if record is None:
        raise AppError(401, "INVALID_REFRESH_TOKEN", "Session is invalid or expired.")

    if record.revoked_at is not None:
        # Token reuse: assume theft, terminate the whole session family.
        await _revoke_all(session, user_id=record.user_id, bump_version=True)
        await log_action(
            session,
            actor_id=record.user_id,
            action="AUTH_REFRESH_REUSE_DETECTED",
            target_type="user",
            target_id=str(record.user_id),
            metadata={"jti": str(jti)},
            ip_address=ip_address,
        )
        await session.commit()
        raise AppError(
            401,
            "TOKEN_REUSE_DETECTED",
            "This session was already rotated. All sessions have been revoked.",
        )

    if record.user_id != user_id or not tokens_match(raw_token, record.token_hash):
        raise AppError(401, "INVALID_REFRESH_TOKEN", "Session is invalid or expired.")
    if record.expires_at <= _now():
        record.revoked_at = _now()
        await session.commit()
        raise AppError(401, "REFRESH_TOKEN_EXPIRED", "Session has expired. Sign in again.")

    user = await session.get(User, user_id)
    if user is None or not user.is_active:
        raise AppError(401, "ACCOUNT_UNAVAILABLE", "This account is inactive.")
    if user.token_version != token_version:
        raise AppError(401, "SESSION_REVOKED", "Session was revoked. Sign in again.")

    issued = await issue_session(
        session, user=user, ip_address=ip_address, user_agent=user_agent
    )
    record.revoked_at = _now()
    record.replaced_by_jti = issued.refresh_jti
    await session.commit()
    return user, issued


async def logout(
    session: AsyncSession,
    *,
    raw_token: str | None,
    all_sessions: bool,
    ip_address: str | None,
) -> None:
    """Idempotent logout. Never reveals whether the token was valid."""

    actor_id: uuid.UUID | None = None
    if raw_token:
        try:
            payload = decode_token(raw_token, expected_type="refresh")
            jti = _uuid_claim(payload, "jti")
            actor_id = _uuid_claim(payload, "sub")
        except (AppError, InvalidTokenError):
            jti = None

        if jti is not None:
            record = await session.scalar(
                select(RefreshToken).where(RefreshToken.jti == jti)
            )
            if record is not None and record.revoked_at is None:
                record.revoked_at = _now()

    if all_sessions and actor_id is not None:
        await _revoke_all(session, user_id=actor_id, bump_version=True)

    await log_action(
        session,
        actor_id=actor_id,
        action="AUTH_LOGOUT_ALL" if all_sessions else "AUTH_LOGOUT",
        target_type="user" if actor_id else None,
        target_id=str(actor_id) if actor_id else None,
        ip_address=ip_address,
    )
    await session.commit()


async def change_password(
    session: AsyncSession,
    *,
    user: User,
    current_password: str,
    new_password: str,
    ip_address: str | None,
    user_agent: str | None,
) -> IssuedSession:
    if not verify_password(current_password, user.password_hash):
        raise AppError(400, "INVALID_CURRENT_PASSWORD", "Current password is incorrect.")
    if verify_password(new_password, user.password_hash):
        raise AppError(
            400,
            "PASSWORD_UNCHANGED",
            "The new password must be different from the current password.",
        )

    validate_password_strength(new_password)

    user.password_hash = hash_password(new_password)
    user.must_change_password = False
    await _revoke_all(session, user_id=user.id, bump_version=True)
    await session.flush()

    issued = await issue_session(
        session, user=user, ip_address=ip_address, user_agent=user_agent
    )
    await log_action(
        session,
        actor_id=user.id,
        action="AUTH_PASSWORD_CHANGED",
        target_type="user",
        target_id=str(user.id),
        metadata={"self_service": True},
        ip_address=ip_address,
    )
    await session.commit()
    return issued


def set_refresh_cookie(
    response: Response, *, token: str, expires_at: datetime
) -> None:
    settings = get_settings()
    max_age = max(0, int((expires_at - _now()).total_seconds()))
    response.set_cookie(
        key=settings.refresh_cookie_name,
        value=token,
        max_age=max_age,
        expires=max_age,
        path=settings.refresh_cookie_path,
        httponly=True,
        secure=settings.cookie_secure,
        samesite=settings.cookie_samesite,
    )


def clear_refresh_cookie(response: Response) -> None:
    settings = get_settings()
    response.delete_cookie(
        key=settings.refresh_cookie_name,
        path=settings.refresh_cookie_path,
        httponly=True,
        secure=settings.cookie_secure,
        samesite=settings.cookie_samesite,
    )
