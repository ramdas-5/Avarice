"""Global bank settings endpoints."""

from __future__ import annotations

from typing import Annotated

from fastapi import APIRouter, Depends, Request
from sqlalchemy.ext.asyncio import AsyncSession

from app.api.deps import get_ready_user, require_roles
from app.db.session import get_db
from app.models import User, UserRole
from app.schemas.settings import BankSettings, BankSettingsUpdate
from app.services.audit import client_ip, log_action
from app.services.bank_settings import get_bank_settings, update_bank_settings

router = APIRouter()

AdminOnly = Annotated[User, Depends(require_roles(UserRole.ADMIN))]


@router.get("", response_model=BankSettings)
async def read_settings(
    _: User = Depends(get_ready_user),
    session: AsyncSession = Depends(get_db),
) -> BankSettings:
    return await get_bank_settings(session)


@router.put("", response_model=BankSettings)
async def write_settings(
    payload: BankSettingsUpdate,
    request: Request,
    actor: AdminOnly,
    session: AsyncSession = Depends(get_db),
) -> BankSettings:
    settings = await update_bank_settings(
        session, changes=payload, actor_id=actor.id
    )
    await log_action(
        session,
        actor_id=actor.id,
        action="SYSTEM_SETTINGS_UPDATED",
        target_type="system",
        target_id="settings",
        metadata={"fields": sorted(payload.model_dump(exclude_unset=True))},
        ip_address=client_ip(request),
    )
    await session.commit()
    return settings
