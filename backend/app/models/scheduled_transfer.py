"""Future-dated consumer transfers executed from a scheduler or a manual run."""

from __future__ import annotations

import uuid
from datetime import datetime
from decimal import Decimal
from typing import TYPE_CHECKING

from sqlalchemy import (
    CheckConstraint,
    DateTime,
    ForeignKey,
    Index,
    Numeric,
    String,
    func,
    text,
)
from sqlalchemy.orm import Mapped, mapped_column, relationship

from app.db.base import Base
from app.models.enums import (
    SCHEDULE_FREQUENCY_ENUM,
    SCHEDULED_TRANSFER_STATUS_ENUM,
    ScheduledTransferStatus,
    ScheduleFrequency,
)

if TYPE_CHECKING:
    from app.models.bank_account import BankAccount
    from app.models.user import User


class ScheduledTransfer(Base):
    __tablename__ = "scheduled_transfers"
    __table_args__ = (
        CheckConstraint("amount > 0", name="amount_positive"),
        CheckConstraint(
            "sender_account_id <> receiver_account_id", name="accounts_differ"
        ),
        Index("ix_scheduled_transfers_consumer_id", "consumer_id"),
        Index("ix_scheduled_transfers_status_scheduled_at", "status", "scheduled_at"),
    )

    id: Mapped[uuid.UUID] = mapped_column(
        primary_key=True,
        default=uuid.uuid4,
        server_default=func.gen_random_uuid(),
    )
    reference_id: Mapped[str] = mapped_column(String(32), nullable=False, unique=True)
    consumer_id: Mapped[uuid.UUID] = mapped_column(
        ForeignKey("users.id", ondelete="CASCADE"), nullable=False
    )
    sender_account_id: Mapped[uuid.UUID] = mapped_column(
        ForeignKey("bank_accounts.id", ondelete="RESTRICT"), nullable=False
    )
    receiver_account_id: Mapped[uuid.UUID] = mapped_column(
        ForeignKey("bank_accounts.id", ondelete="RESTRICT"), nullable=False
    )
    amount: Mapped[Decimal] = mapped_column(Numeric(18, 4), nullable=False)
    description: Mapped[str | None] = mapped_column(String(255), nullable=True)
    scheduled_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), nullable=False)
    frequency: Mapped[ScheduleFrequency] = mapped_column(
        SCHEDULE_FREQUENCY_ENUM,
        nullable=False,
        default=ScheduleFrequency.ONCE,
        server_default=text("'ONCE'"),
    )
    status: Mapped[ScheduledTransferStatus] = mapped_column(
        SCHEDULED_TRANSFER_STATUS_ENUM,
        nullable=False,
        default=ScheduledTransferStatus.SCHEDULED,
        server_default=text("'SCHEDULED'"),
    )
    last_run_at: Mapped[datetime | None] = mapped_column(
        DateTime(timezone=True), nullable=True
    )
    last_transaction_id: Mapped[uuid.UUID | None] = mapped_column(
        ForeignKey("transactions.id", ondelete="SET NULL"), nullable=True
    )
    created_at: Mapped[datetime] = mapped_column(
        DateTime(timezone=True), nullable=False, server_default=func.now()
    )

    consumer: Mapped[User] = relationship("User")
    sender_account: Mapped[BankAccount] = relationship(
        "BankAccount", foreign_keys=[sender_account_id]
    )
    receiver_account: Mapped[BankAccount] = relationship(
        "BankAccount", foreign_keys=[receiver_account_id]
    )

    def __repr__(self) -> str:  # pragma: no cover - debugging aid
        return f"<ScheduledTransfer ref={self.reference_id!r} status={self.status.value}>"
