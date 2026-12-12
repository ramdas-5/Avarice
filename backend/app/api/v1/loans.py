"""Loan application and sequential approval endpoints."""

from __future__ import annotations

import uuid
from decimal import Decimal
from typing import Annotated

from fastapi import APIRouter, Depends, Query, Request
from sqlalchemy import func, or_, select
from sqlalchemy.ext.asyncio import AsyncSession

from app.api.deps import get_ready_user, require_roles
from app.core.errors import AppError
from app.db.session import get_db
from app.models import Loan, LoanStatus, User, UserRole
from app.schemas.common import Page
from app.schemas.loan import LoanApplyRequest, LoanDecisionRequest, LoanPublic
from app.schemas.services import EmiCalculatorRequest, EmiCalculatorResponse
from app.services import loans
from app.services.audit import client_ip

router = APIRouter()

Applicant = Annotated[User, Depends(require_roles(UserRole.CONSUMER))]
Reviewer = Annotated[
    User, Depends(require_roles(UserRole.ADMIN, UserRole.MANAGER, UserRole.STAFF))
]


@router.get("", response_model=Page[LoanPublic])
async def list_loans(
    actor: User = Depends(get_ready_user),
    session: AsyncSession = Depends(get_db),
    page: int = Query(default=1, ge=1),
    page_size: int = Query(default=20, ge=1, le=100),
    status: LoanStatus | None = Query(default=None),
    user_id: uuid.UUID | None = Query(default=None),
    q: str | None = Query(default=None, max_length=100),
) -> Page[LoanPublic]:
    filters = []
    clause = loans.loan_visibility_clause(actor)
    if clause is not None:
        filters.append(clause)
    if status is not None:
        filters.append(Loan.status == status)
    if user_id is not None:
        filters.append(Loan.user_id == user_id)

    stmt = select(Loan).options(*loans.LOAN_OPTIONS)
    count_stmt = select(func.count(Loan.id))
    if q:
        needle = f"%{q.strip()}%"
        stmt = stmt.join(Loan.user)
        count_stmt = count_stmt.join(Loan.user)
        filters.append(
            or_(
                Loan.reference_id.ilike(needle),
                Loan.purpose.ilike(needle),
                User.full_name.ilike(needle),
                User.email.ilike(needle),
            )
        )

    total = await session.scalar(count_stmt.where(*filters)) or 0
    rows = list(
        (
            await session.scalars(
                stmt.where(*filters)
                .order_by(Loan.created_at.desc())
                .offset((page - 1) * page_size)
                .limit(page_size)
            )
        ).all()
    )
    return Page.build(
        [LoanPublic.model_validate(row) for row in rows], total, page, page_size
    )


@router.post("/emi-calculator", response_model=EmiCalculatorResponse)
async def calculate_emi(
    payload: EmiCalculatorRequest,
    _: User = Depends(get_ready_user),
) -> EmiCalculatorResponse:
    """Stateless EMI calculator. Uses the same amortization as the loan service."""

    payment = loans.calculate_monthly_payment(
        payload.principal, payload.annual_interest_rate, payload.term_months
    )
    total = (payment * payload.term_months).quantize(Decimal("0.0001"))
    return EmiCalculatorResponse(
        monthly_payment=payment,
        total_payable=total,
        total_interest=(total - payload.principal).quantize(Decimal("0.0001")),
    )


@router.post("", response_model=LoanPublic, status_code=201)
async def apply_for_loan(
    payload: LoanApplyRequest,
    request: Request,
    actor: Applicant,
    session: AsyncSession = Depends(get_db),
) -> LoanPublic:
    loan = await loans.apply_for_loan(
        session,
        actor=actor,
        payload=payload,
        ip_address=client_ip(request),
    )
    return LoanPublic.model_validate(loan)


@router.get("/{loan_id}", response_model=LoanPublic)
async def get_loan(
    loan_id: uuid.UUID,
    actor: User = Depends(get_ready_user),
    session: AsyncSession = Depends(get_db),
) -> LoanPublic:
    stmt = select(Loan).where(Loan.id == loan_id).options(*loans.LOAN_OPTIONS)
    clause = loans.loan_visibility_clause(actor)
    if clause is not None:
        stmt = stmt.where(clause)
    loan = await session.scalar(stmt)
    if loan is None:
        raise AppError(404, "LOAN_NOT_FOUND", "Loan application was not found.")
    return LoanPublic.model_validate(loan)


@router.post("/{loan_id}/decision", response_model=LoanPublic)
async def decide_loan(
    loan_id: uuid.UUID,
    payload: LoanDecisionRequest,
    request: Request,
    actor: Reviewer,
    session: AsyncSession = Depends(get_db),
) -> LoanPublic:
    loan = await loans.decide_loan(
        session,
        actor=actor,
        loan_id=loan_id,
        action=payload.action,
        note=payload.note,
        ip_address=client_ip(request),
    )
    return LoanPublic.model_validate(loan)


@router.post(
    "/{loan_id}/repayments/{installment_number}/pay", response_model=LoanPublic
)
async def repay_installment(
    loan_id: uuid.UUID,
    installment_number: int,
    request: Request,
    actor: Applicant,
    session: AsyncSession = Depends(get_db),
) -> LoanPublic:
    loan = await loans.repay_installment(
        session,
        actor=actor,
        loan_id=loan_id,
        installment_number=installment_number,
        ip_address=client_ip(request),
    )
    return LoanPublic.model_validate(loan)


@router.post("/{loan_id}/cancel", response_model=LoanPublic)
async def cancel_loan(
    loan_id: uuid.UUID,
    request: Request,
    actor: Applicant,
    session: AsyncSession = Depends(get_db),
) -> LoanPublic:
    loan = await loans.cancel_loan(
        session,
        actor=actor,
        loan_id=loan_id,
        ip_address=client_ip(request),
    )
    return LoanPublic.model_validate(loan)
