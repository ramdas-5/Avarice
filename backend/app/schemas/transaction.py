"""Ledger transaction schemas."""

from __future__ import annotations

import uuid
from datetime import datetime
from decimal import Decimal
from typing import Annotated

from pydantic import BaseModel, ConfigDict, Field

from app.models.enums import TransactionStatus, TransactionType, UserRole
from app.schemas.account import AccountRef

Amount = Annotated[Decimal, Field(gt=0, max_digits=18, decimal_places=4)]


class TransactionRequestBase(BaseModel):
    amount: Amount
    description: str | None = Field(default=None, max_length=500)
    idempotency_key: str | None = Field(default=None, min_length=8, max_length=64)


class DepositRequest(TransactionRequestBase):
    account_id: uuid.UUID


class WithdrawalRequest(TransactionRequestBase):
    account_id: uuid.UUID


class TransferRequest(TransactionRequestBase):
    from_account_id: uuid.UUID
    to_account_id: uuid.UUID


class UserRef(BaseModel):
    model_config = ConfigDict(from_attributes=True)

    id: uuid.UUID
    full_name: str
    email: str
    role: UserRole


class TransactionPublic(BaseModel):
    model_config = ConfigDict(from_attributes=True)

    id: uuid.UUID
    reference_id: str
    idempotency_key: str
    amount: Decimal
    type: TransactionType
    status: TransactionStatus
    description: str | None
    failure_reason: str | None
    initiated_by_id: uuid.UUID
    approved_by_id: uuid.UUID | None
    approved_at: datetime | None
    reversal_of_id: uuid.UUID | None
    created_at: datetime
    from_account: AccountRef | None = None
    to_account: AccountRef | None = None
    initiated_by: UserRef | None = None
    approved_by: UserRef | None = None


class RejectRequest(BaseModel):
    reason: str = Field(min_length=3, max_length=500)


class ReversalRequest(BaseModel):
    reason: str = Field(min_length=3, max_length=500)
    idempotency_key: str | None = Field(default=None, min_length=8, max_length=64)
