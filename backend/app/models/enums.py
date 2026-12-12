"""Domain enums shared by ORM models and (Phase 2+) Pydantic schemas."""

from __future__ import annotations

import enum

from sqlalchemy import Enum as SAEnum


class UserRole(enum.StrEnum):
    ADMIN = "ADMIN"
    MANAGER = "MANAGER"
    STAFF = "STAFF"
    CONSUMER = "CONSUMER"


class AccountType(enum.StrEnum):
    SAVINGS = "SAVINGS"
    CHECKING = "CHECKING"


class AccountStatus(enum.StrEnum):
    ACTIVE = "ACTIVE"
    FROZEN = "FROZEN"
    CLOSED = "CLOSED"


class TransactionType(enum.StrEnum):
    DEPOSIT = "DEPOSIT"
    WITHDRAWAL = "WITHDRAWAL"
    TRANSFER = "TRANSFER"


class TransactionStatus(enum.StrEnum):
    PENDING = "PENDING"
    COMPLETED = "COMPLETED"
    FAILED = "FAILED"
    REVERSED = "REVERSED"


class KycStatus(enum.StrEnum):
    PENDING = "PENDING"
    VERIFIED = "VERIFIED"
    REJECTED = "REJECTED"


class LoanStatus(enum.StrEnum):
    """Sequential review chain: STAFF -> MANAGER -> ADMIN.

    ``SUBMITTED``, ``STAFF_APPROVED`` and ``MANAGER_APPROVED`` are the pending
    states; each maps to the role that must decide next. ``APPROVED`` means the
    loan was disbursed to the applicant's account.
    """

    SUBMITTED = "SUBMITTED"
    STAFF_APPROVED = "STAFF_APPROVED"
    MANAGER_APPROVED = "MANAGER_APPROVED"
    APPROVED = "APPROVED"
    REJECTED = "REJECTED"
    CANCELLED = "CANCELLED"


class ServiceRequestType(enum.StrEnum):
    """Consumer service requests handled by the approval engine.

    Cash movements (deposit, withdrawal, transfer) keep their own ledger-driven
    approval flow; these are the non-cash services that need an officer
    decision.
    """

    ACCOUNT_FREEZE = "ACCOUNT_FREEZE"
    ACCOUNT_UNFREEZE = "ACCOUNT_UNFREEZE"
    ACCOUNT_CLOSURE = "ACCOUNT_CLOSURE"
    DEBIT_CARD = "DEBIT_CARD"
    CREDIT_CARD = "CREDIT_CARD"
    CARD_BLOCK = "CARD_BLOCK"
    CARD_UNBLOCK = "CARD_UNBLOCK"
    KYC_SUBMISSION = "KYC_SUBMISSION"
    BILL_PAYMENT = "BILL_PAYMENT"
    FIXED_DEPOSIT = "FIXED_DEPOSIT"
    RECURRING_DEPOSIT = "RECURRING_DEPOSIT"
    SERVICE_REQUEST = "SERVICE_REQUEST"


class ServiceRequestStatus(enum.StrEnum):
    PENDING = "PENDING"
    UNDER_REVIEW = "UNDER_REVIEW"
    APPROVED = "APPROVED"
    REJECTED = "REJECTED"
    CANCELLED = "CANCELLED"
    PROCESSING = "PROCESSING"
    COMPLETED = "COMPLETED"
    FAILED = "FAILED"


class RequestAuthority(enum.StrEnum):
    """Result of checking a decider against the configured approval limits."""

    WITHIN_LIMIT = "WITHIN_LIMIT"
    EXCEEDS_LIMIT = "EXCEEDS_LIMIT"


class CardType(enum.StrEnum):
    DEBIT = "DEBIT"
    CREDIT = "CREDIT"


class CardStatus(enum.StrEnum):
    ACTIVE = "ACTIVE"
    BLOCKED = "BLOCKED"
    EXPIRED = "EXPIRED"
    CLOSED = "CLOSED"


class CardRequestType(enum.StrEnum):
    ISSUE = "ISSUE"
    BLOCK = "BLOCK"
    UNBLOCK = "UNBLOCK"


class BillType(enum.StrEnum):
    ELECTRICITY = "ELECTRICITY"
    WATER = "WATER"
    INTERNET = "INTERNET"
    PHONE = "PHONE"
    INSURANCE = "INSURANCE"
    OTHER = "OTHER"


class BillStatus(enum.StrEnum):
    PENDING = "PENDING"
    COMPLETED = "COMPLETED"
    REJECTED = "REJECTED"
    CANCELLED = "CANCELLED"
    FAILED = "FAILED"


class ScheduleFrequency(enum.StrEnum):
    ONCE = "ONCE"
    DAILY = "DAILY"
    WEEKLY = "WEEKLY"
    MONTHLY = "MONTHLY"


class ScheduledTransferStatus(enum.StrEnum):
    SCHEDULED = "SCHEDULED"
    COMPLETED = "COMPLETED"
    CANCELLED = "CANCELLED"
    FAILED = "FAILED"


class TermDepositStatus(enum.StrEnum):
    PENDING = "PENDING"
    ACTIVE = "ACTIVE"
    MATURED = "MATURED"
    CLOSED = "CLOSED"
    REJECTED = "REJECTED"
    CANCELLED = "CANCELLED"


class BeneficiaryStatus(enum.StrEnum):
    ACTIVE = "ACTIVE"
    INACTIVE = "INACTIVE"


class KycDocumentStatus(enum.StrEnum):
    PENDING = "PENDING"
    VERIFIED = "VERIFIED"
    REJECTED = "REJECTED"


class KycDocumentType(enum.StrEnum):
    AADHAAR_CARD = "AADHAAR_CARD"
    PAN_CARD = "PAN_CARD"
    RESIDENTIAL_CERTIFICATE = "RESIDENTIAL_CERTIFICATE"
    PASSPORT = "PASSPORT"
    NATIONAL_ID = "NATIONAL_ID"
    DRIVING_LICENSE = "DRIVING_LICENSE"
    UTILITY_BILL = "UTILITY_BILL"
    OTHER = "OTHER"


class KycApplicationStatus(enum.StrEnum):
    """Lifecycle of the three-step KYC form.

    ``DRAFT`` accepts edits and uploads and ``SUBMITTED`` waits for staff.
    Staff approval moves the form to ``STAFF_APPROVED``, and only a manager
    gives the last approval (``VERIFIED``). ``REJECTED`` reopens the form so
    the customer can correct and resubmit.
    """

    DRAFT = "DRAFT"
    SUBMITTED = "SUBMITTED"
    STAFF_APPROVED = "STAFF_APPROVED"
    VERIFIED = "VERIFIED"
    REJECTED = "REJECTED"


class BranchStatus(enum.StrEnum):
    ACTIVE = "ACTIVE"
    INACTIVE = "INACTIVE"


class LoanInstallmentStatus(enum.StrEnum):
    PENDING = "PENDING"
    PAID = "PAID"
    FAILED = "FAILED"


def _values(enum_cls: type[enum.Enum]) -> list[str]:
    """Persist `.value` (not `.name`) strings in native Postgres enums."""

    return [member.value for member in enum_cls]


USER_ROLE_ENUM = SAEnum(
    UserRole,
    name="user_role",
    values_callable=_values,
    validate_strings=True,
)
ACCOUNT_TYPE_ENUM = SAEnum(
    AccountType,
    name="account_type",
    values_callable=_values,
    validate_strings=True,
)
ACCOUNT_STATUS_ENUM = SAEnum(
    AccountStatus,
    name="account_status",
    values_callable=_values,
    validate_strings=True,
)
TRANSACTION_TYPE_ENUM = SAEnum(
    TransactionType,
    name="transaction_type",
    values_callable=_values,
    validate_strings=True,
)
TRANSACTION_STATUS_ENUM = SAEnum(
    TransactionStatus,
    name="transaction_status",
    values_callable=_values,
    validate_strings=True,
)
KYC_STATUS_ENUM = SAEnum(
    KycStatus,
    name="kyc_status",
    values_callable=_values,
    validate_strings=True,
)
LOAN_STATUS_ENUM = SAEnum(
    LoanStatus,
    name="loan_status",
    values_callable=_values,
    validate_strings=True,
)
SERVICE_REQUEST_TYPE_ENUM = SAEnum(
    ServiceRequestType,
    name="service_request_type",
    values_callable=_values,
    validate_strings=True,
)
SERVICE_REQUEST_STATUS_ENUM = SAEnum(
    ServiceRequestStatus,
    name="service_request_status",
    values_callable=_values,
    validate_strings=True,
)
CARD_TYPE_ENUM = SAEnum(
    CardType,
    name="card_type",
    values_callable=_values,
    validate_strings=True,
)
CARD_STATUS_ENUM = SAEnum(
    CardStatus,
    name="card_status",
    values_callable=_values,
    validate_strings=True,
)
CARD_REQUEST_TYPE_ENUM = SAEnum(
    CardRequestType,
    name="card_request_type",
    values_callable=_values,
    validate_strings=True,
)
BILL_TYPE_ENUM = SAEnum(
    BillType,
    name="bill_type",
    values_callable=_values,
    validate_strings=True,
)
BILL_STATUS_ENUM = SAEnum(
    BillStatus,
    name="bill_status",
    values_callable=_values,
    validate_strings=True,
)
SCHEDULE_FREQUENCY_ENUM = SAEnum(
    ScheduleFrequency,
    name="schedule_frequency",
    values_callable=_values,
    validate_strings=True,
)
SCHEDULED_TRANSFER_STATUS_ENUM = SAEnum(
    ScheduledTransferStatus,
    name="scheduled_transfer_status",
    values_callable=_values,
    validate_strings=True,
)
TERM_DEPOSIT_STATUS_ENUM = SAEnum(
    TermDepositStatus,
    name="term_deposit_status",
    values_callable=_values,
    validate_strings=True,
)
BENEFICIARY_STATUS_ENUM = SAEnum(
    BeneficiaryStatus,
    name="beneficiary_status",
    values_callable=_values,
    validate_strings=True,
)
KYC_DOCUMENT_STATUS_ENUM = SAEnum(
    KycDocumentStatus,
    name="kyc_document_status",
    values_callable=_values,
    validate_strings=True,
)
KYC_DOCUMENT_TYPE_ENUM = SAEnum(
    KycDocumentType,
    name="kyc_document_type",
    values_callable=_values,
    validate_strings=True,
)
KYC_APPLICATION_STATUS_ENUM = SAEnum(
    KycApplicationStatus,
    name="kyc_application_status",
    values_callable=_values,
    validate_strings=True,
)
BRANCH_STATUS_ENUM = SAEnum(
    BranchStatus,
    name="branch_status",
    values_callable=_values,
    validate_strings=True,
)
LOAN_INSTALLMENT_STATUS_ENUM = SAEnum(
    LoanInstallmentStatus,
    name="loan_installment_status",
    values_callable=_values,
    validate_strings=True,
)

__all__ = [
    "ServiceRequestType",
    "ServiceRequestStatus",
    "RequestAuthority",
    "CardType",
    "CardStatus",
    "CardRequestType",
    "BillType",
    "BillStatus",
    "ScheduleFrequency",
    "ScheduledTransferStatus",
    "TermDepositStatus",
    "BeneficiaryStatus",
    "KycDocumentStatus",
    "KycDocumentType",
    "KycApplicationStatus",
    "BranchStatus",
    "LoanInstallmentStatus",
    "SERVICE_REQUEST_TYPE_ENUM",
    "SERVICE_REQUEST_STATUS_ENUM",
    "CARD_TYPE_ENUM",
    "CARD_STATUS_ENUM",
    "CARD_REQUEST_TYPE_ENUM",
    "BILL_TYPE_ENUM",
    "BILL_STATUS_ENUM",
    "SCHEDULE_FREQUENCY_ENUM",
    "SCHEDULED_TRANSFER_STATUS_ENUM",
    "TERM_DEPOSIT_STATUS_ENUM",
    "BENEFICIARY_STATUS_ENUM",
    "KYC_DOCUMENT_STATUS_ENUM",
    "KYC_DOCUMENT_TYPE_ENUM",
    "KYC_APPLICATION_STATUS_ENUM",
    "BRANCH_STATUS_ENUM",
    "LOAN_INSTALLMENT_STATUS_ENUM",
    "UserRole",
    "AccountType",
    "AccountStatus",
    "TransactionType",
    "TransactionStatus",
    "KycStatus",
    "LoanStatus",
    "USER_ROLE_ENUM",
    "ACCOUNT_TYPE_ENUM",
    "ACCOUNT_STATUS_ENUM",
    "TRANSACTION_TYPE_ENUM",
    "TRANSACTION_STATUS_ENUM",
    "KYC_STATUS_ENUM",
    "LOAN_STATUS_ENUM",
]
