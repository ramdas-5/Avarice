"""Authentication endpoints: login, rotation, logout, and password change."""

from __future__ import annotations

from datetime import UTC, datetime

from fastapi import APIRouter, Depends, Query, Request, Response
from sqlalchemy.ext.asyncio import AsyncSession

from app.api.deps import get_current_user, get_ready_user
from app.core.config import get_settings
from app.db.session import get_db
from app.models import User
from app.schemas.auth import ChangePasswordRequest, LoginRequest, TokenResponse
from app.schemas.common import Message
from app.schemas.user import ProfileUpdate, UserPublic
from app.services import auth as auth_service
from app.services.audit import client_ip, log_action

router = APIRouter()


def _meta(request: Request) -> tuple[str | None, str | None]:
    return client_ip(request), request.headers.get("user-agent")


def _token_response(user: User, issued: auth_service.IssuedSession) -> TokenResponse:
    expires_in = max(
        0,
        int((issued.access_expires_at - datetime.now(UTC)).total_seconds()),
    )
    return TokenResponse(
        access_token=issued.access_token,
        token_type="bearer",
        expires_in=expires_in,
        user=UserPublic.model_validate(user),
        must_change_password=user.must_change_password,
    )


@router.post("/login", response_model=TokenResponse)
async def login(
    payload: LoginRequest,
    response: Response,
    request: Request,
    session: AsyncSession = Depends(get_db),
) -> TokenResponse:
    ip, user_agent = _meta(request)
    user, issued = await auth_service.login(
        session,
        email=payload.email,
        password=payload.password,
        ip_address=ip,
        user_agent=user_agent,
    )
    auth_service.set_refresh_cookie(
        response, token=issued.refresh_token, expires_at=issued.refresh_expires_at
    )
    return _token_response(user, issued)


@router.post("/refresh", response_model=TokenResponse)
async def refresh(
    response: Response,
    request: Request,
    session: AsyncSession = Depends(get_db),
) -> TokenResponse:
    settings = get_settings()
    ip, user_agent = _meta(request)
    user, issued = await auth_service.refresh_session(
        session,
        raw_token=request.cookies.get(settings.refresh_cookie_name),
        ip_address=ip,
        user_agent=user_agent,
    )
    auth_service.set_refresh_cookie(
        response, token=issued.refresh_token, expires_at=issued.refresh_expires_at
    )
    return _token_response(user, issued)


@router.post("/logout", response_model=Message)
async def logout(
    response: Response,
    request: Request,
    all_sessions: bool = Query(default=False),
    session: AsyncSession = Depends(get_db),
) -> Message:
    settings = get_settings()
    ip, _ = _meta(request)
    await auth_service.logout(
        session,
        raw_token=request.cookies.get(settings.refresh_cookie_name),
        all_sessions=all_sessions,
        ip_address=ip,
    )
    auth_service.clear_refresh_cookie(response)
    return Message(message="Signed out.")


@router.get("/me", response_model=UserPublic)
async def me(user: User = Depends(get_current_user)) -> UserPublic:
    return UserPublic.model_validate(user)


@router.patch("/profile", response_model=UserPublic)
async def update_profile(
    payload: ProfileUpdate,
    request: Request,
    user: User = Depends(get_ready_user),
    session: AsyncSession = Depends(get_db),
) -> UserPublic:
    changed = payload.model_dump(exclude_unset=True)
    if not changed:
        return UserPublic.model_validate(user)

    for field, value in changed.items():
        setattr(user, field, value)

    await log_action(
        session,
        actor_id=user.id,
        action="USER_PROFILE_UPDATED",
        target_type="user",
        target_id=str(user.id),
        metadata={"fields": sorted(changed)},
        ip_address=client_ip(request),
    )
    await session.commit()
    return UserPublic.model_validate(user)


@router.post("/change-password", response_model=TokenResponse)
async def change_password(
    payload: ChangePasswordRequest,
    response: Response,
    request: Request,
    user: User = Depends(get_current_user),
    session: AsyncSession = Depends(get_db),
) -> TokenResponse:
    ip, user_agent = _meta(request)
    issued = await auth_service.change_password(
        session,
        user=user,
        current_password=payload.current_password,
        new_password=payload.new_password,
        ip_address=ip,
        user_agent=user_agent,
    )
    auth_service.set_refresh_cookie(
        response, token=issued.refresh_token, expires_at=issued.refresh_expires_at
    )
    return _token_response(user, issued)
