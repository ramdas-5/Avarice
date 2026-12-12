"""Consumer service requests and their append-only action history.

Every consumer request that needs an officer decision is stored here: account
freeze/unfreeze/closure, card issuance and card block/unblock, KYC submission,
bill payments, fixed and recurring deposits, and free-form banking service
requests. Cash movements (deposit, withdrawal, transfer) keep their dedicated
ledger-driven approval flow.

A request never mutates money or account state while it is pending; the service
layer applies the effect only when an authorised officer approves it.
"""

from __future__ import annotations

import uuid
from datetime import datetime
from decimal import Decimal
from typing import TYPE_CHECKING, Any

from sqlalchemy import (
    Boolean,
    CheckConstraint,
    DateTime,
    ForeignKey,
    Index,
    Numeric,
    String,
    Text,
    func,
    text,
)
from sqlalchemy.dialects.postgresql import JSONB
from sqlalchemy.orm import Mapped, mapped_column, relationship

from app.db.base import Base
from app.models.enums import (
    SERVICE_REQUEST_STATUS_ENUM,
    SERVICE_REQUEST_TYPE_ENUM,
    ServiceRequestStatus,
    ServiceRequestType,
)

if TYPE_CHECKING:
    from app.models.bank_account import BankAccount
    from app.models.user import User


class ServiceRequest(Base):
    __tablename__ = "service_requests"
    __table_args__ = (
        CheckConstraint(
            "amount IS NULL OR amount > 0", name="amount_positive_when_set"
        ),
        Index("ix_service_requests_consumer_id", "consumer_id"),
        Index("ix_service_requests_status", "status"),
        Index("ix_service_requests_status_created_at", "status", "created_at"),
        Index("ix_service_requests_type_status", "request_type", "status"),
        Index("ix_service_requests_consumer_created_at", "consumer_id", "created_at"),
        Index("ix_service_requests_reviewed_by_id", "reviewed_by_id"),
    )

    id: Mapped[uuid.UUID] = mapped_column(
        primary_key=True,
        default=uuid.uuid4,
        server_default=func.gen_random_uuid(),
    )
    # Durable identifier shown to the consumer and printed on decisions.
    reference_id: Mapped[str] = mapped_column(String(32), nullable=False, unique=True)

    consumer_id: Mapped[uuid.UUID] = mapped_column(
        ForeignKey("users.id", ondelete="CASCADE"), nullable=False
    )
    account_id: Mapped[uuid.UUID | None] = mapped_column(
        ForeignKey("bank_accounts.id", ondelete="SET NULL"), nullable=True
    )
    request_type: Mapped[ServiceRequestType] = mapped_column(
        SERVICE_REQUEST_TYPE_ENUM, nullable=False
    )
    amount: Mapped[Decimal | None] = mapped_column(Numeric(18, 4), nullable=True)
    description: Mapped[str] = mapped_column(Text, nullable=False)
    # Type-specific details (card type, bill type, deposit term, card id, ...).
    payload: Mapped[dict[str, Any]] = mapped_column(
        JSONB, nullable=False, default=dict, server_default=text("'{}'::jsonb")
    )

    status: Mapped[ServiceRequestStatus] = mapped_column(
        SERVICE_REQUEST_STATUS_ENUM,
        nullable=False,
        default=ServiceRequestStatus.PENDING,
        server_default=text("'PENDING'"),
    )
    # Raised when the request is beyond the current reviewer's approval limit.
    escalated: Mapped[bool] = mapped_column(
        Boolean, nullable=False, default=False, server_default=text("false")
    )
    assigned_to_id: Mapped[uuid.UUID | None] = mapped_column(
        ForeignKey("users.id", ondelete="SET NULL"), nullable=True
    )
    reviewed_by_id: Mapped[uuid.UUID | None] = mapped_column(
        ForeignKey("users.id", ondelete="SET NULL"), nullable=True
    )
    reviewed_at: Mapped[datetime | None] = mapped_column(
        DateTime(timezone=True), nullable=True
    )
    officer_note: Mapped[str | None] = mapped_column(Text, nullable=True)
    rejection_reason: Mapped[str | None] = mapped_column(Text, nullable=True)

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
    account: Mapped[BankAccount | None] = relationship("BankAccount")
    reviewed_by: Mapped[User | None] = relationship("User", foreign_keys=[reviewed_by_id])
    assigned_to: Mapped[User | None] = relationship("User", foreign_keys=[assigned_to_id])
    history: Mapped[list[ServiceRequestHistory]] = relationship(
        "ServiceRequestHistory",
        back_populates="request",
        cascade="all, delete-orphan",
        order_by="ServiceRequestHistory.created_at",
    )

    def __repr__(self) -> str:  # pragma: no cover - debugging aid
        return (
            f"<ServiceRequest ref={self.reference_id!r} "
            f"type={self.request_type.value} status={self.status.value}>"
        )


class ServiceRequestHistory(Base):
    __tablename__ = "service_request_history"
    __table_args__ = (
        Index("ix_service_request_history_request_id", "request_id", "created_at"),
        Index("ix_service_request_history_performed_by_id", "performed_by_id"),
    )

    id: Mapped[uuid.UUID] = mapped_column(
        primary_key=True,
        default=uuid.uuid4,
        server_default=func.gen_random_uuid(),
    )
    request_id: Mapped[uuid.UUID] = mapped_column(
        ForeignKey("service_requests.id", ondelete="CASCADE"), nullable=False
    )
    action: Mapped[str] = mapped_column(String(60), nullable=False)
    performed_by_id: Mapped[uuid.UUID | None] = mapped_column(
        ForeignKey("users.id", ondelete="SET NULL"), nullable=True
    )
    remarks: Mapped[str | None] = mapped_column(Text, nullable=True)
    created_at: Mapped[datetime] = mapped_column(
        DateTime(timezone=True), nullable=False, server_default=func.now()
    )

    request: Mapped[ServiceRequest] = relationship(
        "ServiceRequest", back_populates="history"
    )
    performed_by: Mapped[User | None] = relationship("User")

    def __repr__(self) -> str:  # pragma: no cover - debugging aid
        return f"<ServiceRequestHistory action={self.action!r}>"
