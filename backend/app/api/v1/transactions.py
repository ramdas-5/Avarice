"""Transaction and approval endpoints."""

from __future__ import annotations

import uuid
from datetime import datetime
from typing import Annotated

from fastapi import APIRouter, Depends, Query, Request
from sqlalchemy import func, or_, select
from sqlalchemy.ext.asyncio import AsyncSession

from app.api.deps import get_ready_user, require_roles
from app.core.errors import AppError
from app.db.session import get_db
from app.models import (
    Transaction,
    TransactionStatus,
    TransactionType,
    User,
    UserRole,
)
from app.schemas.common import Page
from app.schemas.transaction import (
    DepositRequest,
    RejectRequest,
    ReversalRequest,
    TransactionPublic,
    TransferRequest,
    WithdrawalRequest,
)
from app.services import ledger
from app.services.audit import client_ip

router = APIRouter()

Teller = Annotated[
    User, Depends(require_roles(UserRole.ADMIN, UserRole.MANAGER, UserRole.STAFF))
]
Approver = Annotated[
    User, Depends(require_roles(UserRole.ADMIN, UserRole.MANAGER, UserRole.STAFF))
]
ConsumerOnly = Annotated[User, Depends(require_roles(UserRole.CONSUMER))]


@router.get("", response_model=Page[TransactionPublic])
async def list_transactions(
    actor: User = Depends(get_ready_user),
    session: AsyncSession = Depends(get_db),
    page: int = Query(default=1, ge=1),
    page_size: int = Query(default=25, ge=1, le=100),
    type: TransactionType | None = Query(default=None),
    status: TransactionStatus | None = Query(default=None),
    account_id: uuid.UUID | None = Query(default=None),
    date_from: datetime | None = Query(default=None),
    date_to: datetime | None = Query(default=None),
    q: str | None = Query(default=None, max_length=64),
) -> Page[TransactionPublic]:
    filters = []
    clause = ledger.transaction_visibility_clause(actor)
    if clause is not None:
        filters.append(clause)
    if type is not None:
        filters.append(Transaction.type == type)
    if status is not None:
        filters.append(Transaction.status == status)
    if account_id is not None:
        filters.append(
            or_(
                Transaction.from_account_id == account_id,
                Transaction.to_account_id == account_id,
            )
        )
    if date_from is not None:
        filters.append(Transaction.created_at >= date_from)
    if date_to is not None:
        filters.append(Transaction.created_at <= date_to)
    if q:
        filters.append(Transaction.reference_id.ilike(f"%{q.strip()}%"))

    # Count only the rows, not a subquery that selects every column plus the
    # joined relations. This lets the planner use index-only scans.
    total = (
        await session.scalar(
            select(func.count(Transaction.id)).where(*filters)
        )
        or 0
    )
    stmt = select(Transaction).options(*ledger.TRANSACTION_OPTIONS).where(*filters)
    rows = list(
        (
            await session.scalars(
                stmt.order_by(Transaction.created_at.desc())
                .offset((page - 1) * page_size)
                .limit(page_size)
            )
        ).all()
    )
    return Page.build(
        [TransactionPublic.model_validate(row) for row in rows],
        total,
        page,
        page_size,
    )


@router.get("/{transaction_id}", response_model=TransactionPublic)
async def get_transaction(
    transaction_id: uuid.UUID,
    actor: User = Depends(get_ready_user),
    session: AsyncSession = Depends(get_db),
) -> TransactionPublic:
    stmt = (
        select(Transaction)
        .where(Transaction.id == transaction_id)
        .options(*ledger.TRANSACTION_OPTIONS)
    )
    clause = ledger.transaction_visibility_clause(actor)
    if clause is not None:
        stmt = stmt.where(clause)
    transaction = await session.scalar(stmt)
    if transaction is None:
        raise AppError(404, "TRANSACTION_NOT_FOUND", "Transaction was not found.")
    return TransactionPublic.model_validate(transaction)


@router.post("/requests/deposit", response_model=TransactionPublic, status_code=201)
async def request_deposit(
    payload: DepositRequest,
    request: Request,
    actor: ConsumerOnly,
    session: AsyncSession = Depends(get_db),
) -> TransactionPublic:
    """Submit a cash deposit request. Staff or a manager must approve it."""

    transaction = await ledger.create_cash_request(
        session,
        actor=actor,
        transaction_type=TransactionType.DEPOSIT,
        account_id=payload.account_id,
        amount=payload.amount,
        description=payload.description,
        idempotency_key=payload.idempotency_key,
        ip_address=client_ip(request),
    )
    return TransactionPublic.model_validate(transaction)


@router.post("/requests/withdrawal", response_model=TransactionPublic, status_code=201)
async def request_withdrawal(
    payload: WithdrawalRequest,
    request: Request,
    actor: ConsumerOnly,
    session: AsyncSession = Depends(get_db),
) -> TransactionPublic:
    """Submit a cash withdrawal request. Staff or a manager must approve it."""

    transaction = await ledger.create_cash_request(
        session,
        actor=actor,
        transaction_type=TransactionType.WITHDRAWAL,
        account_id=payload.account_id,
        amount=payload.amount,
        description=payload.description,
        idempotency_key=payload.idempotency_key,
        ip_address=client_ip(request),
    )
    return TransactionPublic.model_validate(transaction)


@router.post("/deposit", response_model=TransactionPublic, status_code=201)
async def deposit(
    payload: DepositRequest,
    request: Request,
    actor: Teller,
    session: AsyncSession = Depends(get_db),
) -> TransactionPublic:
    transaction = await ledger.create_deposit(
        session,
        actor=actor,
        account_id=payload.account_id,
        amount=payload.amount,
        description=payload.description,
        idempotency_key=payload.idempotency_key,
        ip_address=client_ip(request),
    )
    return TransactionPublic.model_validate(transaction)


@router.post("/withdraw", response_model=TransactionPublic, status_code=201)
async def withdraw(
    payload: WithdrawalRequest,
    request: Request,
    actor: Teller,
    session: AsyncSession = Depends(get_db),
) -> TransactionPublic:
    transaction = await ledger.create_withdrawal(
        session,
        actor=actor,
        account_id=payload.account_id,
        amount=payload.amount,
        description=payload.description,
        idempotency_key=payload.idempotency_key,
        ip_address=client_ip(request),
    )
    return TransactionPublic.model_validate(transaction)


@router.post("/transfer", response_model=TransactionPublic, status_code=201)
async def transfer(
    payload: TransferRequest,
    request: Request,
    actor: User = Depends(get_ready_user),
    session: AsyncSession = Depends(get_db),
) -> TransactionPublic:
    transaction = await ledger.create_transfer(
        session,
        actor=actor,
        from_account_id=payload.from_account_id,
        to_account_id=payload.to_account_id,
        amount=payload.amount,
        description=payload.description,
        idempotency_key=payload.idempotency_key,
        ip_address=client_ip(request),
    )
    return TransactionPublic.model_validate(transaction)


@router.post("/{transaction_id}/approve", response_model=TransactionPublic)
async def approve(
    transaction_id: uuid.UUID,
    request: Request,
    actor: Approver,
    session: AsyncSession = Depends(get_db),
) -> TransactionPublic:
    transaction = await ledger.approve_transaction(
        session,
        actor=actor,
        transaction_id=transaction_id,
        ip_address=client_ip(request),
    )
    return TransactionPublic.model_validate(transaction)


@router.post("/{transaction_id}/reject", response_model=TransactionPublic)
async def reject(
    transaction_id: uuid.UUID,
    payload: RejectRequest,
    request: Request,
    actor: Approver,
    session: AsyncSession = Depends(get_db),
) -> TransactionPublic:
    transaction = await ledger.reject_transaction(
        session,
        actor=actor,
        transaction_id=transaction_id,
        reason=payload.reason,
        ip_address=client_ip(request),
    )
    return TransactionPublic.model_validate(transaction)


@router.post("/{transaction_id}/reverse", response_model=TransactionPublic)
async def reverse(
    transaction_id: uuid.UUID,
    payload: ReversalRequest,
    request: Request,
    actor: Approver,
    session: AsyncSession = Depends(get_db),
) -> TransactionPublic:
    transaction = await ledger.reverse_transaction(
        session,
        actor=actor,
        transaction_id=transaction_id,
        reason=payload.reason,
        idempotency_key=payload.idempotency_key,
        ip_address=client_ip(request),
    )
    return TransactionPublic.model_validate(transaction)
