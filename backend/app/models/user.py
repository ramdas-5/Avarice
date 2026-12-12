"""User model — provisioned accounts only (no public registration)."""

from __future__ import annotations

import uuid
from datetime import datetime
from typing import TYPE_CHECKING

from sqlalchemy import Boolean, DateTime, ForeignKey, Index, Integer, String, func, text
from sqlalchemy.orm import Mapped, mapped_column, relationship

from app.db.base import Base
from app.models.enums import KYC_STATUS_ENUM, USER_ROLE_ENUM, KycStatus, UserRole

if TYPE_CHECKING:
    from app.models.audit_log import AuditLog
    from app.models.bank_account import BankAccount
    from app.models.branch import Branch
    from app.models.refresh_token import RefreshToken
    from app.models.transaction import Transaction


class User(Base):
    __tablename__ = "users"
    __table_args__ = (
        Index("ix_users_role", "role"),
        Index("ix_users_role_created_at", "role", "created_at"),
        Index("ix_users_created_at", "created_at"),
        Index("ix_users_is_active", "is_active"),
        Index("ix_users_created_by_id", "created_by_id"),
        Index("ix_users_kyc_status", "kyc_status"),
        Index("ix_users_kyc_verified_by_id", "kyc_verified_by_id"),
        Index("ix_users_branch_id", "branch_id"),
    )

    id: Mapped[uuid.UUID] = mapped_column(
        primary_key=True,
        default=uuid.uuid4,
        server_default=func.gen_random_uuid(),
    )
    email: Mapped[str] = mapped_column(String(255), nullable=False, unique=True)
    full_name: Mapped[str] = mapped_column(String(255), nullable=False)
    phone: Mapped[str | None] = mapped_column(String(32), nullable=True)
    password_hash: Mapped[str] = mapped_column(String(255), nullable=False)

    role: Mapped[UserRole] = mapped_column(
        USER_ROLE_ENUM,
        nullable=False,
        default=UserRole.CONSUMER,
        server_default=text("'CONSUMER'"),
    )
    is_active: Mapped[bool] = mapped_column(
        Boolean, nullable=False, default=True, server_default=text("true")
    )
    # Accounts are admin/manager-provisioned; the temporary credential must be
    # rotated on first login. Enforced by the Phase 2 auth flow.
    must_change_password: Mapped[bool] = mapped_column(
        Boolean, nullable=False, default=True, server_default=text("true")
    )

    # KYC is required before a CONSUMER account can be opened or send money.
    kyc_status: Mapped[KycStatus] = mapped_column(
        KYC_STATUS_ENUM,
        nullable=False,
        default=KycStatus.PENDING,
        server_default=text("'PENDING'"),
    )
    kyc_verified_at: Mapped[datetime | None] = mapped_column(
        DateTime(timezone=True), nullable=True
    )
    kyc_verified_by_id: Mapped[uuid.UUID | None] = mapped_column(
        ForeignKey("users.id", ondelete="SET NULL"),
        nullable=True,
    )

    # Incremented on password reset/change, deactivation, and forced logout.
    # Access JWTs embed this value, so older access tokens fail immediately.
    token_version: Mapped[int] = mapped_column(
        Integer, nullable=False, default=0, server_default=text("0")
    )

    # Branch assignment drives branch-level isolation for managers and staff.
    branch_id: Mapped[uuid.UUID | None] = mapped_column(
        ForeignKey("branches.id", ondelete="SET NULL"),
        nullable=True,
    )
    created_by_id: Mapped[uuid.UUID | None] = mapped_column(
        ForeignKey("users.id", ondelete="SET NULL"),
        nullable=True,
    )
    created_at: Mapped[datetime] = mapped_column(
        DateTime(timezone=True), nullable=False, server_default=func.now()
    )

    # ----- Relationships ---------------------------------------------------
    bank_accounts: Mapped[list[BankAccount]] = relationship(
        "BankAccount",
        back_populates="user",
    )
    branch: Mapped[Branch | None] = relationship("Branch", back_populates="members")
    created_by: Mapped[User | None] = relationship(
        "User",
        back_populates="created_users",
        remote_side=[id],
        foreign_keys="User.created_by_id",
    )
    created_users: Mapped[list[User]] = relationship(
        "User",
        back_populates="created_by",
        foreign_keys="User.created_by_id",
    )
    kyc_verified_by: Mapped[User | None] = relationship(
        "User",
        back_populates="kyc_verified_users",
        remote_side=[id],
        foreign_keys="User.kyc_verified_by_id",
    )
    kyc_verified_users: Mapped[list[User]] = relationship(
        "User",
        back_populates="kyc_verified_by",
        foreign_keys="User.kyc_verified_by_id",
    )
    refresh_tokens: Mapped[list[RefreshToken]] = relationship(
        "RefreshToken",
        back_populates="user",
        cascade="all, delete-orphan",
        passive_deletes=True,
    )
    initiated_transactions: Mapped[list[Transaction]] = relationship(
        "Transaction",
        back_populates="initiated_by",
        foreign_keys="Transaction.initiated_by_id",
    )
    approved_transactions: Mapped[list[Transaction]] = relationship(
        "Transaction",
        back_populates="approved_by",
        foreign_keys="Transaction.approved_by_id",
    )
    audit_logs: Mapped[list[AuditLog]] = relationship(
        "AuditLog",
        back_populates="actor",
    )

    def __repr__(self) -> str:  # pragma: no cover - debugging aid
        return f"<User id={self.id} email={self.email!r} role={self.role.value}>"
