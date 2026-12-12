"""Bank branches used for staff/consumer assignment and branch isolation."""

from __future__ import annotations

import uuid
from datetime import datetime
from typing import TYPE_CHECKING

from sqlalchemy import CheckConstraint, DateTime, Index, String, func, text
from sqlalchemy.orm import Mapped, mapped_column, relationship

from app.db.base import Base
from app.models.enums import BRANCH_STATUS_ENUM, BranchStatus

if TYPE_CHECKING:
    from app.models.user import User


class Branch(Base):
    __tablename__ = "branches"
    __table_args__ = (
        CheckConstraint(
            "branch_code = upper(branch_code) AND char_length(branch_code) BETWEEN 2 AND 12",
            name="code_format",
        ),
        Index("ix_branches_status", "status"),
    )

    id: Mapped[uuid.UUID] = mapped_column(
        primary_key=True,
        default=uuid.uuid4,
        server_default=func.gen_random_uuid(),
    )
    branch_name: Mapped[str] = mapped_column(String(120), nullable=False)
    branch_code: Mapped[str] = mapped_column(String(12), nullable=False, unique=True)
    address: Mapped[str | None] = mapped_column(String(255), nullable=True)
    status: Mapped[BranchStatus] = mapped_column(
        BRANCH_STATUS_ENUM,
        nullable=False,
        default=BranchStatus.ACTIVE,
        server_default=text("'ACTIVE'"),
    )
    created_at: Mapped[datetime] = mapped_column(
        DateTime(timezone=True), nullable=False, server_default=func.now()
    )

    members: Mapped[list[User]] = relationship("User", back_populates="branch")

    def __repr__(self) -> str:  # pragma: no cover - debugging aid
        return f"<Branch code={self.branch_code!r} status={self.status.value}>"
