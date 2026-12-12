"""Issued payment cards. Card numbers are stored masked only."""

from __future__ import annotations

import uuid
from datetime import date, datetime
from typing import TYPE_CHECKING

from sqlalchemy import Date, DateTime, ForeignKey, Index, String, func, text
from sqlalchemy.orm import Mapped, mapped_column, relationship

from app.db.base import Base
from app.models.enums import CARD_STATUS_ENUM, CARD_TYPE_ENUM, CardStatus, CardType

if TYPE_CHECKING:
    from app.models.bank_account import BankAccount
    from app.models.user import User


class Card(Base):
    __tablename__ = "cards"
    __table_args__ = (
        Index("ix_cards_consumer_id", "consumer_id"),
        Index("ix_cards_status", "status"),
        Index("ix_cards_account_id", "account_id"),
    )

    id: Mapped[uuid.UUID] = mapped_column(
        primary_key=True,
        default=uuid.uuid4,
        server_default=func.gen_random_uuid(),
    )
    consumer_id: Mapped[uuid.UUID] = mapped_column(
        ForeignKey("users.id", ondelete="CASCADE"), nullable=False
    )
    # Card transactions settle against this account, so "card activity" is the
    # real ledger history of that account rather than a parallel ledger.
    account_id: Mapped[uuid.UUID] = mapped_column(
        ForeignKey("bank_accounts.id", ondelete="RESTRICT"), nullable=False
    )
    card_type: Mapped[CardType] = mapped_column(CARD_TYPE_ENUM, nullable=False)
    # Only the last four digits are ever stored. Full PANs never enter the API.
    masked_card_number: Mapped[str] = mapped_column(String(32), nullable=False, unique=True)
    expiry_date: Mapped[date] = mapped_column(Date, nullable=False)
    status: Mapped[CardStatus] = mapped_column(
        CARD_STATUS_ENUM,
        nullable=False,
        default=CardStatus.ACTIVE,
        server_default=text("'ACTIVE'"),
    )
    issued_at: Mapped[datetime] = mapped_column(
        DateTime(timezone=True), nullable=False, server_default=func.now()
    )

    consumer: Mapped[User] = relationship("User")
    account: Mapped[BankAccount] = relationship("BankAccount")

    def __repr__(self) -> str:  # pragma: no cover - debugging aid
        return f"<Card {self.masked_card_number} {self.status.value}>"
