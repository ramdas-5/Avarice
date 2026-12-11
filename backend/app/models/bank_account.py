"""Bank account model. Balances are exact NUMERIC(18,4) values."""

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
from app.models.enums import ACCOUNT_STATUS_ENUM, ACCOUNT_TYPE_ENUM, AccountStatus, AccountType

if TYPE_CHECKING:
    from app.models.transaction import Transaction
    from app.models.user import User


class BankAccount(Base):
    __tablename__ = "bank_accounts"
    __table_args__ = (
        CheckConstraint("balance >= 0", name="balance_non_negative"),
        CheckConstraint(
            "daily_transfer_limit >= 0",
            name="daily_transfer_limit_non_negative",
        ),
        CheckConstraint(
            "currency = upper(currency) AND char_length(currency) = 3",
            name="currency_iso",
        ),
        Index("ix_bank_accounts_user_id", "user_id"),
        Index("ix_bank_accounts_user_id_created_at", "user_id", "created_at"),
        Index("ix_bank_accounts_status", "status"),
    )

    id: Mapped[uuid.UUID] = mapped_column(
        primary_key=True,
        default=uuid.uuid4,
        server_default=func.gen_random_uuid(),
    )
    account_number: Mapped[str] = mapped_column(String(20), nullable=False, unique=True)
    user_id: Mapped[uuid.UUID] = mapped_column(
        ForeignKey("users.id", ondelete="RESTRICT"),
        nullable=False,
    )
    account_type: Mapped[AccountType] = mapped_column(ACCOUNT_TYPE_ENUM, nullable=False)
    balance: Mapped[Decimal] = mapped_column(
        Numeric(18, 4),
        nullable=False,
        default=Decimal("0.0000"),
        server_default=text("0.0000"),
    )
    currency: Mapped[str] = mapped_column(
        String(3),
        nullable=False,
        default="USD",
        server_default=text("'USD'"),
    )
    status: Mapped[AccountStatus] = mapped_column(
        ACCOUNT_STATUS_ENUM,
        nullable=False,
        default=AccountStatus.ACTIVE,
        server_default=text("'ACTIVE'"),
    )
    daily_transfer_limit: Mapped[Decimal] = mapped_column(
        Numeric(18, 4),
        nullable=False,
        default=Decimal("10000.0000"),
        server_default=text("10000.0000"),
    )
    created_at: Mapped[datetime] = mapped_column(
        DateTime(timezone=True), nullable=False, server_default=func.now()
    )

    # ----- Relationships ---------------------------------------------------
    user: Mapped[User] = relationship("User", back_populates="bank_accounts")
    outgoing_transactions: Mapped[list[Transaction]] = relationship(
        "Transaction",
        back_populates="from_account",
        foreign_keys="Transaction.from_account_id",
    )
    incoming_transactions: Mapped[list[Transaction]] = relationship(
        "Transaction",
        back_populates="to_account",
        foreign_keys="Transaction.to_account_id",
    )

    def __repr__(self) -> str:  # pragma: no cover - debugging aid
        return (
            f"<BankAccount id={self.id} number={self.account_number!r} "
            f"balance={self.balance} {self.currency}>"
        )
