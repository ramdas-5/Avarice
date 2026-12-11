"""Auth, KYC, reversals, refresh-token revocation, and system settings.

Revision ID: 0002_auth_banking
Revises: 0001_initial_schema
Create Date: 2026-12-11

Adds the state required by Phase 2+ without mutating the Phase 1 money/ledger
contracts:
* `kyc_status` lifecycle for consumer onboarding.
* `token_version` for immediate access-token invalidation.
* `refresh_tokens` as the DB-backed rotation/revocation allowlist.
* `reversal_of_id` links immutable correction entries to their original.
* `system_settings` for admin-controlled global bank parameters.
"""

from __future__ import annotations

from collections.abc import Sequence

import sqlalchemy as sa
from sqlalchemy.dialects import postgresql

from alembic import op

# revision identifiers, used by Alembic.
revision: str = "0002_auth_banking"
down_revision: str | None = "0001_initial_schema"
branch_labels: str | Sequence[str] | None = None
depends_on: str | Sequence[str] | None = None

KYC_STATUS = postgresql.ENUM(
    "PENDING",
    "VERIFIED",
    "REJECTED",
    name="kyc_status",
    create_type=False,
)


def upgrade() -> None:
    op.execute(
        "DO $$ BEGIN "
        "CREATE TYPE kyc_status AS ENUM ('PENDING', 'VERIFIED', 'REJECTED'); "
        "EXCEPTION WHEN duplicate_object THEN NULL; "
        "END $$;"
    )

    # ------------------------------------------------------------------
    # users: KYC + immediate token invalidation
    # ------------------------------------------------------------------
    op.add_column(
        "users",
        sa.Column(
            "kyc_status",
            KYC_STATUS,
            server_default=sa.text("'PENDING'"),
            nullable=False,
        ),
    )
    op.add_column(
        "users",
        sa.Column("kyc_verified_at", sa.DateTime(timezone=True), nullable=True),
    )
    op.add_column(
        "users",
        sa.Column("kyc_verified_by_id", postgresql.UUID(as_uuid=True), nullable=True),
    )
    op.add_column(
        "users",
        sa.Column(
            "token_version",
            sa.Integer(),
            server_default=sa.text("0"),
            nullable=False,
        ),
    )
    op.create_foreign_key(
        op.f("fk_users_kyc_verified_by_id_users"),
        "users",
        "users",
        ["kyc_verified_by_id"],
        ["id"],
        ondelete="SET NULL",
    )
    op.create_index("ix_users_kyc_status", "users", ["kyc_status"], unique=False)
    op.create_index(
        "ix_users_kyc_verified_by_id", "users", ["kyc_verified_by_id"], unique=False
    )

    # Existing privileged accounts are already vetted; consumers must be
    # verified explicitly through the manager KYC endpoint.
    op.execute(
        "UPDATE users SET kyc_status = 'VERIFIED', kyc_verified_at = now() "
        "WHERE role IN ('ADMIN', 'MANAGER', 'STAFF')"
    )

    # ------------------------------------------------------------------
    # transactions: immutable reversal link + approval metadata
    # ------------------------------------------------------------------
    op.add_column(
        "transactions",
        sa.Column("approved_at", sa.DateTime(timezone=True), nullable=True),
    )
    op.add_column(
        "transactions",
        sa.Column("reversal_of_id", postgresql.UUID(as_uuid=True), nullable=True),
    )
    op.add_column(
        "transactions",
        sa.Column("failure_reason", sa.Text(), nullable=True),
    )
    op.create_unique_constraint(
        op.f("uq_transactions_reversal_of_id"),
        "transactions",
        ["reversal_of_id"],
    )
    op.create_foreign_key(
        op.f("fk_transactions_reversal_of_id_transactions"),
        "transactions",
        "transactions",
        ["reversal_of_id"],
        ["id"],
        ondelete="SET NULL",
    )

    # ------------------------------------------------------------------
    # refresh tokens (rotation + revocation allowlist)
    # ------------------------------------------------------------------
    op.create_table(
        "refresh_tokens",
        sa.Column(
            "id",
            postgresql.UUID(as_uuid=True),
            server_default=sa.text("gen_random_uuid()"),
            nullable=False,
        ),
        sa.Column("user_id", postgresql.UUID(as_uuid=True), nullable=False),
        sa.Column("jti", postgresql.UUID(as_uuid=True), nullable=False),
        sa.Column("token_hash", sa.String(length=64), nullable=False),
        sa.Column("expires_at", sa.DateTime(timezone=True), nullable=False),
        sa.Column("revoked_at", sa.DateTime(timezone=True), nullable=True),
        sa.Column("replaced_by_jti", postgresql.UUID(as_uuid=True), nullable=True),
        sa.Column(
            "created_at",
            sa.DateTime(timezone=True),
            server_default=sa.text("now()"),
            nullable=False,
        ),
        sa.Column("ip_address", postgresql.INET(), nullable=True),
        sa.Column("user_agent", sa.String(length=255), nullable=True),
        sa.PrimaryKeyConstraint("id", name=op.f("pk_refresh_tokens")),
        sa.UniqueConstraint("jti", name=op.f("uq_refresh_tokens_jti")),
        sa.ForeignKeyConstraint(
            ["user_id"],
            ["users.id"],
            name=op.f("fk_refresh_tokens_user_id_users"),
            ondelete="CASCADE",
        ),
    )
    op.create_index(
        "ix_refresh_tokens_user_id", "refresh_tokens", ["user_id"], unique=False
    )
    op.create_index(
        "ix_refresh_tokens_expires_at", "refresh_tokens", ["expires_at"], unique=False
    )
    op.create_index(
        "ix_refresh_tokens_revoked_at", "refresh_tokens", ["revoked_at"], unique=False
    )
    op.create_index(
        "ix_refresh_tokens_user_id_revoked_at",
        "refresh_tokens",
        ["user_id", "revoked_at"],
        unique=False,
    )

    # ------------------------------------------------------------------
    # system settings
    # ------------------------------------------------------------------
    op.create_table(
        "system_settings",
        sa.Column("key", sa.String(length=64), nullable=False),
        sa.Column(
            "value",
            postgresql.JSONB(astext_type=sa.Text()),
            server_default=sa.text("'null'::jsonb"),
            nullable=False,
        ),
        sa.Column("description", sa.String(length=255), nullable=True),
        sa.Column("updated_by_id", postgresql.UUID(as_uuid=True), nullable=True),
        sa.Column(
            "updated_at",
            sa.DateTime(timezone=True),
            server_default=sa.text("now()"),
            nullable=False,
        ),
        sa.PrimaryKeyConstraint("key", name=op.f("pk_system_settings")),
        sa.ForeignKeyConstraint(
            ["updated_by_id"],
            ["users.id"],
            name=op.f("fk_system_settings_updated_by_id_users"),
            ondelete="SET NULL",
        ),
    )
    op.execute(
        "INSERT INTO system_settings (key, value, description) VALUES "
        "('high_value_threshold', '\"10000.0000\"'::jsonb, "
        "'Manager approval threshold for high-value transactions'), "
        "('default_daily_transfer_limit', '\"10000.0000\"'::jsonb, "
        "'Default daily transfer limit for new accounts'), "
        "('interest_rate', '\"0.0250\"'::jsonb, "
        "'Annual interest rate used for reporting'), "
        "('system_frozen', 'false'::jsonb, "
        "'When true, new financial mutations are blocked') "
        "ON CONFLICT (key) DO NOTHING"
    )


def downgrade() -> None:
    op.drop_table("system_settings")
    op.drop_table("refresh_tokens")

    op.drop_constraint(
        op.f("fk_transactions_reversal_of_id_transactions"),
        "transactions",
        type_="foreignkey",
    )
    op.drop_constraint(
        op.f("uq_transactions_reversal_of_id"),
        "transactions",
        type_="unique",
    )
    op.drop_column("transactions", "failure_reason")
    op.drop_column("transactions", "reversal_of_id")
    op.drop_column("transactions", "approved_at")

    op.drop_index("ix_users_kyc_verified_by_id", table_name="users")
    op.drop_index("ix_users_kyc_status", table_name="users")
    op.drop_constraint(
        op.f("fk_users_kyc_verified_by_id_users"),
        "users",
        type_="foreignkey",
    )
    op.drop_column("users", "token_version")
    op.drop_column("users", "kyc_verified_by_id")
    op.drop_column("users", "kyc_verified_at")
    op.drop_column("users", "kyc_status")

    op.execute("DROP TYPE IF EXISTS kyc_status")
