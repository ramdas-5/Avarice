"""Financial report contracts."""

from __future__ import annotations

import uuid
from decimal import Decimal

from pydantic import BaseModel


class ReportTotals(BaseModel):
    requests_total: int
    requests_pending: int
    requests_completed: int
    requests_rejected: int
    loans_total: int
    loans_approved: int
    loans_rejected: int
    loans_disbursed: Decimal
    loans_outstanding: Decimal
    fixed_deposits_active: int
    fixed_deposits_principal: Decimal
    recurring_deposits_active: int
    recurring_deposits_monthly: Decimal
    cards_total: int
    cards_active: int
    decided_last_period: int
    escalated_last_period: int


class CountByKey(BaseModel):
    key: str
    count: int


class BranchPerformance(BaseModel):
    branch_id: uuid.UUID
    branch_name: str
    branch_code: str
    consumers: int
    accounts: int
    total_balance: Decimal


class ReportSummary(BaseModel):
    totals: ReportTotals
    request_types: list[CountByKey]
    branches: list[BranchPerformance]
