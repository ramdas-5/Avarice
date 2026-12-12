"""Contracts for service requests and the consumer product services."""

from __future__ import annotations

import uuid
from datetime import date, datetime
from decimal import Decimal
from typing import Annotated, Any, Literal

from pydantic import BaseModel, ConfigDict, Field, field_validator, model_validator

from app.models.enums import (
    BeneficiaryStatus,
    BillStatus,
    BillType,
    CardStatus,
    CardType,
    KycDocumentStatus,
    KycDocumentType,
    LoanInstallmentStatus,
    ScheduledTransferStatus,
    ScheduleFrequency,
    ServiceRequestStatus,
    ServiceRequestType,
    TermDepositStatus,
)
from app.schemas.account import AccountRef
from app.schemas.transaction import UserRef

PositiveAmount = Annotated[Decimal, Field(gt=0, max_digits=18, decimal_places=4)]

ACCOUNT_ACTION_TYPES = Literal[
    "ACCOUNT_FREEZE", "ACCOUNT_UNFREEZE", "ACCOUNT_CLOSURE"
]


class ServiceRequestHistoryPublic(BaseModel):
    model_config = ConfigDict(from_attributes=True)

    id: uuid.UUID
    action: str
    remarks: str | None
    performed_by_id: uuid.UUID | None
    created_at: datetime


class ServiceRequestPublic(BaseModel):
    model_config = ConfigDict(from_attributes=True)

    id: uuid.UUID
    reference_id: str
    consumer_id: uuid.UUID
    account_id: uuid.UUID | None
    request_type: ServiceRequestType
    amount: Decimal | None
    description: str
    payload: dict[str, Any]
    status: ServiceRequestStatus
    escalated: bool
    reviewed_by_id: uuid.UUID | None
    reviewed_at: datetime | None
    officer_note: str | None
    rejection_reason: str | None
    created_at: datetime
    updated_at: datetime

    consumer: UserRef | None = None
    account: AccountRef | None = None
    reviewed_by: UserRef | None = None
    history: list[ServiceRequestHistoryPublic] = Field(default_factory=list)


class AccountActionRequest(BaseModel):
    account_id: uuid.UUID
    request_type: ACCOUNT_ACTION_TYPES
    description: str | None = Field(default=None, max_length=500)


class CardRequestCreate(BaseModel):
    card_type: CardType
    account_id: uuid.UUID


class CardStateRequest(BaseModel):
    block: bool = True


class BillPaymentCreate(BaseModel):
    account_id: uuid.UUID
    biller_name: str = Field(min_length=2, max_length=120)
    bill_type: BillType
    amount: PositiveAmount

    @field_validator("biller_name")
    @classmethod
    def clean_biller(cls, value: str) -> str:
        return value.strip()


class BillPaymentPublic(BaseModel):
    model_config = ConfigDict(from_attributes=True)

    id: uuid.UUID
    reference_id: str
    consumer_id: uuid.UUID
    account_id: uuid.UUID
    biller_name: str
    bill_type: BillType
    amount: Decimal
    status: BillStatus
    request_id: uuid.UUID | None
    transaction_id: uuid.UUID | None
    created_at: datetime
    consumer: UserRef | None = None
    account: AccountRef | None = None


class FixedDepositCreate(BaseModel):
    account_id: uuid.UUID
    principal_amount: PositiveAmount
    duration_months: int = Field(ge=6, le=60)


class RecurringDepositCreate(BaseModel):
    account_id: uuid.UUID
    monthly_amount: PositiveAmount
    duration_months: int = Field(ge=6, le=60)


class FixedDepositPublic(BaseModel):
    model_config = ConfigDict(from_attributes=True)

    id: uuid.UUID
    reference_id: str
    consumer_id: uuid.UUID
    account_id: uuid.UUID
    principal_amount: Decimal
    interest_rate: Decimal
    duration_months: int
    maturity_amount: Decimal
    maturity_date: date
    status: TermDepositStatus
    request_id: uuid.UUID | None
    funding_transaction_id: uuid.UUID | None
    created_at: datetime
    consumer: UserRef | None = None
    account: AccountRef | None = None


class RecurringDepositPublic(BaseModel):
    model_config = ConfigDict(from_attributes=True)

    id: uuid.UUID
    reference_id: str
    consumer_id: uuid.UUID
    account_id: uuid.UUID
    monthly_amount: Decimal
    interest_rate: Decimal
    duration_months: int
    maturity_amount: Decimal
    installments_paid: int
    next_installment_date: date | None
    status: TermDepositStatus
    request_id: uuid.UUID | None
    created_at: datetime
    consumer: UserRef | None = None
    account: AccountRef | None = None


class CardPublic(BaseModel):
    model_config = ConfigDict(from_attributes=True)

    id: uuid.UUID
    consumer_id: uuid.UUID
    account_id: uuid.UUID
    card_type: CardType
    masked_card_number: str
    expiry_date: date
    status: CardStatus
    issued_at: datetime
    consumer: UserRef | None = None
    account: AccountRef | None = None


class ServiceRequestCreate(BaseModel):
    description: str = Field(min_length=5, max_length=1000)
    account_id: uuid.UUID | None = None


class RequestDecision(BaseModel):
    action: Literal["APPROVE", "REJECT"]
    note: str | None = Field(default=None, max_length=500)


class RequestEscalation(BaseModel):
    note: str | None = Field(default=None, max_length=500)


class BeneficiaryCreate(BaseModel):
    beneficiary_name: str = Field(min_length=2, max_length=120)
    account_number: str = Field(min_length=4, max_length=20)
    bank_name: str = Field(min_length=2, max_length=120)

    @field_validator("account_number")
    @classmethod
    def normalize_account(cls, value: str) -> str:
        return value.strip().upper()

    @field_validator("beneficiary_name", "bank_name")
    @classmethod
    def clean_text(cls, value: str) -> str:
        return value.strip()


class BeneficiaryUpdate(BaseModel):
    beneficiary_name: str | None = Field(default=None, min_length=2, max_length=120)
    bank_name: str | None = Field(default=None, min_length=2, max_length=120)
    status: BeneficiaryStatus | None = None

    @model_validator(mode="after")
    def require_change(self) -> BeneficiaryUpdate:
        if not self.model_fields_set:
            raise ValueError("Provide at least one field to update.")
        return self


class BeneficiaryPublic(BaseModel):
    model_config = ConfigDict(from_attributes=True)

    id: uuid.UUID
    consumer_id: uuid.UUID
    beneficiary_name: str
    account_number: str
    bank_name: str
    status: BeneficiaryStatus
    created_at: datetime


class NotificationPublic(BaseModel):
    model_config = ConfigDict(from_attributes=True)

    id: uuid.UUID
    user_id: uuid.UUID
    title: str
    message: str
    category: str
    is_read: bool
    created_at: datetime


class NotificationUnreadCount(BaseModel):
    unread: int


class KycDocumentCreate(BaseModel):
    document_type: KycDocumentType
    document_reference: str = Field(min_length=3, max_length=120)


class KycDecision(BaseModel):
    status: Literal["VERIFIED", "REJECTED"]
    note: str | None = Field(default=None, max_length=500)


class KycDocumentPublic(BaseModel):
    model_config = ConfigDict(from_attributes=True)

    id: uuid.UUID
    consumer_id: uuid.UUID
    application_id: uuid.UUID | None = None
    document_type: KycDocumentType
    document_reference: str
    document_number: str | None = None
    file_name: str | None = None
    content_type: str | None = None
    file_size: int | None = None
    verification_status: KycDocumentStatus
    reviewer_note: str | None
    verified_by_id: uuid.UUID | None
    verified_at: datetime | None
    created_at: datetime
    consumer: UserRef | None = None


class ScheduledTransferCreate(BaseModel):
    sender_account_id: uuid.UUID
    receiver_account_id: uuid.UUID
    amount: PositiveAmount
    scheduled_at: datetime
    frequency: ScheduleFrequency = ScheduleFrequency.ONCE
    description: str | None = Field(default=None, max_length=255)

    @model_validator(mode="after")
    def accounts_differ(self) -> ScheduledTransferCreate:
        if self.sender_account_id == self.receiver_account_id:
            raise ValueError("Sender and receiver accounts must differ.")
        return self


class ScheduledTransferPublic(BaseModel):
    model_config = ConfigDict(from_attributes=True)

    id: uuid.UUID
    reference_id: str
    consumer_id: uuid.UUID
    sender_account_id: uuid.UUID
    receiver_account_id: uuid.UUID
    amount: Decimal
    description: str | None
    scheduled_at: datetime
    frequency: ScheduleFrequency
    status: ScheduledTransferStatus
    last_run_at: datetime | None
    last_transaction_id: uuid.UUID | None
    created_at: datetime
    sender_account: AccountRef | None = None
    receiver_account: AccountRef | None = None


class LoanInstallmentPublic(BaseModel):
    model_config = ConfigDict(from_attributes=True)

    id: uuid.UUID
    loan_id: uuid.UUID
    installment_number: int
    amount: Decimal
    principal_portion: Decimal
    interest_portion: Decimal
    due_date: date
    payment_date: datetime | None
    status: LoanInstallmentStatus
    transaction_id: uuid.UUID | None


class EmiCalculatorRequest(BaseModel):
    principal: PositiveAmount
    annual_interest_rate: Decimal = Field(ge=0, le=1)
    term_months: int = Field(ge=1, le=360)


class EmiCalculatorResponse(BaseModel):
    monthly_payment: Decimal
    total_payable: Decimal
    total_interest: Decimal
