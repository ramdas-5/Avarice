"""Immutable audit log access (ADMIN only)."""

from __future__ import annotations

import uuid
from datetime import datetime
from typing import Annotated

from fastapi import APIRouter, Depends, Query
from sqlalchemy import func, select
from sqlalchemy.ext.asyncio import AsyncSession
from sqlalchemy.orm import joinedload

from app.api.deps import require_roles
from app.db.session import get_db
from app.models import AuditLog, User, UserRole
from app.schemas.audit import AuditLogPublic
from app.schemas.common import Page

router = APIRouter()

AdminOnly = Annotated[User, Depends(require_roles(UserRole.ADMIN))]


@router.get("", response_model=Page[AuditLogPublic])
async def list_audit_logs(
    _: AdminOnly,
    session: AsyncSession = Depends(get_db),
    page: int = Query(default=1, ge=1),
    page_size: int = Query(default=50, ge=1, le=100),
    action: str | None = Query(default=None, max_length=100),
    actor_id: uuid.UUID | None = Query(default=None),
    actor_role: UserRole | None = Query(default=None),
    target_type: str | None = Query(default=None, max_length=50),
    date_from: datetime | None = Query(default=None),
    date_to: datetime | None = Query(default=None),
    q: str | None = Query(default=None, max_length=100),
) -> Page[AuditLogPublic]:
    filters = []
    if action:
        filters.append(AuditLog.action == action.upper())
    if actor_id is not None:
        filters.append(AuditLog.actor_id == actor_id)
    if actor_role is not None:
        # Semi-join against the (small) users table instead of a correlated
        # EXISTS for every audit row.
        filters.append(
            AuditLog.actor_id.in_(select(User.id).where(User.role == actor_role))
        )
    if target_type:
        filters.append(AuditLog.target_type == target_type)
    if date_from is not None:
        filters.append(AuditLog.created_at >= date_from)
    if date_to is not None:
        filters.append(AuditLog.created_at <= date_to)
    if q:
        filters.append(AuditLog.action.ilike(f"%{q.strip()}%"))

    total = (
        await session.scalar(select(func.count(AuditLog.id)).where(*filters)) or 0
    )
    stmt = (
        select(AuditLog)
        .options(joinedload(AuditLog.actor))
        .where(*filters)
    )
    rows = list(
        (
            await session.scalars(
                stmt.order_by(AuditLog.created_at.desc())
                .offset((page - 1) * page_size)
                .limit(page_size)
            )
        ).all()
    )

    items = [
        AuditLogPublic(
            id=row.id,
            actor_id=row.actor_id,
            actor_email=row.actor.email if row.actor else None,
            actor_name=row.actor.full_name if row.actor else None,
            action=row.action,
            target_type=row.target_type,
            target_id=row.target_id,
            metadata_json=row.metadata_json,
            ip_address=str(row.ip_address) if row.ip_address is not None else None,
            created_at=row.created_at,
        )
        for row in rows
    ]
    return Page.build(items, total, page, page_size)
