"""Bank account schemas."""

from __future__ import annotations

import uuid
from datetime import datetime
from decimal import Decimal
from typing import Annotated

from pydantic import BaseModel, ConfigDict, Field, model_validator

from app.models.enums import AccountStatus, AccountType
from app.schemas.user import UserSummary

Money = Annotated[Decimal, Field(ge=0, max_digits=18, decimal_places=4)]
PositiveAmount = Annotated[Decimal, Field(gt=0, max_digits=18, decimal_places=4)]


class AccountRef(BaseModel):
    model_config = ConfigDict(from_attributes=True)

    id: uuid.UUID
    account_number: str


class AccountCreate(BaseModel):
    user_id: uuid.UUID
    account_type: AccountType
    currency: str = Field(default="USD", min_length=3, max_length=3)
    daily_transfer_limit: PositiveAmount | None = None

    def normalized_currency(self) -> str:
        return self.currency.upper()


class AccountLimitUpdate(BaseModel):
    daily_transfer_limit: Money


class AccountUpdate(BaseModel):
    status: AccountStatus | None = None
    daily_transfer_limit: Money | None = None

    @model_validator(mode="after")
    def at_least_one_field(self) -> AccountUpdate:
        if not self.model_fields_set:
            raise ValueError("Provide at least one field to update.")
        return self


class AccountPublic(BaseModel):
    model_config = ConfigDict(from_attributes=True)

    id: uuid.UUID
    account_number: str
    user_id: uuid.UUID
    account_type: AccountType
    balance: Decimal
    currency: str
    status: AccountStatus
    daily_transfer_limit: Decimal
    created_at: datetime
    user: UserSummary | None = None


class AccountLookup(BaseModel):
    """Minimal destination details for a transfer; never exposes balances."""

    id: uuid.UUID
    account_number: str
    owner_name: str
    status: AccountStatus
    currency: str
