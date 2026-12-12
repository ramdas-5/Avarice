"""KYC documents submitted by a consumer and verified by an officer."""

from __future__ import annotations

import uuid
from datetime import datetime
from typing import TYPE_CHECKING

from sqlalchemy import (
    DateTime,
    ForeignKey,
    Index,
    Integer,
    LargeBinary,
    String,
    Text,
    func,
    text,
)
from sqlalchemy.orm import Mapped, mapped_column, relationship

from app.db.base import Base
from app.models.enums import (
    KYC_DOCUMENT_STATUS_ENUM,
    KYC_DOCUMENT_TYPE_ENUM,
    KycDocumentStatus,
    KycDocumentType,
)

if TYPE_CHECKING:
    from app.models.kyc_application import KycApplication
    from app.models.user import User


class KycDocument(Base):
    __tablename__ = "kyc_documents"
    __table_args__ = (
        Index("ix_kyc_documents_consumer_id", "consumer_id"),
        Index("ix_kyc_documents_status", "verification_status"),
    )

    id: Mapped[uuid.UUID] = mapped_column(
        primary_key=True,
        default=uuid.uuid4,
        server_default=func.gen_random_uuid(),
    )
    consumer_id: Mapped[uuid.UUID] = mapped_column(
        ForeignKey("users.id", ondelete="CASCADE"), nullable=False
    )
    # Set when the file belongs to a three-step KYC application. NULL keeps
    # counter submissions from the earlier single-document flow valid.
    application_id: Mapped[uuid.UUID | None] = mapped_column(
        ForeignKey("kyc_applications.id", ondelete="CASCADE"), nullable=True
    )
    document_type: Mapped[KycDocumentType] = mapped_column(
        KYC_DOCUMENT_TYPE_ENUM, nullable=False
    )
    # Number printed on the document (Aadhaar number, PAN, certificate serial).
    document_number: Mapped[str | None] = mapped_column(String(60), nullable=True)
    # Reference to the uploaded file in the bank's document store, or the
    # document serial number for a counter submission.
    document_reference: Mapped[str] = mapped_column(String(120), nullable=False)

    # Uploaded file kept in the database so it survives redeploys on hosts
    # without a persistent disk. Files are capped at a few megabytes.
    file_name: Mapped[str | None] = mapped_column(String(255), nullable=True)
    content_type: Mapped[str | None] = mapped_column(String(120), nullable=True)
    file_size: Mapped[int | None] = mapped_column(Integer, nullable=True)
    file_data: Mapped[bytes | None] = mapped_column(LargeBinary, nullable=True)

    verification_status: Mapped[KycDocumentStatus] = mapped_column(
        KYC_DOCUMENT_STATUS_ENUM,
        nullable=False,
        default=KycDocumentStatus.PENDING,
        server_default=text("'PENDING'"),
    )
    reviewer_note: Mapped[str | None] = mapped_column(Text, nullable=True)
    verified_by_id: Mapped[uuid.UUID | None] = mapped_column(
        ForeignKey("users.id", ondelete="SET NULL"), nullable=True
    )
    verified_at: Mapped[datetime | None] = mapped_column(
        DateTime(timezone=True), nullable=True
    )
    created_at: Mapped[datetime] = mapped_column(
        DateTime(timezone=True), nullable=False, server_default=func.now()
    )

    consumer: Mapped[User] = relationship("User", foreign_keys=[consumer_id])
    verified_by: Mapped[User | None] = relationship("User", foreign_keys=[verified_by_id])
    application: Mapped[KycApplication | None] = relationship(
        "KycApplication", back_populates="documents", foreign_keys=[application_id]
    )

    def __repr__(self) -> str:  # pragma: no cover - debugging aid
        return (
            f"<KycDocument id={self.id} type={self.document_type.value} "
            f"status={self.verification_status.value}>"
        )
