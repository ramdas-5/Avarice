"""Phase 1 schema-contract tests.

These tests do not need a database: they assert that the ORM metadata itself
preserves the financial/security invariants required by AGENTS.md.
"""

from __future__ import annotations

from decimal import Decimal

from sqlalchemy import CheckConstraint, Float, Numeric, UniqueConstraint

from app.db.base import Base
from app.models import AuditLog, BankAccount, Loan, Transaction, User
from app.models.enums import (
    AccountStatus,
    AccountType,
    LoanStatus,
    TransactionStatus,
    TransactionType,
    UserRole,
)

MONEY_COLUMNS: dict[str, tuple[str, ...]] = {
    "bank_accounts": ("balance", "daily_transfer_limit"),
    "transactions": ("amount",),
    "loans": ("amount", "monthly_payment", "outstanding_amount"),
    "loan_repayments": ("amount", "principal_portion", "interest_portion"),
    "fixed_deposits": ("principal_amount", "maturity_amount"),
    "recurring_deposits": ("monthly_amount", "maturity_amount"),
    "bill_payments": ("amount",),
    "scheduled_transfers": ("amount",),
    "service_requests": ("amount",),
    "approval_limits": ("minimum_amount", "maximum_amount"),
    "kyc_applications": ("annual_income",),
}


def test_expected_tables_exist() -> None:
    assert set(Base.metadata.tables) == {
        "users",
        "bank_accounts",
        "transactions",
        "audit_logs",
        "refresh_tokens",
        "system_settings",
        "loans",
        "loan_repayments",
        "branches",
        "beneficiaries",
        "notifications",
        "approval_limits",
        "kyc_applications",
        "kyc_documents",
        "cards",
        "fixed_deposits",
        "recurring_deposits",
        "bill_payments",
        "scheduled_transfers",
        "service_requests",
        "service_request_history",
    }


def test_money_uses_numeric_18_4_not_float() -> None:
    for table in Base.metadata.sorted_tables:
        for column in table.columns:
            assert not isinstance(column.type, Float), (
                f"{table.name}.{column.name} must not use a floating-point type"
            )

    for table_name, column_names in MONEY_COLUMNS.items():
        table = Base.metadata.tables[table_name]
        for column_name in column_names:
            column_type = table.c[column_name].type
            assert isinstance(column_type, Numeric)
            assert (column_type.precision, column_type.scale) == (18, 4)

    assert isinstance(BankAccount.__table__.c.balance.type, Numeric)
    assert isinstance(Transaction.__table__.c.amount.type, Numeric)
    assert isinstance(Loan.__table__.c.amount.type, Numeric)
    rate_type = Loan.__table__.c.annual_interest_rate.type
    assert isinstance(rate_type, Numeric)
    assert (rate_type.precision, rate_type.scale) == (7, 4)


def test_money_defaults_are_decimal() -> None:
    assert BankAccount.__table__.c.balance.default.arg == Decimal("0.0000")
    assert BankAccount.__table__.c.daily_transfer_limit.default.arg == Decimal("10000.0000")


def test_transaction_idempotency_is_database_enforced() -> None:
    unique_constraints = {
        constraint.name
        for constraint in Transaction.__table__.constraints
        if isinstance(constraint, UniqueConstraint)
    }
    assert "uq_transactions_reference_id" in unique_constraints
    assert "uq_transactions_idempotency_key" in unique_constraints


def test_transaction_party_shape_check_exists() -> None:
    checks = {
        constraint.name
        for constraint in Transaction.__table__.constraints
        if isinstance(constraint, CheckConstraint)
    }
    assert "ck_transactions_amount_positive" in checks
    assert "ck_transactions_party_shape" in checks


def test_decision_enums_match_rbac_spec() -> None:
    assert {role.value for role in UserRole} == {"ADMIN", "MANAGER", "STAFF", "CONSUMER"}
    assert {kind.value for kind in AccountType} == {"SAVINGS", "CHECKING"}
    assert {status.value for status in AccountStatus} == {"ACTIVE", "FROZEN", "CLOSED"}
    assert {kind.value for kind in TransactionType} == {
        "DEPOSIT",
        "WITHDRAWAL",
        "TRANSFER",
    }
    assert {status.value for status in TransactionStatus} == {
        "PENDING",
        "COMPLETED",
        "FAILED",
        "REVERSED",
    }
    assert {status.value for status in LoanStatus} == {
        "SUBMITTED",
        "STAFF_APPROVED",
        "MANAGER_APPROVED",
        "APPROVED",
        "REJECTED",
        "CANCELLED",
    }


def test_audit_log_is_append_only_by_construction() -> None:
    # The audit table has no update/delete cascade from users; actor removal is
    # SET NULL so history survives account lifecycle changes.
    actor_fk = next(iter(AuditLog.__table__.c.actor_id.foreign_keys))
    assert actor_fk.ondelete == "SET NULL"
    assert AuditLog.__table__.c.metadata_json.nullable is False


def test_users_have_no_self_service_fields() -> None:
    # Guards against accidentally introducing a public registration flow later.
    assert User.__table__.c.must_change_password.nullable is False
    assert User.__table__.c.is_active.nullable is False
    assert User.__table__.c.role.nullable is False
