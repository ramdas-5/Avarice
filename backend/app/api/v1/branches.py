"""Branch administration and configurable approval limits (ADMIN only)."""

from __future__ import annotations

import uuid
from typing import Annotated

from fastapi import APIRouter, Depends, Query, Request
from sqlalchemy import func, select
from sqlalchemy.ext.asyncio import AsyncSession

from app.api.deps import get_ready_user, require_roles
from app.core.errors import AppError
from app.db.session import get_db
from app.models import ApprovalLimit, Branch, BranchStatus, User, UserRole
from app.schemas.branches import (
    ApprovalLimitCreate,
    ApprovalLimitPublic,
    ApprovalLimitUpdate,
    BranchCreate,
    BranchPublic,
    BranchUpdate,
)
from app.schemas.common import Page
from app.services.audit import client_ip, log_action

router = APIRouter()

AdminOnly = Annotated[User, Depends(require_roles(UserRole.ADMIN))]


@router.get("/branches", response_model=Page[BranchPublic])
async def list_branches(
    _: User = Depends(get_ready_user),
    session: AsyncSession = Depends(get_db),
    page: int = Query(default=1, ge=1),
    page_size: int = Query(default=50, ge=1, le=100),
) -> Page[BranchPublic]:
    total = await session.scalar(select(func.count(Branch.id))) or 0
    rows = list(
        (
            await session.scalars(
                select(Branch)
                .order_by(Branch.branch_name)
                .offset((page - 1) * page_size)
                .limit(page_size)
            )
        ).all()
    )
    return Page.build([BranchPublic.model_validate(row) for row in rows], total, page, page_size)


@router.post("/branches", response_model=BranchPublic, status_code=201)
async def create_branch(
    payload: BranchCreate,
    request: Request,
    actor: AdminOnly,
    session: AsyncSession = Depends(get_db),
) -> BranchPublic:
    exists = await session.scalar(
        select(Branch.id).where(Branch.branch_code == payload.branch_code)
    )
    if exists is not None:
        raise AppError(409, "BRANCH_CODE_TAKEN", "That branch code is already in use.")
    branch = Branch(
        branch_name=payload.branch_name.strip(),
        branch_code=payload.branch_code,
        address=payload.address,
        status=BranchStatus.ACTIVE,
    )
    session.add(branch)
    await session.flush()
    await log_action(
        session,
        actor_id=actor.id,
        action="BRANCH_CREATED",
        target_type="branch",
        target_id=str(branch.id),
        metadata={"branch_code": branch.branch_code},
        ip_address=client_ip(request),
    )
    await session.commit()
    return BranchPublic.model_validate(branch)


@router.patch("/branches/{branch_id}", response_model=BranchPublic)
async def update_branch(
    branch_id: uuid.UUID,
    payload: BranchUpdate,
    request: Request,
    actor: AdminOnly,
    session: AsyncSession = Depends(get_db),
) -> BranchPublic:
    branch = await session.get(Branch, branch_id)
    if branch is None:
        raise AppError(404, "BRANCH_NOT_FOUND", "Branch was not found.")
    changes = payload.model_dump(exclude_unset=True)
    for field, value in changes.items():
        setattr(branch, field, value)
    await log_action(
        session,
        actor_id=actor.id,
        action="BRANCH_UPDATED",
        target_type="branch",
        target_id=str(branch.id),
        metadata={"fields": sorted(changes)},
        ip_address=client_ip(request),
    )
    await session.commit()
    return BranchPublic.model_validate(branch)


@router.get("/approval-limits", response_model=Page[ApprovalLimitPublic])
async def list_limits(
    _: User = Depends(get_ready_user),
    session: AsyncSession = Depends(get_db),
    page: int = Query(default=1, ge=1),
    page_size: int = Query(default=50, ge=1, le=100),
) -> Page[ApprovalLimitPublic]:
    total = await session.scalar(select(func.count(ApprovalLimit.id))) or 0
    rows = list(
        (
            await session.scalars(
                select(ApprovalLimit)
                .order_by(ApprovalLimit.role, ApprovalLimit.request_type)
                .offset((page - 1) * page_size)
                .limit(page_size)
            )
        ).all()
    )
    return Page.build(
        [ApprovalLimitPublic.model_validate(row) for row in rows], total, page, page_size
    )


@router.post("/approval-limits", response_model=ApprovalLimitPublic, status_code=201)
async def create_limit(
    payload: ApprovalLimitCreate,
    request: Request,
    actor: AdminOnly,
    session: AsyncSession = Depends(get_db),
) -> ApprovalLimitPublic:
    existing = await session.scalar(
        select(ApprovalLimit.id).where(
            ApprovalLimit.role == payload.role,
            ApprovalLimit.request_type == payload.request_type,
            ApprovalLimit.branch_id == payload.branch_id
            if payload.branch_id is not None
            else ApprovalLimit.branch_id.is_(None),
        )
    )
    if existing is not None:
        raise AppError(
            409,
            "LIMIT_EXISTS",
            "A limit for that role, request type, and branch already exists.",
        )
    limit = ApprovalLimit(
        role=payload.role,
        request_type=payload.request_type,
        minimum_amount=payload.minimum_amount,
        maximum_amount=payload.maximum_amount,
        branch_id=payload.branch_id,
        user_id=payload.user_id,
        is_active=payload.is_active,
    )
    session.add(limit)
    await session.flush()
    await log_action(
        session,
        actor_id=actor.id,
        action="APPROVAL_LIMIT_CREATED",
        target_type="approval_limit",
        target_id=str(limit.id),
        metadata={
            "role": limit.role.value,
            "request_type": limit.request_type.value,
            "maximum_amount": format(limit.maximum_amount, "f"),
        },
        ip_address=client_ip(request),
    )
    await session.commit()
    return ApprovalLimitPublic.model_validate(limit)


@router.patch("/approval-limits/{limit_id}", response_model=ApprovalLimitPublic)
async def update_limit(
    limit_id: uuid.UUID,
    payload: ApprovalLimitUpdate,
    request: Request,
    actor: AdminOnly,
    session: AsyncSession = Depends(get_db),
) -> ApprovalLimitPublic:
    limit = await session.get(ApprovalLimit, limit_id)
    if limit is None:
        raise AppError(404, "LIMIT_NOT_FOUND", "Approval limit was not found.")
    changes = payload.model_dump(exclude_unset=True)
    for field, value in changes.items():
        setattr(limit, field, value)
    if limit.minimum_amount > limit.maximum_amount:
        raise AppError(
            422, "INVALID_RANGE", "minimum_amount must not exceed maximum_amount."
        )
    await log_action(
        session,
        actor_id=actor.id,
        action="APPROVAL_LIMIT_UPDATED",
        target_type="approval_limit",
        target_id=str(limit.id),
        metadata={
            "fields": sorted(changes),
            "maximum_amount": format(limit.maximum_amount, "f"),
        },
        ip_address=client_ip(request),
    )
    await session.commit()
    return ApprovalLimitPublic.model_validate(limit)
