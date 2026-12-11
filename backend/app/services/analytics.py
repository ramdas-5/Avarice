"""Dashboard aggregation queries."""

from __future__ import annotations

from datetime import UTC, date, datetime, time, timedelta
from decimal import Decimal

from sqlalchemy import func, select
from sqlalchemy.ext.asyncio import AsyncSession

from app.models import (
    AccountStatus,
    BankAccount,
    Transaction,
    TransactionStatus,
    TransactionType,
    User,
    UserRole,
)
from app.schemas.analytics import (
    AccountTotals,
    AccountTypePoint,
    DashboardSummary,
    TransactionTotals,
    TrendPoint,
    UserTotals,
)
from app.schemas.transaction import TransactionPublic
from app.services import ledger

ZERO = Decimal("0.0000")


def _account_scope(actor: User):  # type: ignore[no-untyped-def]
    if actor.role == UserRole.STAFF:
        return BankAccount.user_id.in_(
            select(User.id).where(User.role == UserRole.CONSUMER)
        )
    return None


async def build_dashboard(
    session: AsyncSession, *, actor: User, days: int = 14
) -> DashboardSummary:
    account_scope = _account_scope(actor)
    transaction_scope = ledger.transaction_visibility_clause(actor)

    # One grouped scan of bank_accounts yields both the status/balance totals
    # and the account-type breakdown that used to require a second query.
    account_stmt = (
        select(
            BankAccount.account_type,
            func.count(BankAccount.id),
            func.count(BankAccount.id).filter(
                BankAccount.status == AccountStatus.ACTIVE
            ),
            func.count(BankAccount.id).filter(
                BankAccount.status == AccountStatus.FROZEN
            ),
            func.count(BankAccount.id).filter(
                BankAccount.status == AccountStatus.CLOSED
            ),
            func.coalesce(func.sum(BankAccount.balance), ZERO),
        )
        .group_by(BankAccount.account_type)
        .order_by(BankAccount.account_type)
    )
    if account_scope is not None:
        account_stmt = account_stmt.where(account_scope)
    account_rows = (await session.execute(account_stmt)).all()

    accounts = AccountTotals(
        total=sum(int(row[1]) for row in account_rows),
        active=sum(int(row[2]) for row in account_rows),
        frozen=sum(int(row[3]) for row in account_rows),
        closed=sum(int(row[4]) for row in account_rows),
        total_balance=sum((Decimal(row[5] or ZERO) for row in account_rows), ZERO),
    )
    account_types = [
        AccountTypePoint(type=row[0], count=int(row[1])) for row in account_rows
    ]

    now = datetime.now(UTC)
    today_start = datetime.combine(now.date(), time.min, tzinfo=UTC)
    month_start = today_start.replace(day=1)

    tx_stmt = select(
        func.count(Transaction.id).filter(Transaction.created_at >= today_start),
        func.coalesce(
            func.sum(Transaction.amount).filter(
                Transaction.status == TransactionStatus.COMPLETED,
                Transaction.created_at >= today_start,
            ),
            ZERO,
        ),
        func.coalesce(
            func.sum(Transaction.amount).filter(
                Transaction.status == TransactionStatus.COMPLETED,
                Transaction.created_at >= month_start,
            ),
            ZERO,
        ),
        func.count(Transaction.id).filter(
            Transaction.status == TransactionStatus.PENDING
        ),
    )
    if transaction_scope is not None:
        tx_stmt = tx_stmt.where(transaction_scope)
    today_count, today_volume, month_volume, pending = (
        await session.execute(tx_stmt)
    ).one()
    transactions = TransactionTotals(
        today_count=int(today_count or 0),
        today_volume=Decimal(today_volume or ZERO),
        month_volume=Decimal(month_volume or ZERO),
        pending_approvals=int(pending or 0),
    )

    users: UserTotals | None = None
    if actor.role in {UserRole.ADMIN, UserRole.MANAGER}:
        role_counts = dict(
            (
                await session.execute(
                    select(User.role, func.count(User.id)).group_by(User.role)
                )
            ).all()
        )
        users = UserTotals(
            total=sum(int(value) for value in role_counts.values()),
            admins=int(role_counts.get(UserRole.ADMIN, 0)),
            managers=int(role_counts.get(UserRole.MANAGER, 0)),
            staff=int(role_counts.get(UserRole.STAFF, 0)),
            consumers=int(role_counts.get(UserRole.CONSUMER, 0)),
        )

    window_start = today_start - timedelta(days=days - 1)
    trend_stmt = (
        select(
            func.date_trunc("day", Transaction.created_at).label("day"),
            Transaction.type,
            func.coalesce(func.sum(Transaction.amount), ZERO).label("amount"),
        )
        .where(
            Transaction.status == TransactionStatus.COMPLETED,
            Transaction.created_at >= window_start,
        )
        .group_by("day", Transaction.type)
    )
    if transaction_scope is not None:
        trend_stmt = trend_stmt.where(transaction_scope)
    grouped = (await session.execute(trend_stmt)).all()

    buckets: dict[date, dict[TransactionType, Decimal]] = {}
    for day_value, tx_type, amount in grouped:
        day = day_value.date() if isinstance(day_value, datetime) else day_value
        buckets.setdefault(day, {})[tx_type] = Decimal(amount or ZERO)

    trend: list[TrendPoint] = []
    for offset in range(days):
        day = (window_start + timedelta(days=offset)).date()
        values = buckets.get(day, {})
        trend.append(
            TrendPoint(
                date=day,
                deposits=values.get(TransactionType.DEPOSIT, ZERO),
                withdrawals=values.get(TransactionType.WITHDRAWAL, ZERO),
                transfers=values.get(TransactionType.TRANSFER, ZERO),
            )
        )

    recent_stmt = (
        select(Transaction)
        .options(*ledger.TRANSACTION_OPTIONS)
        .order_by(Transaction.created_at.desc())
        .limit(8)
    )
    if transaction_scope is not None:
        recent_stmt = recent_stmt.where(transaction_scope)
    recent = list((await session.scalars(recent_stmt)).all())

    return DashboardSummary(
        accounts=accounts,
        transactions=transactions,
        users=users,
        trend=trend,
        account_types=account_types,
        recent_transactions=[
            TransactionPublic.model_validate(item) for item in recent
        ],
    )
