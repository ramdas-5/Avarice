"""User/RBAC/KYC schemas."""

from __future__ import annotations

import uuid
from datetime import datetime

from pydantic import BaseModel, ConfigDict, EmailStr, Field, field_validator

from app.core.security import validate_password_strength
from app.models.enums import KycStatus, UserRole


class UserSummary(BaseModel):
    model_config = ConfigDict(from_attributes=True)

    id: uuid.UUID
    email: EmailStr
    full_name: str
    role: UserRole
    kyc_status: KycStatus


class UserPublic(UserSummary):
    phone: str | None
    is_active: bool
    must_change_password: bool
    kyc_verified_at: datetime | None
    branch_id: uuid.UUID | None = None
    created_by_id: uuid.UUID | None
    created_at: datetime


class UserCreate(BaseModel):
    email: EmailStr
    full_name: str = Field(min_length=1, max_length=255)
    phone: str | None = Field(default=None, max_length=32)
    role: UserRole = UserRole.CONSUMER
    branch_id: uuid.UUID | None = None
    temporary_password: str | None = Field(default=None, min_length=12, max_length=128)

    @field_validator("email")
    @classmethod
    def normalize_email(cls, value: EmailStr) -> str:
        return str(value).lower()

    @field_validator("full_name")
    @classmethod
    def normalize_name(cls, value: str) -> str:
        value = value.strip()
        if not value:
            raise ValueError("Full name must not be empty.")
        return value

    @field_validator("phone")
    @classmethod
    def normalize_phone(cls, value: str | None) -> str | None:
        if value is None:
            return None
        value = value.strip()
        return value or None

    @field_validator("temporary_password")
    @classmethod
    def validate_temporary_password(cls, value: str | None) -> str | None:
        if value is None:
            return None
        validate_password_strength(value)
        return value


class ProfileUpdate(BaseModel):
    full_name: str | None = Field(default=None, min_length=1, max_length=255)
    phone: str | None = Field(default=None, max_length=32)

    @field_validator("full_name")
    @classmethod
    def normalize_name(cls, value: str | None) -> str | None:
        if value is None:
            return None
        value = value.strip()
        if not value:
            raise ValueError("Full name must not be empty.")
        return value

    @field_validator("phone")
    @classmethod
    def normalize_phone(cls, value: str | None) -> str | None:
        if value is None:
            return None
        value = value.strip()
        return value or None


class UserUpdate(ProfileUpdate):
    role: UserRole | None = None
    is_active: bool | None = None
    branch_id: uuid.UUID | None = None


class KycUpdate(BaseModel):
    status: KycStatus
    note: str | None = Field(default=None, max_length=500)

    @field_validator("status")
    @classmethod
    def not_pending(cls, value: KycStatus) -> KycStatus:
        if value == KycStatus.PENDING:
            raise ValueError("KYC decisions must be VERIFIED or REJECTED.")
        return value


class UserProvisionResponse(BaseModel):
    user: UserPublic
    temporary_password: str | None = None


class PasswordResetResponse(BaseModel):
    user_id: uuid.UUID
    temporary_password: str
