"""Immutable transaction ledger entries.

A balance mutation is only valid when it is accompanied by one of these rows.
Rows are append-only; corrections use a new REVERSED/reversal transaction rather
than updating the original amount.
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
    Numeric,
    String,
    Text,
    func,
    text,
)
from sqlalchemy.orm import Mapped, mapped_column, relationship

from app.db.base import Base
from app.models.enums import (
    TRANSACTION_STATUS_ENUM,
    TRANSACTION_TYPE_ENUM,
    TransactionStatus,
    TransactionType,
)

if TYPE_CHECKING:
    from app.models.bank_account import BankAccount
    from app.models.user import User


class Transaction(Base):
    __tablename__ = "transactions"
    __table_args__ = (
        CheckConstraint("amount > 0", name="amount_positive"),
        # Enforces valid party shapes:
        #   DEPOSIT    -> destination only
        #   WITHDRAWAL -> source only
        #   TRANSFER   -> both, and never the same account
        CheckConstraint(
            "("
            "  (type = 'DEPOSIT' AND from_account_id IS NULL "
            "   AND to_account_id IS NOT NULL) "
            "  OR (type = 'WITHDRAWAL' AND from_account_id IS NOT NULL "
            "      AND to_account_id IS NULL) "
            "  OR (type = 'TRANSFER' AND from_account_id IS NOT NULL "
            "      AND to_account_id IS NOT NULL "
            "      AND from_account_id <> to_account_id)"
            ")",
            name="party_shape",
        ),
        Index("ix_transactions_from_account_id", "from_account_id"),
        Index("ix_transactions_to_account_id", "to_account_id"),
        Index("ix_transactions_initiated_by_id", "initiated_by_id"),
        Index("ix_transactions_approved_by_id", "approved_by_id"),
        Index("ix_transactions_status", "status"),
        Index("ix_transactions_created_at", "created_at"),
        Index("ix_transactions_from_account_created_at", "from_account_id", "created_at"),
        Index("ix_transactions_to_account_created_at", "to_account_id", "created_at"),
        # Approval queue: filter by status, newest first.
        Index("ix_transactions_status_created_at", "status", "created_at"),
        # Consumer/staff history: filter by initiator, newest first.
        Index(
            "ix_transactions_initiated_by_created_at",
            "initiated_by_id",
            "created_at",
        ),
        # Daily-limit aggregate: account + rolling window + type/status.
        Index(
            "ix_transactions_from_account_created_at_type_status",
            "from_account_id",
            "created_at",
            "type",
            "status",
        ),
    )
    id: Mapped[uuid.UUID] = mapped_column(
        primary_key=True,
        default=uuid.uuid4,
        server_default=func.gen_random_uuid(),
    )
    # Human/API-facing durable identifier included on receipts/statements.
    reference_id: Mapped[str] = mapped_column(String(32), nullable=False, unique=True)
    # Client-supplied deduplication key. Unique at the database level so retries
    # can never produce a double debit/credit.
    idempotency_key: Mapped[str] = mapped_column(String(64), nullable=False, unique=True)

    from_account_id: Mapped[uuid.UUID | None] = mapped_column(
        ForeignKey("bank_accounts.id", ondelete="RESTRICT"),
        nullable=True,
    )
    to_account_id: Mapped[uuid.UUID | None] = mapped_column(
        ForeignKey("bank_accounts.id", ondelete="RESTRICT"),
        nullable=True,
    )
    amount: Mapped[Decimal] = mapped_column(Numeric(18, 4), nullable=False)

    type: Mapped[TransactionType] = mapped_column(TRANSACTION_TYPE_ENUM, nullable=False)
    status: Mapped[TransactionStatus] = mapped_column(
        TRANSACTION_STATUS_ENUM,
        nullable=False,
        default=TransactionStatus.PENDING,
        server_default=text("'PENDING'"),
    )

    initiated_by_id: Mapped[uuid.UUID] = mapped_column(
        ForeignKey("users.id", ondelete="RESTRICT"),
        nullable=False,
    )
    approved_by_id: Mapped[uuid.UUID | None] = mapped_column(
        ForeignKey("users.id", ondelete="SET NULL"),
        nullable=True,
    )
    approved_at: Mapped[datetime | None] = mapped_column(
        DateTime(timezone=True), nullable=True
    )
    # One reversal entry per original transaction. The original row is never
    # deleted or amount-mutated; it is marked REVERSED and linked here.
    reversal_of_id: Mapped[uuid.UUID | None] = mapped_column(
        ForeignKey("transactions.id", ondelete="SET NULL"),
        nullable=True,
        unique=True,
    )
    failure_reason: Mapped[str | None] = mapped_column(Text, nullable=True)
    description: Mapped[str | None] = mapped_column(Text, nullable=True)
    created_at: Mapped[datetime] = mapped_column(
        DateTime(timezone=True), nullable=False, server_default=func.now()
    )

    # ----- Relationships ---------------------------------------------------
    from_account: Mapped[BankAccount | None] = relationship(
        "BankAccount",
        back_populates="outgoing_transactions",
        foreign_keys=[from_account_id],
    )
    to_account: Mapped[BankAccount | None] = relationship(
        "BankAccount",
        back_populates="incoming_transactions",
        foreign_keys=[to_account_id],
    )
    initiated_by: Mapped[User] = relationship(
        "User",
        back_populates="initiated_transactions",
        foreign_keys=[initiated_by_id],
    )
    approved_by: Mapped[User | None] = relationship(
        "User",
        back_populates="approved_transactions",
        foreign_keys=[approved_by_id],
    )
    reversal_of: Mapped[Transaction | None] = relationship(
        "Transaction",
        remote_side=[id],
        back_populates="reversal_entry",
        foreign_keys=[reversal_of_id],
    )
    reversal_entry: Mapped[Transaction | None] = relationship(
        "Transaction",
        back_populates="reversal_of",
        uselist=False,
        foreign_keys=[reversal_of_id],
    )

    def __repr__(self) -> str:  # pragma: no cover - debugging aid
        return (
            f"<Transaction id={self.id} ref={self.reference_id!r} "
            f"type={self.type.value} amount={self.amount} status={self.status.value}>"
        )
