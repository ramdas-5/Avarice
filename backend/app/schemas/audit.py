"""Audit log response schemas."""

from __future__ import annotations

import uuid
from datetime import datetime
from typing import Any

from pydantic import BaseModel, field_validator


class AuditLogPublic(BaseModel):
    id: uuid.UUID
    actor_id: uuid.UUID | None
    actor_email: str | None = None
    actor_name: str | None = None
    action: str
    target_type: str | None
    target_id: str | None
    metadata_json: dict[str, Any]
    ip_address: str | None
    created_at: datetime

    @field_validator("ip_address", mode="before")
    @classmethod
    def stringify_ip(cls, value: Any) -> str | None:
        if value is None:
            return None
        return str(value)
