"""Saved payees that a consumer can transfer to."""

from __future__ import annotations

import uuid
from datetime import datetime
from typing import TYPE_CHECKING

from sqlalchemy import CheckConstraint, DateTime, ForeignKey, Index, String, func, text
from sqlalchemy.orm import Mapped, mapped_column, relationship

from app.db.base import Base
from app.models.enums import BENEFICIARY_STATUS_ENUM, BeneficiaryStatus

if TYPE_CHECKING:
    from app.models.user import User


class Beneficiary(Base):
    __tablename__ = "beneficiaries"
    __table_args__ = (
        CheckConstraint("char_length(account_number) >= 4", name="account_number_length"),
        Index("ix_beneficiaries_consumer_id", "consumer_id"),
        Index("ix_beneficiaries_consumer_status", "consumer_id", "status"),
    )

    id: Mapped[uuid.UUID] = mapped_column(
        primary_key=True,
        default=uuid.uuid4,
        server_default=func.gen_random_uuid(),
    )
    consumer_id: Mapped[uuid.UUID] = mapped_column(
        ForeignKey("users.id", ondelete="CASCADE"), nullable=False
    )
    beneficiary_name: Mapped[str] = mapped_column(String(120), nullable=False)
    account_number: Mapped[str] = mapped_column(String(20), nullable=False)
    bank_name: Mapped[str] = mapped_column(String(120), nullable=False)
    status: Mapped[BeneficiaryStatus] = mapped_column(
        BENEFICIARY_STATUS_ENUM,
        nullable=False,
        default=BeneficiaryStatus.ACTIVE,
        server_default=text("'ACTIVE'"),
    )
    created_at: Mapped[datetime] = mapped_column(
        DateTime(timezone=True), nullable=False, server_default=func.now()
    )

    consumer: Mapped[User] = relationship("User")

    def __repr__(self) -> str:  # pragma: no cover - debugging aid
        return f"<Beneficiary id={self.id} name={self.beneficiary_name!r}>"
