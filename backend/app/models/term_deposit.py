"""Fixed and recurring term deposits.

Both products are requested by a consumer and funded from one of their accounts.
The principal is debited only when an officer approves the request, through an
immutable ledger entry, so a pending deposit never changes a balance.
"""

from __future__ import annotations

import uuid
from datetime import date, datetime
from decimal import Decimal
from typing import TYPE_CHECKING

from sqlalchemy import (
    CheckConstraint,
    Date,
    DateTime,
    ForeignKey,
    Index,
    Integer,
    Numeric,
    String,
    func,
    text,
)
from sqlalchemy.orm import Mapped, mapped_column, relationship

from app.db.base import Base
from app.models.enums import TERM_DEPOSIT_STATUS_ENUM, TermDepositStatus

if TYPE_CHECKING:
    from app.models.bank_account import BankAccount
    from app.models.user import User


class FixedDeposit(Base):
    __tablename__ = "fixed_deposits"
    __table_args__ = (
        CheckConstraint("principal_amount > 0", name="principal_positive"),
        CheckConstraint("duration_months > 0", name="duration_positive"),
        CheckConstraint("interest_rate >= 0", name="rate_non_negative"),
        CheckConstraint("maturity_amount >= principal_amount", name="maturity_above_principal"),
        Index("ix_fixed_deposits_consumer_id", "consumer_id"),
        Index("ix_fixed_deposits_status", "status"),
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
    principal_amount: Mapped[Decimal] = mapped_column(Numeric(18, 4), nullable=False)
    interest_rate: Mapped[Decimal] = mapped_column(Numeric(7, 4), nullable=False)
    duration_months: Mapped[int] = mapped_column(Integer, nullable=False)
    maturity_amount: Mapped[Decimal] = mapped_column(Numeric(18, 4), nullable=False)
    maturity_date: Mapped[date] = mapped_column(Date, nullable=False)
    status: Mapped[TermDepositStatus] = mapped_column(
        TERM_DEPOSIT_STATUS_ENUM,
        nullable=False,
        default=TermDepositStatus.PENDING,
        server_default=text("'PENDING'"),
    )
    request_id: Mapped[uuid.UUID | None] = mapped_column(
        ForeignKey("service_requests.id", ondelete="SET NULL"), nullable=True
    )
    funding_transaction_id: Mapped[uuid.UUID | None] = mapped_column(
        ForeignKey("transactions.id", ondelete="SET NULL"), nullable=True
    )
    created_at: Mapped[datetime] = mapped_column(
        DateTime(timezone=True), nullable=False, server_default=func.now()
    )

    consumer: Mapped[User] = relationship("User")
    account: Mapped[BankAccount] = relationship("BankAccount")

    def __repr__(self) -> str:  # pragma: no cover - debugging aid
        return f"<FixedDeposit ref={self.reference_id!r} status={self.status.value}>"


class RecurringDeposit(Base):
    __tablename__ = "recurring_deposits"
    __table_args__ = (
        CheckConstraint("monthly_amount > 0", name="monthly_positive"),
        CheckConstraint("duration_months > 0", name="duration_positive"),
        CheckConstraint("interest_rate >= 0", name="rate_non_negative"),
        CheckConstraint("installments_paid >= 0", name="installments_non_negative"),
        Index("ix_recurring_deposits_consumer_id", "consumer_id"),
        Index("ix_recurring_deposits_status", "status"),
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
    monthly_amount: Mapped[Decimal] = mapped_column(Numeric(18, 4), nullable=False)
    interest_rate: Mapped[Decimal] = mapped_column(Numeric(7, 4), nullable=False)
    duration_months: Mapped[int] = mapped_column(Integer, nullable=False)
    maturity_amount: Mapped[Decimal] = mapped_column(Numeric(18, 4), nullable=False)
    installments_paid: Mapped[int] = mapped_column(
        Integer, nullable=False, default=0, server_default=text("0")
    )
    next_installment_date: Mapped[date | None] = mapped_column(Date, nullable=True)
    status: Mapped[TermDepositStatus] = mapped_column(
        TERM_DEPOSIT_STATUS_ENUM,
        nullable=False,
        default=TermDepositStatus.PENDING,
        server_default=text("'PENDING'"),
    )
    request_id: Mapped[uuid.UUID | None] = mapped_column(
        ForeignKey("service_requests.id", ondelete="SET NULL"), nullable=True
    )
    created_at: Mapped[datetime] = mapped_column(
        DateTime(timezone=True), nullable=False, server_default=func.now()
    )

    consumer: Mapped[User] = relationship("User")
    account: Mapped[BankAccount] = relationship("BankAccount")

    def __repr__(self) -> str:  # pragma: no cover - debugging aid
        return f"<RecurringDeposit ref={self.reference_id!r} status={self.status.value}>"
