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

__all__ = [
    "UserRole",
    "AccountType",
    "AccountStatus",
    "TransactionType",
    "TransactionStatus",
    "KycStatus",
    "USER_ROLE_ENUM",
    "ACCOUNT_TYPE_ENUM",
    "ACCOUNT_STATUS_ENUM",
    "TRANSACTION_TYPE_ENUM",
    "TRANSACTION_STATUS_ENUM",
    "KYC_STATUS_ENUM",
]
