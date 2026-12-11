"""Dashboard analytics endpoint."""

from __future__ import annotations

from typing import Annotated

from fastapi import APIRouter, Depends, Query
from sqlalchemy.ext.asyncio import AsyncSession

from app.api.deps import require_roles
from app.db.session import get_db
from app.models import User, UserRole
from app.schemas.analytics import DashboardSummary
from app.services.analytics import build_dashboard

router = APIRouter()

StaffRole = Annotated[
    User, Depends(require_roles(UserRole.ADMIN, UserRole.MANAGER, UserRole.STAFF))
]


@router.get("/dashboard", response_model=DashboardSummary)
async def dashboard(
    actor: StaffRole,
    session: AsyncSession = Depends(get_db),
    days: int = Query(default=14, ge=7, le=90),
) -> DashboardSummary:
    return await build_dashboard(session, actor=actor, days=days)
