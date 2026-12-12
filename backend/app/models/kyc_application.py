"""The three-step KYC form: personal details, documents, and declaration.

One application exists per customer. It stays editable while ``DRAFT``,
becomes read-only while ``SUBMITTED`` or ``STAFF_APPROVED``, and reopens after
a ``REJECTED`` decision so the customer can correct and resubmit. Staff give
the first approval and a manager gives the last one.
"""

from __future__ import annotations

import uuid
from datetime import date, datetime
from decimal import Decimal
from typing import TYPE_CHECKING

from sqlalchemy import (
    Boolean,
    Date,
    DateTime,
    ForeignKey,
    Index,
    Numeric,
    String,
    Text,
    UniqueConstraint,
    func,
    text,
)
from sqlalchemy.orm import Mapped, mapped_column, relationship

from app.db.base import Base
from app.models.enums import (
    KYC_APPLICATION_STATUS_ENUM,
    KycApplicationStatus,
)

if TYPE_CHECKING:
    from app.models.kyc_document import KycDocument
    from app.models.user import User


class KycApplication(Base):
    __tablename__ = "kyc_applications"
    __table_args__ = (
        UniqueConstraint("consumer_id", name="uq_kyc_applications_consumer_id"),
        Index("ix_kyc_applications_consumer_id", "consumer_id"),
        Index("ix_kyc_applications_status", "status"),
    )

    id: Mapped[uuid.UUID] = mapped_column(
        primary_key=True,
        default=uuid.uuid4,
        server_default=func.gen_random_uuid(),
    )
    consumer_id: Mapped[uuid.UUID] = mapped_column(
        ForeignKey("users.id", ondelete="CASCADE"), nullable=False
    )
    status: Mapped[KycApplicationStatus] = mapped_column(
        KYC_APPLICATION_STATUS_ENUM,
        nullable=False,
        default=KycApplicationStatus.DRAFT,
        server_default=text("'DRAFT'"),
    )

    # ----- Step 1: personal details ---------------------------------------
    # Nullable so a customer can save a partly filled draft; submission
    # requires every field below.
    full_name: Mapped[str | None] = mapped_column(String(255), nullable=True)
    date_of_birth: Mapped[date | None] = mapped_column(Date, nullable=True)
    gender: Mapped[str | None] = mapped_column(String(20), nullable=True)
    father_name: Mapped[str | None] = mapped_column(String(255), nullable=True)
    phone: Mapped[str | None] = mapped_column(String(32), nullable=True)
    address_line1: Mapped[str | None] = mapped_column(String(255), nullable=True)
    address_line2: Mapped[str | None] = mapped_column(String(255), nullable=True)
    city: Mapped[str | None] = mapped_column(String(80), nullable=True)
    state: Mapped[str | None] = mapped_column(String(80), nullable=True)
    postal_code: Mapped[str | None] = mapped_column(String(12), nullable=True)
    country: Mapped[str | None] = mapped_column(String(80), nullable=True)
    occupation: Mapped[str | None] = mapped_column(String(80), nullable=True)
    annual_income: Mapped[Decimal | None] = mapped_column(
        Numeric(precision=18, scale=4), nullable=True
    )
    source_of_funds: Mapped[str | None] = mapped_column(String(40), nullable=True)
    pan_number: Mapped[str | None] = mapped_column(String(10), nullable=True)
    aadhaar_number: Mapped[str | None] = mapped_column(String(12), nullable=True)

    # ----- Step 3: declaration --------------------------------------------
    declaration_accepted: Mapped[bool] = mapped_column(
        Boolean, nullable=False, default=False, server_default=text("false")
    )
    declaration_name: Mapped[str | None] = mapped_column(String(255), nullable=True)
    declaration_accepted_at: Mapped[datetime | None] = mapped_column(
        DateTime(timezone=True), nullable=True
    )

    # ----- Review trail ---------------------------------------------------
    submitted_at: Mapped[datetime | None] = mapped_column(
        DateTime(timezone=True), nullable=True
    )
    # First approval: a member of staff checks the form and its documents.
    staff_reviewed_by_id: Mapped[uuid.UUID | None] = mapped_column(
        ForeignKey("users.id", ondelete="SET NULL"), nullable=True
    )
    staff_reviewed_at: Mapped[datetime | None] = mapped_column(
        DateTime(timezone=True), nullable=True
    )
    staff_note: Mapped[str | None] = mapped_column(Text, nullable=True)
    # Last approval (or the rejection): a manager decides.
    reviewed_by_id: Mapped[uuid.UUID | None] = mapped_column(
        ForeignKey("users.id", ondelete="SET NULL"), nullable=True
    )
    reviewed_at: Mapped[datetime | None] = mapped_column(
        DateTime(timezone=True), nullable=True
    )
    review_note: Mapped[str | None] = mapped_column(Text, nullable=True)

    created_at: Mapped[datetime] = mapped_column(
        DateTime(timezone=True), nullable=False, server_default=func.now()
    )
    updated_at: Mapped[datetime] = mapped_column(
        DateTime(timezone=True),
        nullable=False,
        server_default=func.now(),
        onupdate=func.now(),
    )

    consumer: Mapped[User] = relationship("User", foreign_keys=[consumer_id])
    staff_reviewed_by: Mapped[User | None] = relationship(
        "User", foreign_keys=[staff_reviewed_by_id]
    )
    reviewed_by: Mapped[User | None] = relationship("User", foreign_keys=[reviewed_by_id])
    documents: Mapped[list[KycDocument]] = relationship(
        "KycDocument",
        back_populates="application",
        cascade="all, delete-orphan",
        order_by="KycDocument.created_at",
    )

    def __repr__(self) -> str:  # pragma: no cover - debugging aid
        return (
            f"<KycApplication id={self.id} consumer_id={self.consumer_id} "
            f"status={self.status.value}>"
        )
