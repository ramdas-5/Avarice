"""Bill payments initiated by a consumer and settled by an officer."""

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
from app.models.enums import BILL_STATUS_ENUM, BILL_TYPE_ENUM, BillStatus, BillType

if TYPE_CHECKING:
    from app.models.bank_account import BankAccount
    from app.models.transaction import Transaction
    from app.models.user import User


class BillPayment(Base):
    __tablename__ = "bill_payments"
    __table_args__ = (
        CheckConstraint("amount > 0", name="amount_positive"),
        Index("ix_bill_payments_consumer_id", "consumer_id"),
        Index("ix_bill_payments_status", "status"),
        Index("ix_bill_payments_account_id", "account_id"),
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
    account_id: Mapped[uuid.UUID] = mapped_column(
        ForeignKey("bank_accounts.id", ondelete="RESTRICT"), nullable=False
    )
    biller_name: Mapped[str] = mapped_column(String(120), nullable=False)
    bill_type: Mapped[BillType] = mapped_column(BILL_TYPE_ENUM, nullable=False)
    amount: Mapped[Decimal] = mapped_column(Numeric(18, 4), nullable=False)
    status: Mapped[BillStatus] = mapped_column(
        BILL_STATUS_ENUM,
        nullable=False,
        default=BillStatus.PENDING,
        server_default=text("'PENDING'"),
    )
    request_id: Mapped[uuid.UUID | None] = mapped_column(
        ForeignKey("service_requests.id", ondelete="SET NULL"), nullable=True
    )
    transaction_id: Mapped[uuid.UUID | None] = mapped_column(
        ForeignKey("transactions.id", ondelete="SET NULL"), nullable=True
    )
    created_at: Mapped[datetime] = mapped_column(
        DateTime(timezone=True), nullable=False, server_default=func.now()
    )

    consumer: Mapped[User] = relationship("User")
    account: Mapped[BankAccount] = relationship("BankAccount")
    transaction: Mapped[Transaction | None] = relationship("Transaction")

    def __repr__(self) -> str:  # pragma: no cover - debugging aid
        return f"<BillPayment ref={self.reference_id!r} status={self.status.value}>"
