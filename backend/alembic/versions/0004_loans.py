"""Consumer loan applications with a three-stage review chain.

Revision ID: 0004_loans
Revises: 0003_query_indexes
Create Date: 2026-12-12

The loan workflow is deliberately separate from `transactions`: a loan is a
request with its own lifecycle, while disbursement still posts an immutable
DEPOSIT ledger entry (referenced by `disbursement_transaction_id`) so balances
can never move outside the ledger.
"""

from __future__ import annotations

from collections.abc import Sequence

import sqlalchemy as sa
from sqlalchemy.dialects import postgresql

from alembic import op

# revision identifiers, used by Alembic.
revision: str = "0004_loans"
down_revision: str | None = "0003_query_indexes"
branch_labels: str | Sequence[str] | None = None
depends_on: str | Sequence[str] | None = None

LOAN_STATUS = postgresql.ENUM(
    "SUBMITTED",
    "STAFF_APPROVED",
    "MANAGER_APPROVED",
    "APPROVED",
    "REJECTED",
    "CANCELLED",
    name="loan_status",
    create_type=False,
)


def upgrade() -> None:
    op.execute(
        "DO $$ BEGIN "
        "CREATE TYPE loan_status AS ENUM "
        "('SUBMITTED', 'STAFF_APPROVED', 'MANAGER_APPROVED', "
        "'APPROVED', 'REJECTED', 'CANCELLED'); "
        "EXCEPTION WHEN duplicate_object THEN NULL; "
        "END $$;"
    )

    op.create_table(
        "loans",
        sa.Column(
            "id",
            postgresql.UUID(as_uuid=True),
            server_default=sa.text("gen_random_uuid()"),
            nullable=False,
        ),
        sa.Column("reference_id", sa.String(length=32), nullable=False),
        sa.Column("user_id", postgresql.UUID(as_uuid=True), nullable=False),
        sa.Column("account_id", postgresql.UUID(as_uuid=True), nullable=False),
        sa.Column("amount", sa.Numeric(precision=18, scale=4), nullable=False),
        sa.Column("term_months", sa.Integer(), nullable=False),
        sa.Column(
            "annual_interest_rate",
            sa.Numeric(precision=7, scale=4),
            server_default=sa.text("0.0000"),
            nullable=False,
        ),
        sa.Column(
            "monthly_payment",
            sa.Numeric(precision=18, scale=4),
            server_default=sa.text("0.0000"),
            nullable=False,
        ),
        sa.Column("purpose", sa.String(length=255), nullable=False),
        sa.Column(
            "status",
            LOAN_STATUS,
            server_default=sa.text("'SUBMITTED'"),
            nullable=False,
        ),
        sa.Column("staff_approved_by_id", postgresql.UUID(as_uuid=True), nullable=True),
        sa.Column("staff_decided_at", sa.DateTime(timezone=True), nullable=True),
        sa.Column("staff_note", sa.Text(), nullable=True),
        sa.Column("manager_approved_by_id", postgresql.UUID(as_uuid=True), nullable=True),
        sa.Column("manager_decided_at", sa.DateTime(timezone=True), nullable=True),
        sa.Column("manager_note", sa.Text(), nullable=True),
        sa.Column("admin_approved_by_id", postgresql.UUID(as_uuid=True), nullable=True),
        sa.Column("admin_decided_at", sa.DateTime(timezone=True), nullable=True),
        sa.Column("admin_note", sa.Text(), nullable=True),
        sa.Column("rejected_by_id", postgresql.UUID(as_uuid=True), nullable=True),
        sa.Column("rejected_at", sa.DateTime(timezone=True), nullable=True),
        sa.Column("rejection_reason", sa.Text(), nullable=True),
        sa.Column("disbursed_at", sa.DateTime(timezone=True), nullable=True),
        sa.Column(
            "disbursement_transaction_id",
            postgresql.UUID(as_uuid=True),
            nullable=True,
        ),
        sa.Column(
            "created_at",
            sa.DateTime(timezone=True),
            server_default=sa.text("now()"),
            nullable=False,
        ),
        sa.Column(
            "updated_at",
            sa.DateTime(timezone=True),
            server_default=sa.text("now()"),
            nullable=False,
        ),
        sa.PrimaryKeyConstraint("id", name="pk_loans"),
        sa.UniqueConstraint("reference_id", name="uq_loans_reference_id"),
        sa.CheckConstraint("amount > 0", name="ck_loans_amount_positive"),
        sa.CheckConstraint("term_months > 0", name="ck_loans_term_positive"),
        sa.CheckConstraint(
            "annual_interest_rate >= 0", name="ck_loans_interest_non_negative"
        ),
        sa.CheckConstraint(
            "monthly_payment >= 0", name="ck_loans_payment_non_negative"
        ),
        sa.ForeignKeyConstraint(
            ["user_id"],
            ["users.id"],
            name="fk_loans_user_id_users",
            ondelete="RESTRICT",
        ),
        sa.ForeignKeyConstraint(
            ["account_id"],
            ["bank_accounts.id"],
            name="fk_loans_account_id_bank_accounts",
            ondelete="RESTRICT",
        ),
        sa.ForeignKeyConstraint(
            ["staff_approved_by_id"],
            ["users.id"],
            name="fk_loans_staff_approved_by_id_users",
            ondelete="SET NULL",
        ),
        sa.ForeignKeyConstraint(
            ["manager_approved_by_id"],
            ["users.id"],
            name="fk_loans_manager_approved_by_id_users",
            ondelete="SET NULL",
        ),
        sa.ForeignKeyConstraint(
            ["admin_approved_by_id"],
            ["users.id"],
            name="fk_loans_admin_approved_by_id_users",
            ondelete="SET NULL",
        ),
        sa.ForeignKeyConstraint(
            ["rejected_by_id"],
            ["users.id"],
            name="fk_loans_rejected_by_id_users",
            ondelete="SET NULL",
        ),
        sa.ForeignKeyConstraint(
            ["disbursement_transaction_id"],
            ["transactions.id"],
            name="fk_loans_disbursement_transaction_id_transactions",
            ondelete="SET NULL",
        ),
    )

    op.create_index("ix_loans_user_id", "loans", ["user_id"], unique=False)
    op.create_index("ix_loans_status", "loans", ["status"], unique=False)
    op.create_index(
        "ix_loans_status_created_at", "loans", ["status", "created_at"], unique=False
    )
    op.create_index(
        "ix_loans_user_id_created_at", "loans", ["user_id", "created_at"], unique=False
    )
    op.create_index("ix_loans_created_at", "loans", ["created_at"], unique=False)
    op.create_index(
        "uq_loans_pending_user",
        "loans",
        ["user_id"],
        unique=True,
        postgresql_where=sa.text(
            "status IN ('SUBMITTED', 'STAFF_APPROVED', 'MANAGER_APPROVED')"
        ),
    )


def downgrade() -> None:
    op.drop_index("uq_loans_pending_user", table_name="loans")
    op.drop_index("ix_loans_created_at", table_name="loans")
    op.drop_index("ix_loans_user_id_created_at", table_name="loans")
    op.drop_index("ix_loans_status_created_at", table_name="loans")
    op.drop_index("ix_loans_status", table_name="loans")
    op.drop_index("ix_loans_user_id", table_name="loans")
    op.drop_table("loans")
    op.execute("DROP TYPE IF EXISTS loan_status")
