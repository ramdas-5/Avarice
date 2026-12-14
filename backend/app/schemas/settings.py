"""Global bank settings schemas."""

from __future__ import annotations

from decimal import Decimal

from pydantic import BaseModel, Field, model_validator


class BankSettings(BaseModel):
    high_value_threshold: Decimal
    default_daily_transfer_limit: Decimal
    default_daily_withdrawal_limit: Decimal
    default_daily_deposit_limit: Decimal
    interest_rate: Decimal
    system_frozen: bool


class BankSettingsUpdate(BaseModel):
    high_value_threshold: Decimal | None = Field(
        default=None, ge=0, max_digits=18, decimal_places=4
    )
    default_daily_transfer_limit: Decimal | None = Field(
        default=None, gt=0, max_digits=18, decimal_places=4
    )
    default_daily_withdrawal_limit: Decimal | None = Field(
        default=None, gt=0, max_digits=18, decimal_places=4
    )
    default_daily_deposit_limit: Decimal | None = Field(
        default=None, gt=0, max_digits=18, decimal_places=4
    )
    interest_rate: Decimal | None = Field(default=None, ge=0, le=1, decimal_places=4)
    system_frozen: bool | None = None

    @model_validator(mode="after")
    def at_least_one_field(self) -> BankSettingsUpdate:
        if not self.model_fields_set:
            raise ValueError("Provide at least one setting to update.")
        return self
