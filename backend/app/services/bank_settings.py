"""Global bank settings read/update helpers."""

from __future__ import annotations

from decimal import Decimal
from typing import Any

from sqlalchemy import select
from sqlalchemy.ext.asyncio import AsyncSession

from app.models import SystemSetting
from app.schemas.settings import BankSettings, BankSettingsUpdate

DEFAULTS: dict[str, Any] = {
    "high_value_threshold": "10000.0000",
    "default_daily_transfer_limit": "10000.0000",
    "default_daily_withdrawal_limit": "10000.0000",
    "default_daily_deposit_limit": "10000.0000",
    "interest_rate": "0.0250",
    "system_frozen": False,
}

DESCRIPTIONS: dict[str, str] = {
    "high_value_threshold": "Manager approval threshold for high-value transactions",
    "default_daily_transfer_limit": "Default daily transfer limit for new accounts",
    "default_daily_withdrawal_limit": "Default daily withdrawal limit for new accounts",
    "default_daily_deposit_limit": "Default daily deposit limit for new accounts",
    "interest_rate": "Annual interest rate used for reporting",
    "system_frozen": "When true, new financial mutations are blocked",
}


def _coerce_values(rows: list[SystemSetting]) -> dict[str, Any]:
    values = dict(DEFAULTS)
    for row in rows:
        values[row.key] = row.value
    return values


async def get_bank_settings(session: AsyncSession) -> BankSettings:
    rows = list((await session.scalars(select(SystemSetting))).all())
    return BankSettings.model_validate(_coerce_values(rows))


async def update_bank_settings(
    session: AsyncSession,
    *,
    changes: BankSettingsUpdate,
    actor_id: Any,
) -> BankSettings:
    """Apply only the explicitly supplied setting values.

    The caller owns the commit boundary so the update and its audit entry are
    committed atomically.
    """

    supplied = changes.model_dump(exclude_unset=True)
    existing = {
        row.key: row for row in (await session.scalars(select(SystemSetting))).all()
    }

    for key, value in supplied.items():
        serialized: Any = (
            format(value, "f") if isinstance(value, Decimal) else value
        )

        row = existing.get(key)
        if row is None:
            row = SystemSetting(
                key=key,
                value=serialized,
                description=DESCRIPTIONS.get(key),
                updated_by_id=actor_id,
            )
            session.add(row)
            existing[key] = row
        else:
            row.value = serialized
            row.updated_by_id = actor_id

    await session.flush()
    return await get_bank_settings(session)
