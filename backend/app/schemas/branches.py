"""Branch and approval-limit contracts."""

from __future__ import annotations

import uuid
from datetime import datetime
from decimal import Decimal
from typing import Annotated

from pydantic import BaseModel, ConfigDict, Field, field_validator, model_validator

from app.models.enums import BranchStatus, ServiceRequestType, UserRole

Money = Annotated[Decimal, Field(ge=0, max_digits=18, decimal_places=4)]


class BranchCreate(BaseModel):
    branch_name: str = Field(min_length=2, max_length=120)
    branch_code: str = Field(min_length=2, max_length=12)
    address: str | None = Field(default=None, max_length=255)

    @field_validator("branch_code")
    @classmethod
    def normalize_code(cls, value: str) -> str:
        return value.strip().upper()


class BranchUpdate(BaseModel):
    branch_name: str | None = Field(default=None, min_length=2, max_length=120)
    address: str | None = Field(default=None, max_length=255)
    status: BranchStatus | None = None

    @model_validator(mode="after")
    def require_change(self) -> BranchUpdate:
        if not self.model_fields_set:
            raise ValueError("Provide at least one field to update.")
        return self


class BranchPublic(BaseModel):
    model_config = ConfigDict(from_attributes=True)

    id: uuid.UUID
    branch_name: str
    branch_code: str
    address: str | None
    status: BranchStatus
    created_at: datetime


class ApprovalLimitCreate(BaseModel):
    role: UserRole
    request_type: ServiceRequestType
    minimum_amount: Money = Decimal("0.0000")
    maximum_amount: Money
    branch_id: uuid.UUID | None = None
    user_id: uuid.UUID | None = None
    is_active: bool = True

    @model_validator(mode="after")
    def validate_range(self) -> ApprovalLimitCreate:
        if self.role == UserRole.ADMIN:
            raise ValueError("Administrators are not limited; configure staff or managers.")
        if self.minimum_amount > self.maximum_amount:
            raise ValueError("minimum_amount must not exceed maximum_amount.")
        return self


class ApprovalLimitUpdate(BaseModel):
    minimum_amount: Money | None = None
    maximum_amount: Money | None = None
    is_active: bool | None = None

    @model_validator(mode="after")
    def require_change(self) -> ApprovalLimitUpdate:
        if not self.model_fields_set:
            raise ValueError("Provide at least one field to update.")
        return self


class ApprovalLimitPublic(BaseModel):
    model_config = ConfigDict(from_attributes=True)

    id: uuid.UUID
    user_id: uuid.UUID | None
    role: UserRole
    request_type: ServiceRequestType
    minimum_amount: Decimal
    maximum_amount: Decimal
    branch_id: uuid.UUID | None
    is_active: bool
    created_at: datetime
