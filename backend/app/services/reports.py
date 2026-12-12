"""Role-scoped financial reports for the admin and manager dashboards."""

from __future__ import annotations

from datetime import UTC, datetime, timedelta
from decimal import Decimal

from sqlalchemy import func, select
from sqlalchemy.ext.asyncio import AsyncSession

from app.models import (
    BankAccount,
    Branch,
    Card,
    CardStatus,
    FixedDeposit,
    Loan,
    LoanStatus,
    RecurringDeposit,
    ServiceRequest,
    ServiceRequestStatus,
    TermDepositStatus,
    User,
    UserRole,
)
from app.schemas.reports import (
    BranchPerformance,
    CountByKey,
    ReportSummary,
    ReportTotals,
)

ZERO = Decimal("0.0000")


def _scope_user_ids(actor: User):  # type: ignore[no-untyped-def]
    """Branch isolation for managers; administrators see everything."""

    if actor.role == UserRole.ADMIN:
        return None
    if actor.role in {UserRole.MANAGER, UserRole.STAFF}:
        scope = select(User.id).where(User.role == UserRole.CONSUMER)
        if actor.branch_id is not None:
            scope = scope.where(User.branch_id == actor.branch_id)
        return scope
    return select(User.id).where(User.id == actor.id)


async def build_reports(
    session: AsyncSession, *, actor: User, days: int = 30
) -> ReportSummary:
    consumer_ids = _scope_user_ids(actor)
    since = datetime.now(UTC) - timedelta(days=days)

    request_stmt = select(
        func.count(ServiceRequest.id),
        func.count(ServiceRequest.id).filter(
            ServiceRequest.status == ServiceRequestStatus.PENDING
        ),
        func.count(ServiceRequest.id).filter(
            ServiceRequest.status == ServiceRequestStatus.COMPLETED
        ),
        func.count(ServiceRequest.id).filter(
            ServiceRequest.status == ServiceRequestStatus.REJECTED
        ),
    )
    if consumer_ids is not None:
        request_stmt = request_stmt.where(ServiceRequest.consumer_id.in_(consumer_ids))
    (
        total_requests,
        pending_requests,
        completed_requests,
        rejected_requests,
    ) = (await session.execute(request_stmt)).one()
    request_total = int(total_requests or 0)
    pending = int(pending_requests or 0)
    approved = int(completed_requests or 0)
    rejected = int(rejected_requests or 0)

    type_stmt = select(
        ServiceRequest.request_type, func.count(ServiceRequest.id)
    ).group_by(ServiceRequest.request_type)
    if consumer_ids is not None:
        type_stmt = type_stmt.where(ServiceRequest.consumer_id.in_(consumer_ids))
    type_rows = (await session.execute(type_stmt)).all()

    loan_stmt = select(
        func.count(Loan.id),
        func.count(Loan.id).filter(Loan.status == LoanStatus.APPROVED),
        func.count(Loan.id).filter(Loan.status == LoanStatus.REJECTED),
        func.coalesce(func.sum(Loan.amount).filter(Loan.status == LoanStatus.APPROVED), ZERO),
        func.coalesce(func.sum(Loan.outstanding_amount), ZERO),
    )
    if consumer_ids is not None:
        loan_stmt = loan_stmt.where(Loan.user_id.in_(consumer_ids))
    loan_counts = (await session.execute(loan_stmt)).one()

    # Fixed and recurring aggregates come from separate tables; run them apart.
    fixed_counts = (
        await session.execute(
            select(
                func.count(FixedDeposit.id).filter(
                    FixedDeposit.status == TermDepositStatus.ACTIVE
                ),
                func.coalesce(
                    func.sum(FixedDeposit.principal_amount).filter(
                        FixedDeposit.status == TermDepositStatus.ACTIVE
                    ),
                    ZERO,
                ),
            ).where(
                *(
                    [FixedDeposit.consumer_id.in_(consumer_ids)]
                    if consumer_ids is not None
                    else []
                )
            )
        )
    ).one()
    recurring_counts = (
        await session.execute(
            select(
                func.count(RecurringDeposit.id).filter(
                    RecurringDeposit.status == TermDepositStatus.ACTIVE
                ),
                func.coalesce(
                    func.sum(RecurringDeposit.monthly_amount).filter(
                        RecurringDeposit.status == TermDepositStatus.ACTIVE
                    ),
                    ZERO,
                ),
            ).where(
                *(
                    [RecurringDeposit.consumer_id.in_(consumer_ids)]
                    if consumer_ids is not None
                    else []
                )
            )
        )
    ).one()

    card_stmt = select(
        func.count(Card.id),
        func.count(Card.id).filter(Card.status == CardStatus.ACTIVE),
    )
    if consumer_ids is not None:
        card_stmt = card_stmt.where(Card.consumer_id.in_(consumer_ids))
    card_counts = (await session.execute(card_stmt)).one()

    approvals = (
        await session.execute(
            select(
                func.count(ServiceRequest.id).filter(
                    ServiceRequest.reviewed_at.is_not(None),
                    ServiceRequest.created_at >= since,
                ),
                func.count(ServiceRequest.id).filter(
                    ServiceRequest.escalated.is_(True),
                    ServiceRequest.created_at >= since,
                ),
            ).where(
                *(
                    [ServiceRequest.consumer_id.in_(consumer_ids)]
                    if consumer_ids is not None
                    else []
                )
            )
        )
    ).one()

    branches: list[BranchPerformance] = []
    if actor.role in {UserRole.ADMIN, UserRole.MANAGER}:
        branch_rows = (
            await session.execute(
                select(
                    Branch.id,
                    Branch.branch_name,
                    Branch.branch_code,
                    func.count(func.distinct(User.id)),
                    func.count(func.distinct(BankAccount.id)),
                    func.coalesce(func.sum(BankAccount.balance), ZERO),
                )
                .select_from(Branch)
                .outerjoin(User, User.branch_id == Branch.id)
                .outerjoin(BankAccount, BankAccount.user_id == User.id)
                .group_by(Branch.id, Branch.branch_name, Branch.branch_code)
                .order_by(Branch.branch_name)
            )
        ).all()
        branches = [
            BranchPerformance(
                branch_id=row[0],
                branch_name=row[1],
                branch_code=row[2],
                consumers=int(row[3] or 0),
                accounts=int(row[4] or 0),
                total_balance=Decimal(row[5] or ZERO),
            )
            for row in branch_rows
        ]

    return ReportSummary(
        totals=ReportTotals(
            requests_total=request_total,
            requests_pending=pending,
            requests_completed=approved,
            requests_rejected=rejected,
            loans_total=int(loan_counts[0] or 0),
            loans_approved=int(loan_counts[1] or 0),
            loans_rejected=int(loan_counts[2] or 0),
            loans_disbursed=Decimal(loan_counts[3] or ZERO),
            loans_outstanding=Decimal(loan_counts[4] or ZERO),
            fixed_deposits_active=int(fixed_counts[0] or 0),
            fixed_deposits_principal=Decimal(fixed_counts[1] or ZERO),
            recurring_deposits_active=int(recurring_counts[0] or 0),
            recurring_deposits_monthly=Decimal(recurring_counts[1] or ZERO),
            cards_total=int(card_counts[0] or 0),
            cards_active=int(card_counts[1] or 0),
            decided_last_period=int(approvals[0] or 0),
            escalated_last_period=int(approvals[1] or 0),
        ),
        request_types=[
            CountByKey(key=key.value, count=int(count)) for key, count in type_rows
        ],
        branches=branches,
    )
