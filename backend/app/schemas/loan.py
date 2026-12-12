"""Loan application and decision schemas."""

from __future__ import annotations

import uuid
from datetime import datetime
from decimal import Decimal
from typing import Annotated, Literal

from pydantic import BaseModel, ConfigDict, Field, field_validator

from app.models.enums import LoanStatus
from app.schemas.account import AccountRef
from app.schemas.services import LoanInstallmentPublic
from app.schemas.transaction import UserRef

LoanAmount = Annotated[
    Decimal, Field(gt=0, max_digits=18, decimal_places=4)
]


class LoanApplyRequest(BaseModel):
    account_id: uuid.UUID
    amount: LoanAmount
    term_months: int = Field(ge=6, le=120)
    purpose: str = Field(min_length=5, max_length=255)

    @field_validator("purpose")
    @classmethod
    def clean_purpose(cls, value: str) -> str:
        cleaned = value.strip()
        if len(cleaned) < 5:
            raise ValueError("Purpose must be at least 5 characters.")
        return cleaned


class LoanDecisionRequest(BaseModel):
    action: Literal["APPROVE", "REJECT"]
    # Required when rejecting; optional context when approving.
    note: str | None = Field(default=None, max_length=500)


class LoanPublic(BaseModel):
    model_config = ConfigDict(from_attributes=True)

    id: uuid.UUID
    reference_id: str
    user_id: uuid.UUID
    account_id: uuid.UUID
    amount: Decimal
    term_months: int
    annual_interest_rate: Decimal
    monthly_payment: Decimal
    purpose: str
    status: LoanStatus
    created_at: datetime
    updated_at: datetime

    staff_approved_by_id: uuid.UUID | None
    staff_decided_at: datetime | None
    staff_note: str | None
    manager_approved_by_id: uuid.UUID | None
    manager_decided_at: datetime | None
    manager_note: str | None
    admin_approved_by_id: uuid.UUID | None
    admin_decided_at: datetime | None
    admin_note: str | None

    rejected_by_id: uuid.UUID | None
    rejected_at: datetime | None
    rejection_reason: str | None

    disbursed_at: datetime | None
    disbursement_transaction_id: uuid.UUID | None
    outstanding_amount: Decimal
    repayments: list[LoanInstallmentPublic] = Field(default_factory=list)

    user: UserRef | None = None
    account: AccountRef | None = None
    staff_approved_by: UserRef | None = None
    manager_approved_by: UserRef | None = None
    admin_approved_by: UserRef | None = None
    rejected_by: UserRef | None = None
