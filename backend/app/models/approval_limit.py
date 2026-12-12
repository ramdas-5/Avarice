"""Admin-configured approval ceilings per role and request type.

A row grants a role the right to approve a request type up to
``maximum_amount``. ``branch_id`` narrows a limit to one branch; a row without a
branch applies bank-wide. The most specific active row wins.
"""

from __future__ import annotations

import uuid
from datetime import datetime
from decimal import Decimal
from typing import TYPE_CHECKING

from sqlalchemy import (
    Boolean,
    CheckConstraint,
    DateTime,
    ForeignKey,
    Index,
    Numeric,
    UniqueConstraint,
    func,
    text,
)
from sqlalchemy.orm import Mapped, mapped_column, relationship

from app.db.base import Base
from app.models.enums import SERVICE_REQUEST_TYPE_ENUM, USER_ROLE_ENUM, ServiceRequestType, UserRole

if TYPE_CHECKING:
    from app.models.branch import Branch


class ApprovalLimit(Base):
    __tablename__ = "approval_limits"
    __table_args__ = (
        CheckConstraint("maximum_amount >= 0", name="maximum_non_negative"),
        CheckConstraint("minimum_amount >= 0", name="minimum_non_negative"),
        CheckConstraint("minimum_amount <= maximum_amount", name="range_ordered"),
        UniqueConstraint(
            "role",
            "request_type",
            "branch_id",
            name="uq_approval_limits_role_type_branch",
        ),
        Index("ix_approval_limits_role", "role"),
        Index("ix_approval_limits_active", "is_active"),
    )

    id: Mapped[uuid.UUID] = mapped_column(
        primary_key=True,
        default=uuid.uuid4,
        server_default=func.gen_random_uuid(),
    )
    # Optional per-user override; NULL means the row applies to the whole role.
    user_id: Mapped[uuid.UUID | None] = mapped_column(
        ForeignKey("users.id", ondelete="CASCADE"), nullable=True
    )
    role: Mapped[UserRole] = mapped_column(USER_ROLE_ENUM, nullable=False)
    request_type: Mapped[ServiceRequestType] = mapped_column(
        SERVICE_REQUEST_TYPE_ENUM, nullable=False
    )
    minimum_amount: Mapped[Decimal] = mapped_column(
        Numeric(18, 4), nullable=False, default=Decimal("0.0000"), server_default=text("0.0000")
    )
    maximum_amount: Mapped[Decimal] = mapped_column(
        Numeric(18, 4), nullable=False, default=Decimal("0.0000"), server_default=text("0.0000")
    )
    branch_id: Mapped[uuid.UUID | None] = mapped_column(
        ForeignKey("branches.id", ondelete="SET NULL"), nullable=True
    )
    is_active: Mapped[bool] = mapped_column(
        Boolean, nullable=False, default=True, server_default=text("true")
    )
    created_at: Mapped[datetime] = mapped_column(
        DateTime(timezone=True), nullable=False, server_default=func.now()
    )

    branch: Mapped[Branch | None] = relationship("Branch")

    def __repr__(self) -> str:  # pragma: no cover - debugging aid
        return (
            f"<ApprovalLimit role={self.role.value} type={self.request_type.value} "
            f"max={self.maximum_amount}>"
        )
