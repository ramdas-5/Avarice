"""Composite indexes for paginated reads and the approval queue.

Revision ID: 0003_query_indexes
Revises: 0002_auth_banking
Create Date: 2026-12-11

These indexes mirror the filters and sort orders used by the list endpoints:

* transactions by status, newest first (approval queue)
* transactions by initiator, newest first (consumer/staff history)
* transactions by source account + rolling window + type/status (daily limit)
* accounts by owner, newest first
* users by role/creation date and creation date
* audit logs by actor/action, newest first
"""

from __future__ import annotations

from collections.abc import Sequence

from alembic import op

# revision identifiers, used by Alembic.
revision: str = "0003_query_indexes"
down_revision: str | None = "0002_auth_banking"
branch_labels: str | Sequence[str] | None = None
depends_on: str | Sequence[str] | None = None

_INDEXES: tuple[tuple[str, str, list[str]], ...] = (
    (
        "ix_transactions_status_created_at",
        "transactions",
        ["status", "created_at"],
    ),
    (
        "ix_transactions_initiated_by_created_at",
        "transactions",
        ["initiated_by_id", "created_at"],
    ),
    (
        "ix_transactions_from_account_created_at_type_status",
        "transactions",
        ["from_account_id", "created_at", "type", "status"],
    ),
    (
        "ix_bank_accounts_user_id_created_at",
        "bank_accounts",
        ["user_id", "created_at"],
    ),
    (
        "ix_users_role_created_at",
        "users",
        ["role", "created_at"],
    ),
    (
        "ix_users_created_at",
        "users",
        ["created_at"],
    ),
    (
        "ix_audit_logs_actor_id_created_at",
        "audit_logs",
        ["actor_id", "created_at"],
    ),
    (
        "ix_audit_logs_action_created_at",
        "audit_logs",
        ["action", "created_at"],
    ),
)


def upgrade() -> None:
    for name, table, columns in _INDEXES:
        op.create_index(name, table, columns, unique=False)


def downgrade() -> None:
    for name, table, _ in reversed(_INDEXES):
        op.drop_index(name, table_name=table)
