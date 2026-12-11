"""Dashboard analytics schemas."""

from __future__ import annotations

from datetime import date
from decimal import Decimal

from pydantic import BaseModel

from app.models.enums import AccountType
from app.schemas.transaction import TransactionPublic


class AccountTotals(BaseModel):
    total: int
    active: int
    frozen: int
    closed: int
    total_balance: Decimal


class TransactionTotals(BaseModel):
    today_count: int
    today_volume: Decimal
    month_volume: Decimal
    pending_approvals: int


class UserTotals(BaseModel):
    total: int
    admins: int
    managers: int
    staff: int
    consumers: int


class TrendPoint(BaseModel):
    date: date
    deposits: Decimal
    withdrawals: Decimal
    transfers: Decimal


class AccountTypePoint(BaseModel):
    type: AccountType
    count: int


class DashboardSummary(BaseModel):
    accounts: AccountTotals
    transactions: TransactionTotals
    users: UserTotals | None
    trend: list[TrendPoint]
    account_types: list[AccountTypePoint]
    recent_transactions: list[TransactionPublic]
