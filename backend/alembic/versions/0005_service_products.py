"""Branches, service requests, cards, term deposits, bills, schedules, EMIs.

Revision ID: 0005_service_products
Revises: 0004_loans
Create Date: 2026-12-12

This revision adds the remaining AVARICE product surface. Two design points:

* `service_requests` is the single tracker for every consumer request that needs
  an officer decision (freeze/unfreeze/closure, card issuance and blocking, KYC,
  bill payments, fixed/recurring deposits, general service requests). Card
  requests therefore live here with `request_type` DEBIT_CARD/CREDIT_CARD/
  CARD_BLOCK/CARD_UNBLOCK instead of a redundant `card_requests` table; the
  issued plastic lives in `cards`.
* Money columns stay NUMERIC(18,4). Term deposits, bills and EMIs post their
  balance effects through the `transactions` ledger only.
"""

from __future__ import annotations

from collections.abc import Sequence

import sqlalchemy as sa
from sqlalchemy.dialects import postgresql

from alembic import op

revision: str = "0005_service_products"
down_revision: str | None = "0004_loans"
branch_labels: str | Sequence[str] | None = None
depends_on: str | Sequence[str] | None = None

UUID = postgresql.UUID(as_uuid=True)
MONEY = sa.Numeric(precision=18, scale=4)
RATE = sa.Numeric(precision=7, scale=4)
NOW = sa.text("now()")

ENUMS: dict[str, list[str]] = {
    "service_request_type": [
        "ACCOUNT_FREEZE",
        "ACCOUNT_UNFREEZE",
        "ACCOUNT_CLOSURE",
        "DEBIT_CARD",
        "CREDIT_CARD",
        "CARD_BLOCK",
        "CARD_UNBLOCK",
        "KYC_SUBMISSION",
        "BILL_PAYMENT",
        "FIXED_DEPOSIT",
        "RECURRING_DEPOSIT",
        "SERVICE_REQUEST",
    ],
    "service_request_status": [
        "PENDING",
        "UNDER_REVIEW",
        "APPROVED",
        "REJECTED",
        "CANCELLED",
        "PROCESSING",
        "COMPLETED",
        "FAILED",
    ],
    "card_type": ["DEBIT", "CREDIT"],
    "card_status": ["ACTIVE", "BLOCKED", "EXPIRED", "CLOSED"],
    "card_request_type": ["ISSUE", "BLOCK", "UNBLOCK"],
    "bill_type": [
        "ELECTRICITY",
        "WATER",
        "INTERNET",
        "PHONE",
        "INSURANCE",
        "OTHER",
    ],
    "bill_status": ["PENDING", "COMPLETED", "REJECTED", "CANCELLED", "FAILED"],
    "schedule_frequency": ["ONCE", "DAILY", "WEEKLY", "MONTHLY"],
    "scheduled_transfer_status": ["SCHEDULED", "COMPLETED", "CANCELLED", "FAILED"],
    "term_deposit_status": [
        "PENDING",
        "ACTIVE",
        "MATURED",
        "CLOSED",
        "REJECTED",
        "CANCELLED",
    ],
    "beneficiary_status": ["ACTIVE", "INACTIVE"],
    "kyc_document_status": ["PENDING", "VERIFIED", "REJECTED"],
    "kyc_document_type": [
        "PASSPORT",
        "NATIONAL_ID",
        "DRIVING_LICENSE",
        "UTILITY_BILL",
        "OTHER",
    ],
    "branch_status": ["ACTIVE", "INACTIVE"],
    "loan_installment_status": ["PENDING", "PAID", "FAILED"],
}


# Enum types that earlier revisions already created (0001_initial_schema).
# They are referenced here but must not be created or dropped again.
EXISTING_ENUMS: dict[str, list[str]] = {
    "user_role": ["ADMIN", "MANAGER", "STAFF", "CONSUMER"],
}


def _enum(name: str) -> postgresql.ENUM:
    values = ENUMS.get(name) or EXISTING_ENUMS[name]
    return postgresql.ENUM(*values, name=name, create_type=False)


def _money_default(value: str) -> sa.TextClause:
    return sa.text(value)


def upgrade() -> None:
    for name, values in ENUMS.items():
        joined = ", ".join(f"'{value}'" for value in values)
        op.execute(
            f"DO $$ BEGIN CREATE TYPE {name} AS ENUM ({joined}); "
            "EXCEPTION WHEN duplicate_object THEN NULL; END $$;"
        )

    op.create_table(
        "branches",
        sa.Column("id", UUID, server_default=sa.text("gen_random_uuid()"), nullable=False),
        sa.Column("branch_name", sa.String(120), nullable=False),
        sa.Column("branch_code", sa.String(12), nullable=False),
        sa.Column("address", sa.String(255), nullable=True),
        sa.Column(
            "status",
            _enum("branch_status"),
            server_default=sa.text("'ACTIVE'"),
            nullable=False,
        ),
        sa.Column("created_at", sa.DateTime(timezone=True), server_default=NOW, nullable=False),
        sa.PrimaryKeyConstraint("id", name="pk_branches"),
        sa.UniqueConstraint("branch_code", name="uq_branches_branch_code"),
        sa.CheckConstraint(
            "branch_code = upper(branch_code) AND char_length(branch_code) BETWEEN 2 AND 12",
            name="ck_branches_code_format",
        ),
    )
    op.create_index("ix_branches_status", "branches", ["status"])

    op.add_column("users", sa.Column("branch_id", UUID, nullable=True))
    op.create_foreign_key(
        "fk_users_branch_id_branches",
        "users",
        "branches",
        ["branch_id"],
        ["id"],
        ondelete="SET NULL",
    )
    op.create_index("ix_users_branch_id", "users", ["branch_id"])

    op.create_table(
        "beneficiaries",
        sa.Column("id", UUID, server_default=sa.text("gen_random_uuid()"), nullable=False),
        sa.Column("consumer_id", UUID, nullable=False),
        sa.Column("beneficiary_name", sa.String(120), nullable=False),
        sa.Column("account_number", sa.String(20), nullable=False),
        sa.Column("bank_name", sa.String(120), nullable=False),
        sa.Column(
            "status",
            _enum("beneficiary_status"),
            server_default=sa.text("'ACTIVE'"),
            nullable=False,
        ),
        sa.Column("created_at", sa.DateTime(timezone=True), server_default=NOW, nullable=False),
        sa.PrimaryKeyConstraint("id", name="pk_beneficiaries"),
        sa.CheckConstraint(
            "char_length(account_number) >= 4", name="ck_beneficiaries_account_number_length"
        ),
        sa.ForeignKeyConstraint(
            ["consumer_id"], ["users.id"], name="fk_beneficiaries_consumer_id_users",
            ondelete="CASCADE",
        ),
    )
    op.create_index("ix_beneficiaries_consumer_id", "beneficiaries", ["consumer_id"])
    op.create_index(
        "ix_beneficiaries_consumer_status", "beneficiaries", ["consumer_id", "status"]
    )

    op.create_table(
        "notifications",
        sa.Column("id", UUID, server_default=sa.text("gen_random_uuid()"), nullable=False),
        sa.Column("user_id", UUID, nullable=False),
        sa.Column("title", sa.String(160), nullable=False),
        sa.Column("message", sa.Text(), nullable=False),
        sa.Column("category", sa.String(40), server_default=sa.text("'GENERAL'"), nullable=False),
        sa.Column("is_read", sa.Boolean(), server_default=sa.text("false"), nullable=False),
        sa.Column("created_at", sa.DateTime(timezone=True), server_default=NOW, nullable=False),
        sa.PrimaryKeyConstraint("id", name="pk_notifications"),
        sa.ForeignKeyConstraint(
            ["user_id"], ["users.id"], name="fk_notifications_user_id_users",
            ondelete="CASCADE",
        ),
    )
    op.create_index("ix_notifications_user_id", "notifications", ["user_id"])
    op.create_index(
        "ix_notifications_user_unread",
        "notifications",
        ["user_id", "is_read", "created_at"],
    )

    op.create_table(
        "approval_limits",
        sa.Column("id", UUID, server_default=sa.text("gen_random_uuid()"), nullable=False),
        sa.Column("user_id", UUID, nullable=True),
        sa.Column("role", _enum("user_role"), nullable=False),
        sa.Column("request_type", _enum("service_request_type"), nullable=False),
        sa.Column("minimum_amount", MONEY, server_default=sa.text("0.0000"), nullable=False),
        sa.Column("maximum_amount", MONEY, server_default=sa.text("0.0000"), nullable=False),
        sa.Column("branch_id", UUID, nullable=True),
        sa.Column("is_active", sa.Boolean(), server_default=sa.text("true"), nullable=False),
        sa.Column("created_at", sa.DateTime(timezone=True), server_default=NOW, nullable=False),
        sa.PrimaryKeyConstraint("id", name="pk_approval_limits"),
        sa.UniqueConstraint(
            "role", "request_type", "branch_id", name="uq_approval_limits_role_type_branch"
        ),
        sa.CheckConstraint("maximum_amount >= 0", name="ck_approval_limits_maximum_non_negative"),
        sa.CheckConstraint("minimum_amount >= 0", name="ck_approval_limits_minimum_non_negative"),
        sa.CheckConstraint(
            "minimum_amount <= maximum_amount", name="ck_approval_limits_range_ordered"
        ),
        sa.ForeignKeyConstraint(
            ["user_id"], ["users.id"], name="fk_approval_limits_user_id_users",
            ondelete="CASCADE",
        ),
        sa.ForeignKeyConstraint(
            ["branch_id"], ["branches.id"], name="fk_approval_limits_branch_id_branches",
            ondelete="SET NULL",
        ),
    )
    op.create_index("ix_approval_limits_role", "approval_limits", ["role"])
    op.create_index("ix_approval_limits_active", "approval_limits", ["is_active"])

    op.create_table(
        "kyc_documents",
        sa.Column("id", UUID, server_default=sa.text("gen_random_uuid()"), nullable=False),
        sa.Column("consumer_id", UUID, nullable=False),
        sa.Column("document_type", _enum("kyc_document_type"), nullable=False),
        sa.Column("document_reference", sa.String(120), nullable=False),
        sa.Column(
            "verification_status",
            _enum("kyc_document_status"),
            server_default=sa.text("'PENDING'"),
            nullable=False,
        ),
        sa.Column("reviewer_note", sa.Text(), nullable=True),
        sa.Column("verified_by_id", UUID, nullable=True),
        sa.Column("verified_at", sa.DateTime(timezone=True), nullable=True),
        sa.Column("created_at", sa.DateTime(timezone=True), server_default=NOW, nullable=False),
        sa.PrimaryKeyConstraint("id", name="pk_kyc_documents"),
        sa.ForeignKeyConstraint(
            ["consumer_id"], ["users.id"], name="fk_kyc_documents_consumer_id_users",
            ondelete="CASCADE",
        ),
        sa.ForeignKeyConstraint(
            ["verified_by_id"], ["users.id"], name="fk_kyc_documents_verified_by_id_users",
            ondelete="SET NULL",
        ),
    )
    op.create_index("ix_kyc_documents_consumer_id", "kyc_documents", ["consumer_id"])
    op.create_index("ix_kyc_documents_status", "kyc_documents", ["verification_status"])

    op.create_table(
        "service_requests",
        sa.Column("id", UUID, server_default=sa.text("gen_random_uuid()"), nullable=False),
        sa.Column("reference_id", sa.String(32), nullable=False),
        sa.Column("consumer_id", UUID, nullable=False),
        sa.Column("account_id", UUID, nullable=True),
        sa.Column("request_type", _enum("service_request_type"), nullable=False),
        sa.Column("amount", MONEY, nullable=True),
        sa.Column("description", sa.Text(), nullable=False),
        sa.Column(
            "payload",
            postgresql.JSONB(astext_type=sa.Text()),
            server_default=sa.text("'{}'::jsonb"),
            nullable=False,
        ),
        sa.Column(
            "status",
            _enum("service_request_status"),
            server_default=sa.text("'PENDING'"),
            nullable=False,
        ),
        sa.Column("escalated", sa.Boolean(), server_default=sa.text("false"), nullable=False),
        sa.Column("assigned_to_id", UUID, nullable=True),
        sa.Column("reviewed_by_id", UUID, nullable=True),
        sa.Column("reviewed_at", sa.DateTime(timezone=True), nullable=True),
        sa.Column("officer_note", sa.Text(), nullable=True),
        sa.Column("rejection_reason", sa.Text(), nullable=True),
        sa.Column("created_at", sa.DateTime(timezone=True), server_default=NOW, nullable=False),
        sa.Column("updated_at", sa.DateTime(timezone=True), server_default=NOW, nullable=False),
        sa.PrimaryKeyConstraint("id", name="pk_service_requests"),
        sa.UniqueConstraint("reference_id", name="uq_service_requests_reference_id"),
        sa.CheckConstraint(
            "amount IS NULL OR amount > 0",
            name="ck_service_requests_amount_positive_when_set",
        ),
        sa.ForeignKeyConstraint(
            ["consumer_id"], ["users.id"], name="fk_service_requests_consumer_id_users",
            ondelete="CASCADE",
        ),
        sa.ForeignKeyConstraint(
            ["account_id"], ["bank_accounts.id"],
            name="fk_service_requests_account_id_bank_accounts", ondelete="SET NULL",
        ),
        sa.ForeignKeyConstraint(
            ["assigned_to_id"], ["users.id"],
            name="fk_service_requests_assigned_to_id_users", ondelete="SET NULL",
        ),
        sa.ForeignKeyConstraint(
            ["reviewed_by_id"], ["users.id"],
            name="fk_service_requests_reviewed_by_id_users", ondelete="SET NULL",
        ),
    )
    for name, columns in (
        ("ix_service_requests_consumer_id", ["consumer_id"]),
        ("ix_service_requests_status", ["status"]),
        ("ix_service_requests_status_created_at", ["status", "created_at"]),
        ("ix_service_requests_type_status", ["request_type", "status"]),
        ("ix_service_requests_consumer_created_at", ["consumer_id", "created_at"]),
        ("ix_service_requests_reviewed_by_id", ["reviewed_by_id"]),
    ):
        op.create_index(name, "service_requests", columns)

    op.create_table(
        "service_request_history",
        sa.Column("id", UUID, server_default=sa.text("gen_random_uuid()"), nullable=False),
        sa.Column("request_id", UUID, nullable=False),
        sa.Column("action", sa.String(60), nullable=False),
        sa.Column("performed_by_id", UUID, nullable=True),
        sa.Column("remarks", sa.Text(), nullable=True),
        sa.Column("created_at", sa.DateTime(timezone=True), server_default=NOW, nullable=False),
        sa.PrimaryKeyConstraint("id", name="pk_service_request_history"),
        sa.ForeignKeyConstraint(
            ["request_id"], ["service_requests.id"],
            name="fk_service_request_history_request_id_service_requests",
            ondelete="CASCADE",
        ),
        sa.ForeignKeyConstraint(
            ["performed_by_id"], ["users.id"],
            name="fk_service_request_history_performed_by_id_users", ondelete="SET NULL",
        ),
    )
    op.create_index(
        "ix_service_request_history_request_id",
        "service_request_history",
        ["request_id", "created_at"],
    )
    op.create_index(
        "ix_service_request_history_performed_by_id",
        "service_request_history",
        ["performed_by_id"],
    )

    op.create_table(
        "cards",
        sa.Column("id", UUID, server_default=sa.text("gen_random_uuid()"), nullable=False),
        sa.Column("consumer_id", UUID, nullable=False),
        sa.Column("account_id", UUID, nullable=False),
        sa.Column("card_type", _enum("card_type"), nullable=False),
        sa.Column("masked_card_number", sa.String(32), nullable=False),
        sa.Column("expiry_date", sa.Date(), nullable=False),
        sa.Column(
            "status", _enum("card_status"), server_default=sa.text("'ACTIVE'"), nullable=False
        ),
        sa.Column("issued_at", sa.DateTime(timezone=True), server_default=NOW, nullable=False),
        sa.PrimaryKeyConstraint("id", name="pk_cards"),
        sa.UniqueConstraint("masked_card_number", name="uq_cards_masked_card_number"),
        sa.ForeignKeyConstraint(
            ["consumer_id"], ["users.id"], name="fk_cards_consumer_id_users",
            ondelete="CASCADE",
        ),
        sa.ForeignKeyConstraint(
            ["account_id"], ["bank_accounts.id"], name="fk_cards_account_id_bank_accounts",
            ondelete="RESTRICT",
        ),
    )
    op.create_index("ix_cards_consumer_id", "cards", ["consumer_id"])
    op.create_index("ix_cards_status", "cards", ["status"])
    op.create_index("ix_cards_account_id", "cards", ["account_id"])

    op.create_table(
        "fixed_deposits",
        sa.Column("id", UUID, server_default=sa.text("gen_random_uuid()"), nullable=False),
        sa.Column("reference_id", sa.String(32), nullable=False),
        sa.Column("consumer_id", UUID, nullable=False),
        sa.Column("account_id", UUID, nullable=False),
        sa.Column("principal_amount", MONEY, nullable=False),
        sa.Column("interest_rate", RATE, nullable=False),
        sa.Column("duration_months", sa.Integer(), nullable=False),
        sa.Column("maturity_amount", MONEY, nullable=False),
        sa.Column("maturity_date", sa.Date(), nullable=False),
        sa.Column(
            "status", _enum("term_deposit_status"),
            server_default=sa.text("'PENDING'"), nullable=False,
        ),
        sa.Column("request_id", UUID, nullable=True),
        sa.Column("funding_transaction_id", UUID, nullable=True),
        sa.Column("created_at", sa.DateTime(timezone=True), server_default=NOW, nullable=False),
        sa.PrimaryKeyConstraint("id", name="pk_fixed_deposits"),
        sa.UniqueConstraint("reference_id", name="uq_fixed_deposits_reference_id"),
        sa.CheckConstraint("principal_amount > 0", name="ck_fixed_deposits_principal_positive"),
        sa.CheckConstraint("duration_months > 0", name="ck_fixed_deposits_duration_positive"),
        sa.CheckConstraint("interest_rate >= 0", name="ck_fixed_deposits_rate_non_negative"),
        sa.CheckConstraint(
            "maturity_amount >= principal_amount",
            name="ck_fixed_deposits_maturity_above_principal",
        ),
        sa.ForeignKeyConstraint(
            ["consumer_id"], ["users.id"], name="fk_fixed_deposits_consumer_id_users",
            ondelete="CASCADE",
        ),
        sa.ForeignKeyConstraint(
            ["account_id"], ["bank_accounts.id"],
            name="fk_fixed_deposits_account_id_bank_accounts", ondelete="RESTRICT",
        ),
        sa.ForeignKeyConstraint(
            ["request_id"], ["service_requests.id"],
            name="fk_fixed_deposits_request_id_service_requests", ondelete="SET NULL",
        ),
        sa.ForeignKeyConstraint(
            ["funding_transaction_id"], ["transactions.id"],
            name="fk_fixed_deposits_funding_transaction_id_transactions", ondelete="SET NULL",
        ),
    )
    op.create_index("ix_fixed_deposits_consumer_id", "fixed_deposits", ["consumer_id"])
    op.create_index("ix_fixed_deposits_status", "fixed_deposits", ["status"])

    op.create_table(
        "recurring_deposits",
        sa.Column("id", UUID, server_default=sa.text("gen_random_uuid()"), nullable=False),
        sa.Column("reference_id", sa.String(32), nullable=False),
        sa.Column("consumer_id", UUID, nullable=False),
        sa.Column("account_id", UUID, nullable=False),
        sa.Column("monthly_amount", MONEY, nullable=False),
        sa.Column("interest_rate", RATE, nullable=False),
        sa.Column("duration_months", sa.Integer(), nullable=False),
        sa.Column("maturity_amount", MONEY, nullable=False),
        sa.Column("installments_paid", sa.Integer(), server_default=sa.text("0"), nullable=False),
        sa.Column("next_installment_date", sa.Date(), nullable=True),
        sa.Column(
            "status", _enum("term_deposit_status"),
            server_default=sa.text("'PENDING'"), nullable=False,
        ),
        sa.Column("request_id", UUID, nullable=True),
        sa.Column("created_at", sa.DateTime(timezone=True), server_default=NOW, nullable=False),
        sa.PrimaryKeyConstraint("id", name="pk_recurring_deposits"),
        sa.UniqueConstraint("reference_id", name="uq_recurring_deposits_reference_id"),
        sa.CheckConstraint("monthly_amount > 0", name="ck_recurring_deposits_monthly_positive"),
        sa.CheckConstraint("duration_months > 0", name="ck_recurring_deposits_duration_positive"),
        sa.CheckConstraint("interest_rate >= 0", name="ck_recurring_deposits_rate_non_negative"),
        sa.CheckConstraint(
            "installments_paid >= 0", name="ck_recurring_deposits_installments_non_negative"
        ),
        sa.ForeignKeyConstraint(
            ["consumer_id"], ["users.id"], name="fk_recurring_deposits_consumer_id_users",
            ondelete="CASCADE",
        ),
        sa.ForeignKeyConstraint(
            ["account_id"], ["bank_accounts.id"],
            name="fk_recurring_deposits_account_id_bank_accounts", ondelete="RESTRICT",
        ),
        sa.ForeignKeyConstraint(
            ["request_id"], ["service_requests.id"],
            name="fk_recurring_deposits_request_id_service_requests", ondelete="SET NULL",
        ),
    )
    op.create_index("ix_recurring_deposits_consumer_id", "recurring_deposits", ["consumer_id"])
    op.create_index("ix_recurring_deposits_status", "recurring_deposits", ["status"])

    op.create_table(
        "bill_payments",
        sa.Column("id", UUID, server_default=sa.text("gen_random_uuid()"), nullable=False),
        sa.Column("reference_id", sa.String(32), nullable=False),
        sa.Column("consumer_id", UUID, nullable=False),
        sa.Column("account_id", UUID, nullable=False),
        sa.Column("biller_name", sa.String(120), nullable=False),
        sa.Column("bill_type", _enum("bill_type"), nullable=False),
        sa.Column("amount", MONEY, nullable=False),
        sa.Column(
            "status", _enum("bill_status"), server_default=sa.text("'PENDING'"), nullable=False
        ),
        sa.Column("request_id", UUID, nullable=True),
        sa.Column("transaction_id", UUID, nullable=True),
        sa.Column("created_at", sa.DateTime(timezone=True), server_default=NOW, nullable=False),
        sa.PrimaryKeyConstraint("id", name="pk_bill_payments"),
        sa.UniqueConstraint("reference_id", name="uq_bill_payments_reference_id"),
        sa.CheckConstraint("amount > 0", name="ck_bill_payments_amount_positive"),
        sa.ForeignKeyConstraint(
            ["consumer_id"], ["users.id"], name="fk_bill_payments_consumer_id_users",
            ondelete="CASCADE",
        ),
        sa.ForeignKeyConstraint(
            ["account_id"], ["bank_accounts.id"],
            name="fk_bill_payments_account_id_bank_accounts", ondelete="RESTRICT",
        ),
        sa.ForeignKeyConstraint(
            ["request_id"], ["service_requests.id"],
            name="fk_bill_payments_request_id_service_requests", ondelete="SET NULL",
        ),
        sa.ForeignKeyConstraint(
            ["transaction_id"], ["transactions.id"],
            name="fk_bill_payments_transaction_id_transactions", ondelete="SET NULL",
        ),
    )
    op.create_index("ix_bill_payments_consumer_id", "bill_payments", ["consumer_id"])
    op.create_index("ix_bill_payments_status", "bill_payments", ["status"])
    op.create_index("ix_bill_payments_account_id", "bill_payments", ["account_id"])

    op.create_table(
        "scheduled_transfers",
        sa.Column("id", UUID, server_default=sa.text("gen_random_uuid()"), nullable=False),
        sa.Column("reference_id", sa.String(32), nullable=False),
        sa.Column("consumer_id", UUID, nullable=False),
        sa.Column("sender_account_id", UUID, nullable=False),
        sa.Column("receiver_account_id", UUID, nullable=False),
        sa.Column("amount", MONEY, nullable=False),
        sa.Column("description", sa.String(255), nullable=True),
        sa.Column("scheduled_at", sa.DateTime(timezone=True), nullable=False),
        sa.Column(
            "frequency", _enum("schedule_frequency"),
            server_default=sa.text("'ONCE'"), nullable=False,
        ),
        sa.Column(
            "status", _enum("scheduled_transfer_status"),
            server_default=sa.text("'SCHEDULED'"), nullable=False,
        ),
        sa.Column("last_run_at", sa.DateTime(timezone=True), nullable=True),
        sa.Column("last_transaction_id", UUID, nullable=True),
        sa.Column("created_at", sa.DateTime(timezone=True), server_default=NOW, nullable=False),
        sa.PrimaryKeyConstraint("id", name="pk_scheduled_transfers"),
        sa.UniqueConstraint("reference_id", name="uq_scheduled_transfers_reference_id"),
        sa.CheckConstraint("amount > 0", name="ck_scheduled_transfers_amount_positive"),
        sa.CheckConstraint(
            "sender_account_id <> receiver_account_id",
            name="ck_scheduled_transfers_accounts_differ",
        ),
        sa.ForeignKeyConstraint(
            ["consumer_id"], ["users.id"],
            name="fk_scheduled_transfers_consumer_id_users", ondelete="CASCADE",
        ),
        sa.ForeignKeyConstraint(
            ["sender_account_id"], ["bank_accounts.id"],
            name="fk_scheduled_transfers_sender_account_id_bank_accounts",
            ondelete="RESTRICT",
        ),
        sa.ForeignKeyConstraint(
            ["receiver_account_id"], ["bank_accounts.id"],
            name="fk_scheduled_transfers_receiver_account_id_bank_accounts",
            ondelete="RESTRICT",
        ),
        sa.ForeignKeyConstraint(
            ["last_transaction_id"], ["transactions.id"],
            name="fk_scheduled_transfers_last_transaction_id_transactions",
            ondelete="SET NULL",
        ),
    )
    op.create_index("ix_scheduled_transfers_consumer_id", "scheduled_transfers", ["consumer_id"])
    op.create_index(
        "ix_scheduled_transfers_status_scheduled_at",
        "scheduled_transfers",
        ["status", "scheduled_at"],
    )

    op.add_column(
        "loans",
        sa.Column("outstanding_amount", MONEY, server_default=sa.text("0.0000"), nullable=False),
    )
    op.create_check_constraint(
        "ck_loans_outstanding_non_negative", "loans", "outstanding_amount >= 0"
    )

    op.create_table(
        "loan_repayments",
        sa.Column("id", UUID, server_default=sa.text("gen_random_uuid()"), nullable=False),
        sa.Column("loan_id", UUID, nullable=False),
        sa.Column("installment_number", sa.Integer(), nullable=False),
        sa.Column("amount", MONEY, nullable=False),
        sa.Column("principal_portion", MONEY, server_default=sa.text("0.0000"), nullable=False),
        sa.Column("interest_portion", MONEY, server_default=sa.text("0.0000"), nullable=False),
        sa.Column("due_date", sa.Date(), nullable=False),
        sa.Column("payment_date", sa.DateTime(timezone=True), nullable=True),
        sa.Column(
            "status", _enum("loan_installment_status"),
            server_default=sa.text("'PENDING'"), nullable=False,
        ),
        sa.Column("transaction_id", UUID, nullable=True),
        sa.Column("created_at", sa.DateTime(timezone=True), server_default=NOW, nullable=False),
        sa.PrimaryKeyConstraint("id", name="pk_loan_repayments"),
        sa.CheckConstraint("amount > 0", name="ck_loan_repayments_amount_positive"),
        sa.CheckConstraint(
            "installment_number > 0", name="ck_loan_repayments_installment_positive"
        ),
        sa.CheckConstraint(
            "principal_portion >= 0", name="ck_loan_repayments_principal_non_negative"
        ),
        sa.CheckConstraint(
            "interest_portion >= 0", name="ck_loan_repayments_interest_non_negative"
        ),
        sa.ForeignKeyConstraint(
            ["loan_id"], ["loans.id"], name="fk_loan_repayments_loan_id_loans",
            ondelete="CASCADE",
        ),
        sa.ForeignKeyConstraint(
            ["transaction_id"], ["transactions.id"],
            name="fk_loan_repayments_transaction_id_transactions", ondelete="SET NULL",
        ),
    )
    op.create_index("ix_loan_repayments_loan_id", "loan_repayments", ["loan_id"])
    op.create_index(
        "ix_loan_repayments_loan_status", "loan_repayments", ["loan_id", "status"]
    )


def downgrade() -> None:
    op.drop_index("ix_loan_repayments_loan_status", table_name="loan_repayments")
    op.drop_index("ix_loan_repayments_loan_id", table_name="loan_repayments")
    op.drop_table("loan_repayments")
    op.drop_constraint("ck_loans_outstanding_non_negative", "loans", type_="check")
    op.drop_column("loans", "outstanding_amount")

    op.drop_index("ix_scheduled_transfers_status_scheduled_at", table_name="scheduled_transfers")
    op.drop_index("ix_scheduled_transfers_consumer_id", table_name="scheduled_transfers")
    op.drop_table("scheduled_transfers")

    op.drop_index("ix_bill_payments_account_id", table_name="bill_payments")
    op.drop_index("ix_bill_payments_status", table_name="bill_payments")
    op.drop_index("ix_bill_payments_consumer_id", table_name="bill_payments")
    op.drop_table("bill_payments")

    op.drop_index("ix_recurring_deposits_status", table_name="recurring_deposits")
    op.drop_index("ix_recurring_deposits_consumer_id", table_name="recurring_deposits")
    op.drop_table("recurring_deposits")

    op.drop_index("ix_fixed_deposits_status", table_name="fixed_deposits")
    op.drop_index("ix_fixed_deposits_consumer_id", table_name="fixed_deposits")
    op.drop_table("fixed_deposits")

    op.drop_index("ix_cards_account_id", table_name="cards")
    op.drop_index("ix_cards_status", table_name="cards")
    op.drop_index("ix_cards_consumer_id", table_name="cards")
    op.drop_table("cards")

    op.drop_index(
        "ix_service_request_history_performed_by_id", table_name="service_request_history"
    )
    op.drop_index("ix_service_request_history_request_id", table_name="service_request_history")
    op.drop_table("service_request_history")

    for name in (
        "ix_service_requests_reviewed_by_id",
        "ix_service_requests_consumer_created_at",
        "ix_service_requests_type_status",
        "ix_service_requests_status_created_at",
        "ix_service_requests_status",
        "ix_service_requests_consumer_id",
    ):
        op.drop_index(name, table_name="service_requests")
    op.drop_table("service_requests")

    op.drop_index("ix_kyc_documents_status", table_name="kyc_documents")
    op.drop_index("ix_kyc_documents_consumer_id", table_name="kyc_documents")
    op.drop_table("kyc_documents")

    op.drop_index("ix_approval_limits_active", table_name="approval_limits")
    op.drop_index("ix_approval_limits_role", table_name="approval_limits")
    op.drop_table("approval_limits")

    op.drop_index("ix_notifications_user_unread", table_name="notifications")
    op.drop_index("ix_notifications_user_id", table_name="notifications")
    op.drop_table("notifications")

    op.drop_index("ix_beneficiaries_consumer_status", table_name="beneficiaries")
    op.drop_index("ix_beneficiaries_consumer_id", table_name="beneficiaries")
    op.drop_table("beneficiaries")

    op.drop_index("ix_users_branch_id", table_name="users")
    op.drop_constraint("fk_users_branch_id_branches", "users", type_="foreignkey")
    op.drop_column("users", "branch_id")

    op.drop_index("ix_branches_status", table_name="branches")
    op.drop_table("branches")

    for name in ENUMS:
        op.execute(f"DROP TYPE IF EXISTS {name}")
