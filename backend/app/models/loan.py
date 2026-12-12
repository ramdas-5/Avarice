"""Consumer loan applications and their sequential review chain.

A consumer submits an application; STAFF reviews it, then MANAGER gives the
final approval. The manager stage disburses funds, posting an immutable DEPOSIT
ledger entry so the balance change is never detached from the ledger. ADMIN sees
every application and may reject one, but never approves.
"""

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
    Integer,
    Numeric,
    String,
    Text,
    func,
    text,
)
from sqlalchemy.orm import Mapped, mapped_column, relationship

from app.db.base import Base
from app.models.enums import LOAN_STATUS_ENUM, LoanStatus

if TYPE_CHECKING:
    from app.models.bank_account import BankAccount
    from app.models.loan_repayment import LoanRepayment
    from app.models.transaction import Transaction
    from app.models.user import User


class Loan(Base):
    __tablename__ = "loans"
    __table_args__ = (
        CheckConstraint("amount > 0", name="amount_positive"),
        CheckConstraint("term_months > 0", name="term_positive"),
        CheckConstraint("annual_interest_rate >= 0", name="interest_non_negative"),
        CheckConstraint("monthly_payment >= 0", name="payment_non_negative"),
        CheckConstraint("outstanding_amount >= 0", name="outstanding_non_negative"),
        Index("ix_loans_user_id", "user_id"),
        Index("ix_loans_status", "status"),
        Index("ix_loans_status_created_at", "status", "created_at"),
        Index("ix_loans_user_id_created_at", "user_id", "created_at"),
        Index("ix_loans_created_at", "created_at"),
        # At most one application per consumer can be under review at a time,
        # even under concurrent submissions.
        Index(
            "uq_loans_pending_user",
            "user_id",
            unique=True,
            postgresql_where=text(
                "status IN ('SUBMITTED', 'STAFF_APPROVED', 'MANAGER_APPROVED')"
            ),
        ),
    )

    id: Mapped[uuid.UUID] = mapped_column(
        primary_key=True,
        default=uuid.uuid4,
        server_default=func.gen_random_uuid(),
    )
    # Human/API-facing durable identifier shown to the applicant.
    reference_id: Mapped[str] = mapped_column(String(32), nullable=False, unique=True)

    user_id: Mapped[uuid.UUID] = mapped_column(
        ForeignKey("users.id", ondelete="RESTRICT"),
        nullable=False,
    )
    # Account that receives the principal at the manager's final approval.
    account_id: Mapped[uuid.UUID] = mapped_column(
        ForeignKey("bank_accounts.id", ondelete="RESTRICT"),
        nullable=False,
    )

    amount: Mapped[Decimal] = mapped_column(Numeric(18, 4), nullable=False)
    term_months: Mapped[int] = mapped_column(Integer, nullable=False)
    # Snapshot of the bank's annual rate at application time, so later setting
    # changes never rewrite the terms a customer accepted.
    annual_interest_rate: Mapped[Decimal] = mapped_column(
        Numeric(7, 4), nullable=False, default=Decimal("0.0000"), server_default=text("0.0000")
    )
    monthly_payment: Mapped[Decimal] = mapped_column(
        Numeric(18, 4), nullable=False, default=Decimal("0.0000"), server_default=text("0.0000")
    )
    purpose: Mapped[str] = mapped_column(String(255), nullable=False)

    status: Mapped[LoanStatus] = mapped_column(
        LOAN_STATUS_ENUM,
        nullable=False,
        default=LoanStatus.SUBMITTED,
        server_default=text("'SUBMITTED'"),
    )

    # Decision trail. Each stage stores its own decider and note so the audit UI
    # can show exactly who advanced the application. The admin_* columns are kept
    # for older rows and are no longer written.
    staff_approved_by_id: Mapped[uuid.UUID | None] = mapped_column(
        ForeignKey("users.id", ondelete="SET NULL"), nullable=True
    )
    staff_decided_at: Mapped[datetime | None] = mapped_column(
        DateTime(timezone=True), nullable=True
    )
    staff_note: Mapped[str | None] = mapped_column(Text, nullable=True)

    manager_approved_by_id: Mapped[uuid.UUID | None] = mapped_column(
        ForeignKey("users.id", ondelete="SET NULL"), nullable=True
    )
    manager_decided_at: Mapped[datetime | None] = mapped_column(
        DateTime(timezone=True), nullable=True
    )
    manager_note: Mapped[str | None] = mapped_column(Text, nullable=True)

    admin_approved_by_id: Mapped[uuid.UUID | None] = mapped_column(
        ForeignKey("users.id", ondelete="SET NULL"), nullable=True
    )
    admin_decided_at: Mapped[datetime | None] = mapped_column(
        DateTime(timezone=True), nullable=True
    )
    admin_note: Mapped[str | None] = mapped_column(Text, nullable=True)

    rejected_by_id: Mapped[uuid.UUID | None] = mapped_column(
        ForeignKey("users.id", ondelete="SET NULL"), nullable=True
    )
    rejected_at: Mapped[datetime | None] = mapped_column(
        DateTime(timezone=True), nullable=True
    )
    rejection_reason: Mapped[str | None] = mapped_column(Text, nullable=True)

    # Remaining principal. Set when the loan is disbursed and reduced by each
    # settled EMI; it never moves without a matching repayment row.
    outstanding_amount: Mapped[Decimal] = mapped_column(
        Numeric(18, 4), nullable=False, default=Decimal("0.0000"), server_default=text("0.0000")
    )

    disbursed_at: Mapped[datetime | None] = mapped_column(
        DateTime(timezone=True), nullable=True
    )
    # Completed DEPOSIT entry created when the loan is paid out.
    disbursement_transaction_id: Mapped[uuid.UUID | None] = mapped_column(
        ForeignKey("transactions.id", ondelete="SET NULL"), nullable=True
    )

    created_at: Mapped[datetime] = mapped_column(
        DateTime(timezone=True), nullable=False, server_default=func.now()
    )
    updated_at: Mapped[datetime] = mapped_column(
        DateTime(timezone=True),
        nullable=False,
        server_default=func.now(),
        onupdate=func.now(),
    )

    # ----- Relationships ---------------------------------------------------
    user: Mapped[User] = relationship("User", foreign_keys=[user_id])
    account: Mapped[BankAccount] = relationship("BankAccount", foreign_keys=[account_id])
    staff_approved_by: Mapped[User | None] = relationship(
        "User", foreign_keys=[staff_approved_by_id]
    )
    manager_approved_by: Mapped[User | None] = relationship(
        "User", foreign_keys=[manager_approved_by_id]
    )
    admin_approved_by: Mapped[User | None] = relationship(
        "User", foreign_keys=[admin_approved_by_id]
    )
    rejected_by: Mapped[User | None] = relationship("User", foreign_keys=[rejected_by_id])
    disbursement_transaction: Mapped[Transaction | None] = relationship(
        "Transaction", foreign_keys=[disbursement_transaction_id]
    )
    repayments: Mapped[list[LoanRepayment]] = relationship(
        "LoanRepayment",
        back_populates="loan",
        cascade="all, delete-orphan",
        order_by="LoanRepayment.installment_number",
    )

    def __repr__(self) -> str:  # pragma: no cover - debugging aid
        return (
            f"<Loan id={self.id} ref={self.reference_id!r} "
            f"amount={self.amount} status={self.status.value}>"
        )
