"""FastAPI auth/RBAC dependencies."""

from __future__ import annotations

import uuid
from collections.abc import Awaitable, Callable
from typing import Annotated

from fastapi import Depends
from fastapi.security import HTTPAuthorizationCredentials, HTTPBearer
from sqlalchemy.ext.asyncio import AsyncSession

from app.core.errors import AppError
from app.core.security import InvalidTokenError, decode_token
from app.db.session import get_db
from app.models import User, UserRole

bearer_scheme = HTTPBearer(auto_error=False)

_UNAUTHORIZED_HEADERS = {"WWW-Authenticate": "Bearer"}


async def get_current_user(
    credentials: Annotated[HTTPAuthorizationCredentials | None, Depends(bearer_scheme)],
    session: Annotated[AsyncSession, Depends(get_db)],
) -> User:
    if credentials is None:
        raise AppError(
            401,
            "UNAUTHORIZED",
            "Authentication is required.",
            headers=_UNAUTHORIZED_HEADERS,
        )

    try:
        payload = decode_token(credentials.credentials, expected_type="access")
        user_id = uuid.UUID(str(payload["sub"]))
        token_version = int(payload["ver"])
    except (InvalidTokenError, KeyError, TypeError, ValueError) as exc:
        raise AppError(
            401,
            "INVALID_TOKEN",
            "Session is invalid or expired. Please sign in again.",
            headers=_UNAUTHORIZED_HEADERS,
        ) from exc

    user = await session.get(User, user_id)
    if user is None or not user.is_active:
        raise AppError(
            401,
            "ACCOUNT_UNAVAILABLE",
            "This account is inactive or no longer exists.",
            headers=_UNAUTHORIZED_HEADERS,
        )
    if user.token_version != token_version:
        raise AppError(
            401,
            "SESSION_REVOKED",
            "Session was revoked. Please sign in again.",
            headers=_UNAUTHORIZED_HEADERS,
        )
    return user


async def get_ready_user(
    user: Annotated[User, Depends(get_current_user)],
) -> User:
    """Reject all business endpoints until a temporary password is changed."""

    if user.must_change_password:
        raise AppError(
            403,
            "PASSWORD_CHANGE_REQUIRED",
            "You must change your temporary password before continuing.",
        )
    return user


def require_roles(*roles: UserRole) -> Callable[..., Awaitable[User]]:
    allowed = set(roles)

    async def guard(user: Annotated[User, Depends(get_ready_user)]) -> User:
        if user.role not in allowed:
            raise AppError(
                403,
                "FORBIDDEN",
                "Your role does not permit this action.",
            )
        return user

    return guard
