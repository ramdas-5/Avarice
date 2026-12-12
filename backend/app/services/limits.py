"""Configurable approval limits and the authority check built on them.

An officer may only approve a request whose amount is within the active limit
configured for their role (optionally narrowed to their branch). Administrators
are never limited. The lookup order is:

1. an active per-user override for this request type,
2. an active per-role limit for the officer's branch,
3. an active per-role bank-wide limit,
4. the built-in default for the role.
"""

from __future__ import annotations

from decimal import Decimal

from sqlalchemy import select
from sqlalchemy.ext.asyncio import AsyncSession

from app.models import ApprovalLimit, RequestAuthority, User, UserRole
from app.models.enums import ServiceRequestType

# Built-in fallback ceilings. Administrators can add rows to raise or narrow
# them without a code change.
DEFAULT_LIMITS: dict[UserRole, Decimal] = {
    UserRole.STAFF: Decimal("1000.0000"),
    UserRole.MANAGER: Decimal("25000.0000"),
}

UNCAPPED_ROLES = {UserRole.ADMIN}


def evaluate_authority(
    role: UserRole, amount: Decimal | None, limit: Decimal | None
) -> RequestAuthority:
    """Decide whether a role may approve an amount under a limit."""

    if role in UNCAPPED_ROLES:
        return RequestAuthority.WITHIN_LIMIT
    if role == UserRole.CONSUMER:
        return RequestAuthority.EXCEEDS_LIMIT
    if amount is None:
        return RequestAuthority.WITHIN_LIMIT
    if limit is None:
        return RequestAuthority.WITHIN_LIMIT
    return (
        RequestAuthority.WITHIN_LIMIT
        if amount <= limit
        else RequestAuthority.EXCEEDS_LIMIT
    )


async def resolve_limit(
    session: AsyncSession,
    *,
    actor: User,
    request_type: ServiceRequestType,
) -> Decimal | None:
    """Return the actor's ceiling for this request type (None = uncapped)."""

    if actor.role in UNCAPPED_ROLES:
        return None

    rows = list(
        (
            await session.scalars(
                select(ApprovalLimit).where(
                    ApprovalLimit.request_type == request_type,
                    ApprovalLimit.is_active.is_(True),
                    ApprovalLimit.role == actor.role,
                )
            )
        ).all()
    )

    for row in rows:
        if row.user_id is not None and row.user_id == actor.id:
            return row.maximum_amount

    if actor.branch_id is not None:
        for row in rows:
            if row.branch_id == actor.branch_id:
                return row.maximum_amount

    for row in rows:
        if row.branch_id is None and row.user_id is None:
            return row.maximum_amount

    return DEFAULT_LIMITS.get(actor.role)


async def authority_for(
    session: AsyncSession,
    *,
    actor: User,
    request_type: ServiceRequestType,
    amount: Decimal | None,
) -> tuple[RequestAuthority, Decimal | None]:
    limit = await resolve_limit(session, actor=actor, request_type=request_type)
    return evaluate_authority(actor.role, amount, limit), limit
