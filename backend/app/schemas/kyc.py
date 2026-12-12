"""Contracts for the three-step KYC application.

Step 1 collects personal details, step 2 collects identity documents, and
step 3 records the signed declaration.
"""

from __future__ import annotations

import uuid
from datetime import date, datetime
from decimal import Decimal
from typing import Literal

from pydantic import BaseModel, ConfigDict, Field, field_validator, model_validator

from app.models.enums import (
    KycApplicationStatus,
    KycDocumentType,
)
from app.schemas.services import KycDocumentPublic
from app.schemas.transaction import UserRef

GENDER = Literal["MALE", "FEMALE", "OTHER"]
SOURCE_OF_FUNDS = Literal["SALARY", "BUSINESS", "INVESTMENT", "FAMILY", "OTHER"]


class KycApplicationDetails(BaseModel):
    """Step 1 payload. Every field is required before submission."""

    full_name: str = Field(min_length=2, max_length=255)
    date_of_birth: date
    gender: GENDER
    father_name: str = Field(min_length=2, max_length=255)
    phone: str = Field(min_length=6, max_length=32)
    address_line1: str = Field(min_length=3, max_length=255)
    address_line2: str | None = Field(default=None, max_length=255)
    city: str = Field(min_length=2, max_length=80)
    state: str = Field(min_length=2, max_length=80)
    postal_code: str = Field(min_length=4, max_length=12)
    country: str = Field(default="India", min_length=2, max_length=80)
    occupation: str = Field(min_length=2, max_length=80)
    annual_income: Decimal = Field(ge=0, max_digits=18, decimal_places=4)
    source_of_funds: SOURCE_OF_FUNDS
    pan_number: str = Field(min_length=10, max_length=10)
    aadhaar_number: str = Field(min_length=12, max_length=12)

    @field_validator(
        "full_name",
        "father_name",
        "phone",
        "address_line1",
        "address_line2",
        "city",
        "state",
        "postal_code",
        "country",
        "occupation",
    )
    @classmethod
    def strip_text(cls, value: str | None) -> str | None:
        if value is None:
            return None
        stripped = value.strip()
        if not stripped:
            raise ValueError("This field must not be empty.")
        return stripped

    @field_validator("pan_number")
    @classmethod
    def validate_pan(cls, value: str) -> str:
        cleaned = value.strip().upper()
        if len(cleaned) != 10 or not cleaned[:5].isalpha() or not cleaned[5:9].isdigit():
            raise ValueError("PAN must look like ABCDE1234F.")
        if not cleaned[9].isalpha():
            raise ValueError("PAN must look like ABCDE1234F.")
        return cleaned

    @field_validator("aadhaar_number")
    @classmethod
    def validate_aadhaar(cls, value: str) -> str:
        cleaned = "".join(value.split())
        if len(cleaned) != 12 or not cleaned.isdigit():
            raise ValueError("Aadhaar number must be 12 digits.")
        return cleaned

    @field_validator("date_of_birth")
    @classmethod
    def validate_age(cls, value: date) -> date:
        today = date.today()
        if value >= today:
            raise ValueError("Date of birth must be in the past.")
        age = (
            today.year
            - value.year
            - ((today.month, today.day) < (value.month, value.day))
        )
        if age < 18:
            raise ValueError("The customer must be at least 18 years old.")
        return value


class KycApplicationSubmit(BaseModel):
    """Step 3 payload: the tick mark plus the typed signature."""

    declaration_accepted: bool
    declaration_name: str = Field(min_length=2, max_length=255)

    @model_validator(mode="after")
    def require_acceptance(self) -> KycApplicationSubmit:
        if not self.declaration_accepted:
            raise ValueError("You must accept the KYC declaration to submit.")
        self.declaration_name = self.declaration_name.strip()
        return self


class KycApplicationDecision(BaseModel):
    """Officer decision.

    ``STAFF_APPROVED`` is the first approval (staff), ``VERIFIED`` is the last
    approval (manager), and ``REJECTED`` closes the form for correction.
    """

    status: Literal["STAFF_APPROVED", "VERIFIED", "REJECTED"]
    note: str | None = Field(default=None, max_length=500)

    @model_validator(mode="after")
    def require_note_on_reject(self) -> KycApplicationDecision:
        if self.status == "REJECTED" and not (self.note or "").strip():
            raise ValueError("Give a reason when you reject an application.")
        return self


class KycRequirements(BaseModel):
    required_documents: list[KycDocumentType]
    optional_documents: list[KycDocumentType]
    max_file_size_mb: int
    accepted_file_types: list[str]


class KycApplicationPublic(BaseModel):
    model_config = ConfigDict(from_attributes=True)

    id: uuid.UUID
    consumer_id: uuid.UUID
    status: KycApplicationStatus

    full_name: str | None
    date_of_birth: date | None
    gender: str | None
    father_name: str | None
    phone: str | None
    address_line1: str | None
    address_line2: str | None
    city: str | None
    state: str | None
    postal_code: str | None
    country: str | None
    occupation: str | None
    annual_income: Decimal | None
    source_of_funds: str | None
    pan_number: str | None
    aadhaar_number: str | None

    declaration_accepted: bool
    declaration_name: str | None
    declaration_accepted_at: datetime | None

    submitted_at: datetime | None
    staff_reviewed_by_id: uuid.UUID | None
    staff_reviewed_at: datetime | None
    staff_note: str | None
    reviewed_by_id: uuid.UUID | None
    reviewed_at: datetime | None
    review_note: str | None
    created_at: datetime
    updated_at: datetime

    consumer: UserRef | None = None
    staff_reviewed_by: UserRef | None = None
    reviewed_by: UserRef | None = None
    documents: list[KycDocumentPublic] = Field(default_factory=list)
