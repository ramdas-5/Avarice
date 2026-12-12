"""ORM model registry.

Importing this package registers every table on `Base.metadata`, which Alembic
autogenerate and `Base.metadata.create_all()` rely on.
"""

from app.db.base import Base
from app.models.approval_limit import ApprovalLimit
from app.models.audit_log import AuditLog
from app.models.bank_account import BankAccount
from app.models.beneficiary import Beneficiary
from app.models.bill_payment import BillPayment
from app.models.branch import Branch
from app.models.card import Card
from app.models.enums import (
    AccountStatus,
    AccountType,
    BeneficiaryStatus,
    BillStatus,
    BillType,
    BranchStatus,
    CardRequestType,
    CardStatus,
    CardType,
    KycApplicationStatus,
    KycDocumentStatus,
    KycDocumentType,
    KycStatus,
    LoanInstallmentStatus,
    LoanStatus,
    RequestAuthority,
    ScheduledTransferStatus,
    ScheduleFrequency,
    ServiceRequestStatus,
    ServiceRequestType,
    TermDepositStatus,
    TransactionStatus,
    TransactionType,
    UserRole,
)
from app.models.kyc_application import KycApplication
from app.models.kyc_document import KycDocument
from app.models.loan import Loan
from app.models.loan_repayment import LoanRepayment
from app.models.notification import Notification
from app.models.refresh_token import RefreshToken
from app.models.scheduled_transfer import ScheduledTransfer
from app.models.service_request import ServiceRequest, ServiceRequestHistory
from app.models.system_setting import SystemSetting
from app.models.term_deposit import FixedDeposit, RecurringDeposit
from app.models.transaction import Transaction
from app.models.user import User

__all__ = [
    "Base",
    "ApprovalLimit",
    "AuditLog",
    "BankAccount",
    "Beneficiary",
    "BillPayment",
    "Branch",
    "Card",
    "FixedDeposit",
    "KycApplication",
    "KycDocument",
    "Loan",
    "LoanRepayment",
    "Notification",
    "RecurringDeposit",
    "RefreshToken",
    "ScheduledTransfer",
    "ServiceRequest",
    "ServiceRequestHistory",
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
]
