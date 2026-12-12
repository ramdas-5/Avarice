"""User provisioning, RBAC administration, and KYC endpoints."""

from __future__ import annotations

import uuid
from datetime import UTC, datetime
from typing import Annotated

from fastapi import APIRouter, Depends, Query, Request
from sqlalchemy import and_, func, or_, select
from sqlalchemy.ext.asyncio import AsyncSession
from sqlalchemy.orm import selectinload

from app.api.deps import get_ready_user, require_roles
from app.core.errors import AppError
from app.core.security import (
    generate_temporary_password,
    hash_password,
)
from app.db.session import get_db
from app.models import (
    Branch,
    KycApplication,
    KycApplicationStatus,
    KycDocumentStatus,
    KycStatus,
    User,
    UserRole,
)
from app.schemas.common import Message, Page
from app.schemas.user import (
    KycUpdate,
    PasswordResetResponse,
    UserCreate,
    UserProvisionResponse,
    UserPublic,
    UserUpdate,
)
from app.services import auth as auth_service
from app.services.audit import client_ip, log_action

router = APIRouter()

AdminOrManager = Annotated[
    User, Depends(require_roles(UserRole.ADMIN, UserRole.MANAGER))
]


def _visible_clause(actor: User):  # type: ignore[no-untyped-def]
    if actor.role == UserRole.ADMIN:
        return None
    if actor.role == UserRole.MANAGER:
        clause = User.role != UserRole.ADMIN
        if actor.branch_id is not None:
            clause = and_(clause, User.branch_id == actor.branch_id)
        return clause
    if actor.role == UserRole.STAFF:
        return or_(User.role == UserRole.CONSUMER, User.id == actor.id)
    return User.id == actor.id


def _can_view(actor: User, target: User) -> bool:
    if actor.role == UserRole.ADMIN:
        return True
    if actor.role == UserRole.MANAGER:
        return target.role != UserRole.ADMIN or target.id == actor.id
    if actor.role == UserRole.STAFF:
        return target.role == UserRole.CONSUMER or target.id == actor.id
    return target.id == actor.id


def _can_manage(actor: User, target: User) -> bool:
    if target.id == actor.id:
        return False
    if actor.role == UserRole.ADMIN:
        return target.role != UserRole.ADMIN
    if actor.role == UserRole.MANAGER:
        return target.role in {UserRole.STAFF, UserRole.CONSUMER}
    return False


def _creatable_roles(actor: User) -> set[UserRole]:
    if actor.role == UserRole.ADMIN:
        return {UserRole.MANAGER, UserRole.STAFF, UserRole.CONSUMER}
    return {UserRole.STAFF, UserRole.CONSUMER}


async def _get_target(session: AsyncSession, user_id: uuid.UUID) -> User:
    target = await session.get(User, user_id)
    if target is None:
        raise AppError(404, "USER_NOT_FOUND", "User was not found.")
    return target


@router.get("", response_model=Page[UserPublic])
async def list_users(
    actor: User = Depends(get_ready_user),
    session: AsyncSession = Depends(get_db),
    page: int = Query(default=1, ge=1),
    page_size: int = Query(default=25, ge=1, le=100),
    role: UserRole | None = Query(default=None),
    is_active: bool | None = Query(default=None),
    kyc_status: KycStatus | None = Query(default=None),
    branch_id: uuid.UUID | None = Query(default=None),
    q: str | None = Query(default=None, max_length=100),
) -> Page[UserPublic]:
    filters = []
    if branch_id is not None:
        filters.append(User.branch_id == branch_id)
    clause = _visible_clause(actor)
    if clause is not None:
        filters.append(clause)
    if role is not None:
        filters.append(User.role == role)
    if is_active is not None:
        filters.append(User.is_active.is_(is_active))
    if kyc_status is not None:
        filters.append(User.kyc_status == kyc_status)
    if q:
        needle = f"%{q.strip()}%"
        filters.append(or_(User.email.ilike(needle), User.full_name.ilike(needle)))

    total = (
        await session.scalar(select(func.count(User.id)).where(*filters)) or 0
    )
    stmt = select(User).where(*filters)
    rows = list(
        (
            await session.scalars(
                stmt.order_by(User.created_at.desc())
                .offset((page - 1) * page_size)
                .limit(page_size)
            )
        ).all()
    )
    return Page.build(
        [UserPublic.model_validate(row) for row in rows], total, page, page_size
    )


@router.post("", response_model=UserProvisionResponse, status_code=201)
async def create_user(
    payload: UserCreate,
    request: Request,
    actor: AdminOrManager,
    session: AsyncSession = Depends(get_db),
) -> UserProvisionResponse:
    if payload.role not in _creatable_roles(actor):
        raise AppError(
            403,
            "ROLE_NOT_PERMITTED",
            f"You cannot create a {payload.role.value} account.",
        )

    existing = await session.scalar(select(User).where(User.email == payload.email))
    if existing is not None:
        raise AppError(409, "EMAIL_IN_USE", "An account with this email already exists.")

    generated = payload.temporary_password is None
    temporary_password = payload.temporary_password or generate_temporary_password()
    privileged = payload.role in {UserRole.ADMIN, UserRole.MANAGER, UserRole.STAFF}

    branch_id = payload.branch_id
    if branch_id is not None:
        branch = await session.get(Branch, branch_id)
        if branch is None:
            raise AppError(404, "BRANCH_NOT_FOUND", "Branch was not found.")
        if actor.role == UserRole.MANAGER and actor.branch_id != branch_id:
            raise AppError(
                403,
                "FORBIDDEN",
                "Managers can only assign users to their own branch.",
            )

    user = User(
        email=payload.email,
        full_name=payload.full_name,
        phone=payload.phone,
        password_hash=hash_password(temporary_password),
        role=payload.role,
        branch_id=branch_id,
        is_active=True,
        must_change_password=True,
        kyc_status=KycStatus.VERIFIED if privileged else KycStatus.PENDING,
        kyc_verified_at=None,
        created_by_id=actor.id,
    )
    session.add(user)
    await session.flush()

    if privileged:
        user.kyc_verified_at = datetime.now(UTC)
        user.kyc_verified_by_id = actor.id

    await log_action(
        session,
        actor_id=actor.id,
        action="USER_PROVISIONED",
        target_type="user",
        target_id=str(user.id),
        metadata={
            "email": user.email,
            "role": user.role.value,
            "generated_password": generated,
        },
        ip_address=client_ip(request),
    )
    await session.commit()
    await session.refresh(user)
    return UserProvisionResponse(
        user=UserPublic.model_validate(user),
        temporary_password=temporary_password if generated else None,
    )


@router.get("/{user_id}", response_model=UserPublic)
async def get_user(
    user_id: uuid.UUID,
    actor: User = Depends(get_ready_user),
    session: AsyncSession = Depends(get_db),
) -> UserPublic:
    target = await _get_target(session, user_id)
    if not _can_view(actor, target):
        raise AppError(403, "FORBIDDEN", "You cannot view this user.")
    return UserPublic.model_validate(target)


@router.patch("/{user_id}", response_model=UserPublic)
async def update_user(
    user_id: uuid.UUID,
    payload: UserUpdate,
    request: Request,
    actor: User = Depends(get_ready_user),
    session: AsyncSession = Depends(get_db),
) -> UserPublic:
    target = await _get_target(session, user_id)
    if not _can_manage(actor, target):
        raise AppError(403, "FORBIDDEN", "You cannot modify this user.")

    changes = payload.model_dump(exclude_unset=True)
    if not changes:
        return UserPublic.model_validate(target)

    if "role" in changes:
        if actor.role != UserRole.ADMIN:
            raise AppError(403, "FORBIDDEN", "Only ADMIN can change roles.")
        if changes["role"] == UserRole.ADMIN:
            raise AppError(400, "INVALID_ROLE", "Promote through the ADMIN seed process.")
        if changes["role"] == target.role:
            changes.pop("role")

    if "is_active" in changes and changes["is_active"] is False and target.id == actor.id:
        raise AppError(400, "SELF_DEACTIVATION", "You cannot deactivate your own account.")

    if "branch_id" in changes and changes["branch_id"] is not None:
        branch = await session.get(Branch, changes["branch_id"])
        if branch is None:
            raise AppError(404, "BRANCH_NOT_FOUND", "Branch was not found.")
        if actor.role == UserRole.MANAGER and actor.branch_id != branch.id:
            raise AppError(
                403,
                "FORBIDDEN",
                "Managers can only assign users to their own branch.",
            )

    previous = {
        "role": target.role.value,
        "is_active": target.is_active,
        "branch_id": str(target.branch_id) if target.branch_id else None,
    }
    for field, value in changes.items():
        if field == "role":
            target.role = value
            target.kyc_status = (
                KycStatus.VERIFIED
                if value in {UserRole.MANAGER, UserRole.STAFF}
                else target.kyc_status
            )
        elif field == "is_active":
            target.is_active = bool(value)
        else:
            setattr(target, field, value)

    role_changed = "role" in changes
    deactivated = changes.get("is_active") is False
    if role_changed or deactivated:
        await auth_service.revoke_all_sessions(
            session, user_id=target.id, bump_version=True
        )

    await log_action(
        session,
        actor_id=actor.id,
        action="USER_UPDATED",
        target_type="user",
        target_id=str(target.id),
        metadata={
            "fields": sorted(changes),
            "previous": previous,
            "current": {
                "role": target.role.value,
                "is_active": target.is_active,
                "branch_id": str(target.branch_id) if target.branch_id else None,
            },
        },
        ip_address=client_ip(request),
    )
    await session.commit()
    return UserPublic.model_validate(target)


@router.post("/{user_id}/reset-password", response_model=PasswordResetResponse)
async def reset_user_password(
    user_id: uuid.UUID,
    request: Request,
    actor: AdminOrManager,
    session: AsyncSession = Depends(get_db),
) -> PasswordResetResponse:
    target = await _get_target(session, user_id)
    if not _can_manage(actor, target):
        raise AppError(403, "FORBIDDEN", "You cannot reset this user's password.")

    temporary_password = generate_temporary_password()
    target.password_hash = hash_password(temporary_password)
    target.must_change_password = True
    await auth_service.revoke_all_sessions(session, user_id=target.id, bump_version=True)

    await log_action(
        session,
        actor_id=actor.id,
        action="USER_PASSWORD_RESET",
        target_type="user",
        target_id=str(target.id),
        metadata={"email": target.email},
        ip_address=client_ip(request),
    )
    await session.commit()
    return PasswordResetResponse(
        user_id=target.id, temporary_password=temporary_password
    )


@router.post("/{user_id}/kyc", response_model=UserPublic)
async def update_kyc(
    user_id: uuid.UUID,
    payload: KycUpdate,
    request: Request,
    actor: AdminOrManager,
    session: AsyncSession = Depends(get_db),
) -> UserPublic:
    target = await _get_target(session, user_id)
    if target.role not in {UserRole.STAFF, UserRole.CONSUMER}:
        raise AppError(403, "FORBIDDEN", "KYC applies to STAFF and CONSUMER accounts.")
    if actor.role == UserRole.MANAGER and target.role == UserRole.ADMIN:
        raise AppError(403, "FORBIDDEN", "You cannot verify this account.")

    target.kyc_status = payload.status
    if payload.status == KycStatus.VERIFIED:
        target.kyc_verified_at = datetime.now(UTC)
        target.kyc_verified_by_id = actor.id
    else:
        target.kyc_verified_at = None
        target.kyc_verified_by_id = actor.id

    # Keep the consumer's KYC form in step with this decision. A rejected form
    # becomes editable again so the customer can correct it and reapply.
    if target.role == UserRole.CONSUMER:
        application = await session.scalar(
            select(KycApplication)
            .options(selectinload(KycApplication.documents))
            .where(KycApplication.consumer_id == target.id)
        )
        if application is not None and payload.status != KycStatus.PENDING:
            verifying = payload.status == KycStatus.VERIFIED
            application.status = (
                KycApplicationStatus.VERIFIED
                if verifying
                else KycApplicationStatus.REJECTED
            )
            application.reviewed_by_id = actor.id
            application.reviewed_at = datetime.now(UTC)
            if payload.note:
                application.review_note = payload.note
            document_status = (
                KycDocumentStatus.VERIFIED if verifying else KycDocumentStatus.REJECTED
            )
            for document in application.documents:
                document.verification_status = document_status

    await log_action(
        session,
        actor_id=actor.id,
        action=f"KYC_{payload.status.value}",
        target_type="user",
        target_id=str(target.id),
        metadata={"note": payload.note, "email": target.email},
        ip_address=client_ip(request),
    )
    await session.commit()
    await session.refresh(target)
    return UserPublic.model_validate(target)


@router.post("/{user_id}/force-logout", response_model=Message)
async def force_logout(
    user_id: uuid.UUID,
    request: Request,
    actor: AdminOrManager,
    session: AsyncSession = Depends(get_db),
) -> Message:
    target = await _get_target(session, user_id)
    if not _can_manage(actor, target):
        raise AppError(403, "FORBIDDEN", "You cannot terminate this user's sessions.")

    await auth_service.revoke_all_sessions(session, user_id=target.id, bump_version=True)
    await log_action(
        session,
        actor_id=actor.id,
        action="USER_FORCE_LOGOUT",
        target_type="user",
        target_id=str(target.id),
        metadata={"email": target.email},
        ip_address=client_ip(request),
    )
    await session.commit()
    return Message(message="All sessions for this user have been revoked.")
