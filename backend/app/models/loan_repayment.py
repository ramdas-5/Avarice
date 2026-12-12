"""EMI installments generated when a loan is disbursed and settled later."""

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
    func,
    text,
)
from sqlalchemy.orm import Mapped, mapped_column, relationship

from app.db.base import Base
from app.models.enums import (
    LOAN_INSTALLMENT_STATUS_ENUM,
    LoanInstallmentStatus,
)

if TYPE_CHECKING:
    from app.models.loan import Loan
    from app.models.transaction import Transaction


class LoanRepayment(Base):
    __tablename__ = "loan_repayments"
    __table_args__ = (
        CheckConstraint("amount > 0", name="amount_positive"),
        CheckConstraint("installment_number > 0", name="installment_positive"),
        CheckConstraint("principal_portion >= 0", name="principal_non_negative"),
        CheckConstraint("interest_portion >= 0", name="interest_non_negative"),
        Index("ix_loan_repayments_loan_id", "loan_id"),
        Index("ix_loan_repayments_loan_status", "loan_id", "status"),
    )

    id: Mapped[uuid.UUID] = mapped_column(
        primary_key=True,
        default=uuid.uuid4,
        server_default=func.gen_random_uuid(),
    )
    loan_id: Mapped[uuid.UUID] = mapped_column(
        ForeignKey("loans.id", ondelete="CASCADE"), nullable=False
    )
    installment_number: Mapped[int] = mapped_column(Integer, nullable=False)
    amount: Mapped[Decimal] = mapped_column(Numeric(18, 4), nullable=False)
    principal_portion: Mapped[Decimal] = mapped_column(
        Numeric(18, 4), nullable=False, default=Decimal("0.0000"), server_default=text("0.0000")
    )
    interest_portion: Mapped[Decimal] = mapped_column(
        Numeric(18, 4), nullable=False, default=Decimal("0.0000"), server_default=text("0.0000")
    )
    due_date: Mapped[date] = mapped_column(Date, nullable=False)
    payment_date: Mapped[datetime | None] = mapped_column(
        DateTime(timezone=True), nullable=True
    )
    status: Mapped[LoanInstallmentStatus] = mapped_column(
        LOAN_INSTALLMENT_STATUS_ENUM,
        nullable=False,
        default=LoanInstallmentStatus.PENDING,
        server_default=text("'PENDING'"),
    )
    transaction_id: Mapped[uuid.UUID | None] = mapped_column(
        ForeignKey("transactions.id", ondelete="SET NULL"), nullable=True
    )
    created_at: Mapped[datetime] = mapped_column(
        DateTime(timezone=True), nullable=False, server_default=func.now()
    )

    loan: Mapped[Loan] = relationship("Loan", back_populates="repayments")
    transaction: Mapped[Transaction | None] = relationship("Transaction")

    def __repr__(self) -> str:  # pragma: no cover - debugging aid
        return (
            f"<LoanRepayment loan={self.loan_id} #{self.installment_number} "
            f"{self.status.value}>"
        )
