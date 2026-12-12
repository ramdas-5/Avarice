"""Three-step KYC application, document uploads, and new document types.

Revision ID: 0006_kyc_application
Revises: 0005_service_products
Create Date: 2026-12-12

A `kyc_applications` row holds the personal details and the declaration of
one customer. `kyc_documents` gains the link to that application plus the
uploaded file bytes, so officers can open what the customer sent without a
separate object store. `kyc_document_type` gains the Indian KYC documents
(Aadhaar, PAN, residential certificate).
"""

from __future__ import annotations

from collections.abc import Sequence

import sqlalchemy as sa
from sqlalchemy.dialects import postgresql

from alembic import op

revision: str = "0006_kyc_application"
down_revision: str | None = "0005_service_products"
branch_labels: str | Sequence[str] | None = None
depends_on: str | Sequence[str] | None = None

UUID = postgresql.UUID(as_uuid=True)
MONEY = sa.Numeric(precision=18, scale=4)
NOW = sa.text("now()")

NEW_DOCUMENT_TYPES = ("AADHAAR_CARD", "PAN_CARD", "RESIDENTIAL_CERTIFICATE")


def _application_status() -> postgresql.ENUM:
    return postgresql.ENUM(
        "DRAFT", "SUBMITTED", "VERIFIED", "REJECTED",
        name="kyc_application_status",
        create_type=False,
    )


def upgrade() -> None:
    op.execute(
        "DO $$ BEGIN CREATE TYPE kyc_application_status AS ENUM "
        "('DRAFT', 'SUBMITTED', 'VERIFIED', 'REJECTED'); "
        "EXCEPTION WHEN duplicate_object THEN NULL; END $$;"
    )

    for value in NEW_DOCUMENT_TYPES:
        op.execute(f"ALTER TYPE kyc_document_type ADD VALUE IF NOT EXISTS '{value}'")

    op.create_table(
        "kyc_applications",
        sa.Column("id", UUID, server_default=sa.text("gen_random_uuid()"), nullable=False),
        sa.Column("consumer_id", UUID, nullable=False),
        sa.Column(
            "status",
            _application_status(),
            server_default=sa.text("'DRAFT'"),
            nullable=False,
        ),
        sa.Column("full_name", sa.String(255), nullable=True),
        sa.Column("date_of_birth", sa.Date(), nullable=True),
        sa.Column("gender", sa.String(20), nullable=True),
        sa.Column("father_name", sa.String(255), nullable=True),
        sa.Column("phone", sa.String(32), nullable=True),
        sa.Column("address_line1", sa.String(255), nullable=True),
        sa.Column("address_line2", sa.String(255), nullable=True),
        sa.Column("city", sa.String(80), nullable=True),
        sa.Column("state", sa.String(80), nullable=True),
        sa.Column("postal_code", sa.String(12), nullable=True),
        sa.Column("country", sa.String(80), nullable=True),
        sa.Column("occupation", sa.String(80), nullable=True),
        sa.Column("annual_income", MONEY, nullable=True),
        sa.Column("source_of_funds", sa.String(40), nullable=True),
        sa.Column("pan_number", sa.String(10), nullable=True),
        sa.Column("aadhaar_number", sa.String(12), nullable=True),
        sa.Column(
            "declaration_accepted",
            sa.Boolean(),
            server_default=sa.text("false"),
            nullable=False,
        ),
        sa.Column("declaration_name", sa.String(255), nullable=True),
        sa.Column("declaration_accepted_at", sa.DateTime(timezone=True), nullable=True),
        sa.Column("submitted_at", sa.DateTime(timezone=True), nullable=True),
        sa.Column("reviewed_by_id", UUID, nullable=True),
        sa.Column("reviewed_at", sa.DateTime(timezone=True), nullable=True),
        sa.Column("review_note", sa.Text(), nullable=True),
        sa.Column("created_at", sa.DateTime(timezone=True), server_default=NOW, nullable=False),
        sa.Column("updated_at", sa.DateTime(timezone=True), server_default=NOW, nullable=False),
        sa.PrimaryKeyConstraint("id", name="pk_kyc_applications"),
        sa.UniqueConstraint("consumer_id", name="uq_kyc_applications_consumer_id"),
        sa.CheckConstraint(
            "annual_income IS NULL OR annual_income >= 0",
            name="ck_kyc_applications_income_non_negative",
        ),
        sa.ForeignKeyConstraint(
            ["consumer_id"], ["users.id"],
            name="fk_kyc_applications_consumer_id_users", ondelete="CASCADE",
        ),
        sa.ForeignKeyConstraint(
            ["reviewed_by_id"], ["users.id"],
            name="fk_kyc_applications_reviewed_by_id_users", ondelete="SET NULL",
        ),
    )
    op.create_index("ix_kyc_applications_consumer_id", "kyc_applications", ["consumer_id"])
    op.create_index("ix_kyc_applications_status", "kyc_applications", ["status"])

    op.add_column("kyc_documents", sa.Column("application_id", UUID, nullable=True))
    op.add_column("kyc_documents", sa.Column("document_number", sa.String(60), nullable=True))
    op.add_column("kyc_documents", sa.Column("file_name", sa.String(255), nullable=True))
    op.add_column("kyc_documents", sa.Column("content_type", sa.String(120), nullable=True))
    op.add_column("kyc_documents", sa.Column("file_size", sa.Integer(), nullable=True))
    op.add_column("kyc_documents", sa.Column("file_data", sa.LargeBinary(), nullable=True))
    op.create_foreign_key(
        "fk_kyc_documents_application_id_kyc_applications",
        "kyc_documents",
        "kyc_applications",
        ["application_id"],
        ["id"],
        ondelete="CASCADE",
    )
    op.create_index("ix_kyc_documents_application_id", "kyc_documents", ["application_id"])


def downgrade() -> None:
    op.drop_index("ix_kyc_documents_application_id", table_name="kyc_documents")
    op.drop_constraint(
        "fk_kyc_documents_application_id_kyc_applications",
        "kyc_documents",
        type_="foreignkey",
    )
    for column in (
        "file_data",
        "file_size",
        "content_type",
        "file_name",
        "document_number",
        "application_id",
    ):
        op.drop_column("kyc_documents", column)

    op.drop_index("ix_kyc_applications_status", table_name="kyc_applications")
    op.drop_index("ix_kyc_applications_consumer_id", table_name="kyc_applications")
    op.drop_table("kyc_applications")

    op.execute("DROP TYPE IF EXISTS kyc_application_status")
