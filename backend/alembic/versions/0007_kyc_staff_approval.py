"""Two-step KYC approval: staff first, then the manager.

Revision ID: 0007_kyc_staff_approval
Revises: 0006_kyc_application
Create Date: 2026-12-12

The KYC form now needs two approvals. A member of staff checks the details and
the documents and moves the form to `STAFF_APPROVED`; a manager then gives the
last approval (`VERIFIED`). The staff decision is stored in
`staff_reviewed_by_id`, `staff_reviewed_at` and `staff_note`.
"""

from __future__ import annotations

from collections.abc import Sequence

import sqlalchemy as sa
from sqlalchemy.dialects import postgresql

from alembic import op

revision: str = "0007_kyc_staff_approval"
down_revision: str | None = "0006_kyc_application"
branch_labels: str | Sequence[str] | None = None
depends_on: str | Sequence[str] | None = None

UUID = postgresql.UUID(as_uuid=True)


def upgrade() -> None:
    op.execute("ALTER TYPE kyc_application_status ADD VALUE IF NOT EXISTS 'STAFF_APPROVED'")

    op.add_column("kyc_applications", sa.Column("staff_reviewed_by_id", UUID, nullable=True))
    op.add_column(
        "kyc_applications",
        sa.Column("staff_reviewed_at", sa.DateTime(timezone=True), nullable=True),
    )
    op.add_column("kyc_applications", sa.Column("staff_note", sa.Text(), nullable=True))
    op.create_foreign_key(
        "fk_kyc_applications_staff_reviewed_by_id_users",
        "kyc_applications",
        "users",
        ["staff_reviewed_by_id"],
        ["id"],
        ondelete="SET NULL",
    )


def downgrade() -> None:
    op.drop_constraint(
        "fk_kyc_applications_staff_reviewed_by_id_users",
        "kyc_applications",
        type_="foreignkey",
    )
    op.drop_column("kyc_applications", "staff_note")
    op.drop_column("kyc_applications", "staff_reviewed_at")
    op.drop_column("kyc_applications", "staff_reviewed_by_id")
    # Postgres cannot drop one value from an enum type, so 'STAFF_APPROVED'
    # stays in `kyc_application_status` after a downgrade.
