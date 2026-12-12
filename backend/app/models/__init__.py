"""ORM model registry.

Importing this package registers every table on `Base.metadata`, which Alembic
autogenerate and `Base.metadata.create_all()` rely on.
"""

from app.db.base import Base
from app.models.audit_log import AuditLog
from app.models.bank_account import BankAccount
from app.models.enums import (
    AccountStatus,
    AccountType,
    KycStatus,
    LoanStatus,
    TransactionStatus,
    TransactionType,
    UserRole,
)
from app.models.loan import Loan
from app.models.refresh_token import RefreshToken
from app.models.system_setting import SystemSetting
from app.models.transaction import Transaction
from app.models.user import User

__all__ = [
    "Base",
    "AuditLog",
    "BankAccount",
    "Loan",
    "RefreshToken",
    "SystemSetting",
    "Transaction",
    "User",
    "UserRole",
    "AccountType",
    "AccountStatus",
    "TransactionType",
    "TransactionStatus",
    "KycStatus",
    "LoanStatus",
]
