"""Service requests, cards, term deposits, bills, and scheduled transfers."""

from __future__ import annotations

import uuid
from datetime import datetime
from typing import Annotated

from fastapi import APIRouter, Depends, Query, Request
from sqlalchemy import func, or_, select
from sqlalchemy.ext.asyncio import AsyncSession
from sqlalchemy.orm import joinedload

from app.api.deps import get_ready_user, require_roles
from app.core.errors import AppError
from app.db.session import get_db
from app.models import (
    BankAccount,
    BillPayment,
    Card,
    FixedDeposit,
    RecurringDeposit,
    ScheduledTransfer,
    ScheduledTransferStatus,
    ServiceRequest,
    ServiceRequestStatus,
    ServiceRequestType,
    Transaction,
    User,
    UserRole,
)
from app.schemas.common import Page
from app.schemas.services import (
    AccountActionRequest,
    BillPaymentCreate,
    BillPaymentPublic,
    CardPublic,
    CardRequestCreate,
    CardStateRequest,
    FixedDepositCreate,
    FixedDepositPublic,
    RecurringDepositCreate,
    RecurringDepositPublic,
    RequestDecision,
    RequestEscalation,
    ScheduledTransferCreate,
    ScheduledTransferPublic,
    ServiceRequestCreate,
    ServiceRequestPublic,
)
from app.schemas.transaction import TransactionPublic
from app.services import ledger
from app.services import requests as request_service
from app.services.audit import client_ip, log_action

router = APIRouter()

ConsumerOnly = Annotated[User, Depends(require_roles(UserRole.CONSUMER))]
Officer = Annotated[
    User, Depends(require_roles(UserRole.ADMIN, UserRole.MANAGER, UserRole.STAFF))
]


def _scope_clause(actor: User, column):  # type: ignore[no-untyped-def]
    """Role and branch scope over any consumer_id column."""

    if actor.role == UserRole.ADMIN:
        return None
    if actor.role in {UserRole.MANAGER, UserRole.STAFF}:
        scope = select(User.id).where(User.role == UserRole.CONSUMER)
        if actor.branch_id is not None:
            scope = scope.where(User.branch_id == actor.branch_id)
        return column.in_(scope)
    return column == actor.id


# ---------------------------------------------------------------------------
# Service requests
# ---------------------------------------------------------------------------
@router.get("/requests", response_model=Page[ServiceRequestPublic])
async def list_requests(
    actor: User = Depends(get_ready_user),
    session: AsyncSession = Depends(get_db),
    page: int = Query(default=1, ge=1),
    page_size: int = Query(default=25, ge=1, le=100),
    status: ServiceRequestStatus | None = Query(default=None),
    request_type: ServiceRequestType | None = Query(default=None),
    escalated: bool | None = Query(default=None),
    q: str | None = Query(default=None, max_length=64),
) -> Page[ServiceRequestPublic]:
    filters = []
    clause = request_service.request_visibility_clause(actor)
    if clause is not None:
        filters.append(clause)
    if status is not None:
        filters.append(ServiceRequest.status == status)
    if request_type is not None:
        filters.append(ServiceRequest.request_type == request_type)
    if escalated is not None:
        filters.append(ServiceRequest.escalated.is_(escalated))
    if q:
        filters.append(ServiceRequest.reference_id.ilike(f"%{q.strip()}%"))

    total = await session.scalar(select(func.count(ServiceRequest.id)).where(*filters)) or 0
    rows = list(
        (
            await session.scalars(
                select(ServiceRequest)
                .options(*request_service.REQUEST_OPTIONS)
                .where(*filters)
                .order_by(ServiceRequest.created_at.desc())
                .offset((page - 1) * page_size)
                .limit(page_size)
            )
        ).all()
    )
    return Page.build(
        [ServiceRequestPublic.model_validate(row) for row in rows], total, page, page_size
    )


@router.get("/requests/{request_id}", response_model=ServiceRequestPublic)
async def get_request(
    request_id: uuid.UUID,
    actor: User = Depends(get_ready_user),
    session: AsyncSession = Depends(get_db),
) -> ServiceRequestPublic:
    request = await request_service.load_request(session, request_id)
    clause = request_service.request_visibility_clause(actor)
    if clause is not None:
        visible = await session.scalar(
            select(ServiceRequest.id).where(ServiceRequest.id == request.id, clause)
        )
        if visible is None:
            raise AppError(403, "FORBIDDEN", "You cannot view this request.")
    return ServiceRequestPublic.model_validate(request)


@router.post("/requests/account-action", response_model=ServiceRequestPublic, status_code=201)
async def create_account_request(
    payload: AccountActionRequest,
    request: Request,
    actor: ConsumerOnly,
    session: AsyncSession = Depends(get_db),
) -> ServiceRequestPublic:
    created = await request_service.request_account_action(
        session,
        actor=actor,
        account_id=payload.account_id,
        request_type=ServiceRequestType(payload.request_type),
        description=payload.description,
        ip_address=client_ip(request),
    )
    return ServiceRequestPublic.model_validate(created)


@router.post("/requests/cards", response_model=ServiceRequestPublic, status_code=201)
async def create_card_request(
    payload: CardRequestCreate,
    request: Request,
    actor: ConsumerOnly,
    session: AsyncSession = Depends(get_db),
) -> ServiceRequestPublic:
    created = await request_service.request_card(
        session,
        actor=actor,
        card_type=payload.card_type,
        account_id=payload.account_id,
        ip_address=client_ip(request),
    )
    return ServiceRequestPublic.model_validate(created)


@router.post(
    "/requests/cards/{card_id}/state",
    response_model=ServiceRequestPublic,
    status_code=201,
)
async def create_card_state_request(
    card_id: uuid.UUID,
    payload: CardStateRequest,
    request: Request,
    actor: ConsumerOnly,
    session: AsyncSession = Depends(get_db),
) -> ServiceRequestPublic:
    created = await request_service.request_card_state(
        session,
        actor=actor,
        card_id=card_id,
        block=payload.block,
        ip_address=client_ip(request),
    )
    return ServiceRequestPublic.model_validate(created)


@router.post("/requests/bills", response_model=ServiceRequestPublic, status_code=201)
async def create_bill_request(
    payload: BillPaymentCreate,
    request: Request,
    actor: ConsumerOnly,
    session: AsyncSession = Depends(get_db),
) -> ServiceRequestPublic:
    created = await request_service.request_bill_payment(
        session,
        actor=actor,
        account_id=payload.account_id,
        biller_name=payload.biller_name,
        bill_type=payload.bill_type,
        amount=payload.amount,
        ip_address=client_ip(request),
    )
    return ServiceRequestPublic.model_validate(created)


@router.post(
    "/requests/fixed-deposits", response_model=ServiceRequestPublic, status_code=201
)
async def create_fixed_deposit_request(
    payload: FixedDepositCreate,
    request: Request,
    actor: ConsumerOnly,
    session: AsyncSession = Depends(get_db),
) -> ServiceRequestPublic:
    created = await request_service.request_fixed_deposit(
        session,
        actor=actor,
        account_id=payload.account_id,
        principal=payload.principal_amount,
        duration_months=payload.duration_months,
        ip_address=client_ip(request),
    )
    return ServiceRequestPublic.model_validate(created)


@router.post(
    "/requests/recurring-deposits", response_model=ServiceRequestPublic, status_code=201
)
async def create_recurring_deposit_request(
    payload: RecurringDepositCreate,
    request: Request,
    actor: ConsumerOnly,
    session: AsyncSession = Depends(get_db),
) -> ServiceRequestPublic:
    created = await request_service.request_recurring_deposit(
        session,
        actor=actor,
        account_id=payload.account_id,
        monthly_amount=payload.monthly_amount,
        duration_months=payload.duration_months,
        ip_address=client_ip(request),
    )
    return ServiceRequestPublic.model_validate(created)


@router.post("/requests/general", response_model=ServiceRequestPublic, status_code=201)
async def create_general_request(
    payload: ServiceRequestCreate,
    request: Request,
    actor: ConsumerOnly,
    session: AsyncSession = Depends(get_db),
) -> ServiceRequestPublic:
    created = await request_service.request_service(
        session,
        actor=actor,
        description=payload.description.strip(),
        account_id=payload.account_id,
        ip_address=client_ip(request),
    )
    return ServiceRequestPublic.model_validate(created)


@router.post("/requests/{request_id}/decision", response_model=ServiceRequestPublic)
async def decide_request(
    request_id: uuid.UUID,
    payload: RequestDecision,
    request: Request,
    actor: Officer,
    session: AsyncSession = Depends(get_db),
) -> ServiceRequestPublic:
    decided = await request_service.decide_request(
        session,
        actor=actor,
        request_id=request_id,
        action=payload.action,
        note=payload.note,
        ip_address=client_ip(request),
    )
    return ServiceRequestPublic.model_validate(decided)


@router.post("/requests/{request_id}/escalate", response_model=ServiceRequestPublic)
async def escalate_request(
    request_id: uuid.UUID,
    payload: RequestEscalation,
    request: Request,
    actor: Officer,
    session: AsyncSession = Depends(get_db),
) -> ServiceRequestPublic:
    escalated = await request_service.escalate_request(
        session,
        actor=actor,
        request_id=request_id,
        note=payload.note,
        ip_address=client_ip(request),
    )
    return ServiceRequestPublic.model_validate(escalated)


@router.post("/requests/{request_id}/cancel", response_model=ServiceRequestPublic)
async def cancel_request(
    request_id: uuid.UUID,
    request: Request,
    actor: ConsumerOnly,
    session: AsyncSession = Depends(get_db),
) -> ServiceRequestPublic:
    cancelled = await request_service.cancel_request(
        session,
        actor=actor,
        request_id=request_id,
        ip_address=client_ip(request),
    )
    return ServiceRequestPublic.model_validate(cancelled)


# ---------------------------------------------------------------------------
# Cards
# ---------------------------------------------------------------------------
@router.get("/cards", response_model=Page[CardPublic])
async def list_cards(
    actor: User = Depends(get_ready_user),
    session: AsyncSession = Depends(get_db),
    page: int = Query(default=1, ge=1),
    page_size: int = Query(default=25, ge=1, le=100),
) -> Page[CardPublic]:
    clause = _scope_clause(actor, Card.consumer_id)
    filters = [] if clause is None else [clause]
    total = await session.scalar(select(func.count(Card.id)).where(*filters)) or 0
    rows = list(
        (
            await session.scalars(
                select(Card)
                .options(joinedload(Card.consumer), joinedload(Card.account))
                .where(*filters)
                .order_by(Card.issued_at.desc())
                .offset((page - 1) * page_size)
                .limit(page_size)
            )
        ).all()
    )
    return Page.build([CardPublic.model_validate(row) for row in rows], total, page, page_size)


@router.get("/cards/{card_id}/activity", response_model=Page[TransactionPublic])
async def card_activity(
    card_id: uuid.UUID,
    actor: User = Depends(get_ready_user),
    session: AsyncSession = Depends(get_db),
    page: int = Query(default=1, ge=1),
    page_size: int = Query(default=20, ge=1, le=100),
) -> Page[TransactionPublic]:
    card = await session.get(Card, card_id)
    if card is None:
        raise AppError(404, "CARD_NOT_FOUND", "Card was not found.")
    if actor.role == UserRole.CONSUMER and card.consumer_id != actor.id:
        raise AppError(403, "FORBIDDEN", "You can only view your own card activity.")
    filters = [
        or_(
            Transaction.from_account_id == card.account_id,
            Transaction.to_account_id == card.account_id,
        )
    ]
    total = await session.scalar(select(func.count(Transaction.id)).where(*filters)) or 0
    rows = list(
        (
            await session.scalars(
                select(Transaction)
                .options(*ledger.TRANSACTION_OPTIONS)
                .where(*filters)
                .order_by(Transaction.created_at.desc())
                .offset((page - 1) * page_size)
                .limit(page_size)
            )
        ).all()
    )
    return Page.build(
        [TransactionPublic.model_validate(row) for row in rows], total, page, page_size
    )


# ---------------------------------------------------------------------------
# Term deposits
# ---------------------------------------------------------------------------
@router.get("/deposits/fixed", response_model=Page[FixedDepositPublic])
async def list_fixed_deposits(
    actor: User = Depends(get_ready_user),
    session: AsyncSession = Depends(get_db),
    page: int = Query(default=1, ge=1),
    page_size: int = Query(default=25, ge=1, le=100),
) -> Page[FixedDepositPublic]:
    clause = _scope_clause(actor, FixedDeposit.consumer_id)
    filters = [] if clause is None else [clause]
    total = await session.scalar(select(func.count(FixedDeposit.id)).where(*filters)) or 0
    rows = list(
        (
            await session.scalars(
                select(FixedDeposit)
                .options(joinedload(FixedDeposit.consumer), joinedload(FixedDeposit.account))
                .where(*filters)
                .order_by(FixedDeposit.created_at.desc())
                .offset((page - 1) * page_size)
                .limit(page_size)
            )
        ).all()
    )
    return Page.build(
        [FixedDepositPublic.model_validate(row) for row in rows], total, page, page_size
    )


@router.get("/deposits/recurring", response_model=Page[RecurringDepositPublic])
async def list_recurring_deposits(
    actor: User = Depends(get_ready_user),
    session: AsyncSession = Depends(get_db),
    page: int = Query(default=1, ge=1),
    page_size: int = Query(default=25, ge=1, le=100),
) -> Page[RecurringDepositPublic]:
    clause = _scope_clause(actor, RecurringDeposit.consumer_id)
    filters = [] if clause is None else [clause]
    total = (
        await session.scalar(select(func.count(RecurringDeposit.id)).where(*filters)) or 0
    )
    rows = list(
        (
            await session.scalars(
                select(RecurringDeposit)
                .options(
                    joinedload(RecurringDeposit.consumer),
                    joinedload(RecurringDeposit.account),
                )
                .where(*filters)
                .order_by(RecurringDeposit.created_at.desc())
                .offset((page - 1) * page_size)
                .limit(page_size)
            )
        ).all()
    )
    return Page.build(
        [RecurringDepositPublic.model_validate(row) for row in rows], total, page, page_size
    )


@router.post("/deposits/recurring/{deposit_id}/installment", response_model=RecurringDepositPublic)
async def pay_recurring_installment(
    deposit_id: uuid.UUID,
    request: Request,
    actor: ConsumerOnly,
    session: AsyncSession = Depends(get_db),
) -> RecurringDepositPublic:
    deposit = await request_service.collect_recurring_installment(
        session, actor=actor, deposit_id=deposit_id, ip_address=client_ip(request)
    )
    await session.refresh(deposit)
    return RecurringDepositPublic.model_validate(deposit)


@router.post("/deposits/settle", response_model=list[str])
async def settle_deposits(
    request: Request,
    actor: Officer,
    session: AsyncSession = Depends(get_db),
) -> list[str]:
    return await request_service.settle_matured_deposits(
        session, actor=actor, ip_address=client_ip(request)
    )


# ---------------------------------------------------------------------------
# Bills
# ---------------------------------------------------------------------------
@router.get("/bills", response_model=Page[BillPaymentPublic])
async def list_bills(
    actor: User = Depends(get_ready_user),
    session: AsyncSession = Depends(get_db),
    page: int = Query(default=1, ge=1),
    page_size: int = Query(default=25, ge=1, le=100),
) -> Page[BillPaymentPublic]:
    clause = _scope_clause(actor, BillPayment.consumer_id)
    filters = [] if clause is None else [clause]
    total = await session.scalar(select(func.count(BillPayment.id)).where(*filters)) or 0
    rows = list(
        (
            await session.scalars(
                select(BillPayment)
                .options(joinedload(BillPayment.consumer), joinedload(BillPayment.account))
                .where(*filters)
                .order_by(BillPayment.created_at.desc())
                .offset((page - 1) * page_size)
                .limit(page_size)
            )
        ).all()
    )
    return Page.build(
        [BillPaymentPublic.model_validate(row) for row in rows], total, page, page_size
    )


# ---------------------------------------------------------------------------
# Scheduled transfers
# ---------------------------------------------------------------------------
@router.get("/scheduled-transfers", response_model=Page[ScheduledTransferPublic])
async def list_scheduled_transfers(
    actor: User = Depends(get_ready_user),
    session: AsyncSession = Depends(get_db),
    page: int = Query(default=1, ge=1),
    page_size: int = Query(default=25, ge=1, le=100),
) -> Page[ScheduledTransferPublic]:
    clause = _scope_clause(actor, ScheduledTransfer.consumer_id)
    filters = [] if clause is None else [clause]
    total = (
        await session.scalar(select(func.count(ScheduledTransfer.id)).where(*filters)) or 0
    )
    rows = list(
        (
            await session.scalars(
                select(ScheduledTransfer)
                .options(
                    joinedload(ScheduledTransfer.sender_account),
                    joinedload(ScheduledTransfer.receiver_account),
                )
                .where(*filters)
                .order_by(ScheduledTransfer.scheduled_at.desc())
                .offset((page - 1) * page_size)
                .limit(page_size)
            )
        ).all()
    )
    return Page.build(
        [ScheduledTransferPublic.model_validate(row) for row in rows], total, page, page_size
    )


@router.post("/scheduled-transfers", response_model=ScheduledTransferPublic, status_code=201)
async def create_scheduled_transfer(
    payload: ScheduledTransferCreate,
    request: Request,
    actor: ConsumerOnly,
    session: AsyncSession = Depends(get_db),
) -> ScheduledTransferPublic:
    sender = await session.get(BankAccount, payload.sender_account_id)
    receiver = await session.get(BankAccount, payload.receiver_account_id)
    if sender is None or sender.user_id != actor.id:
        raise AppError(403, "FORBIDDEN", "You can only schedule transfers from your own accounts.")
    if receiver is None:
        raise AppError(404, "ACCOUNT_NOT_FOUND", "The receiver account was not found.")
    if payload.scheduled_at <= datetime.now(payload.scheduled_at.tzinfo):
        raise AppError(400, "SCHEDULE_IN_PAST", "Choose a future date and time.")

    schedule = ScheduledTransfer(
        reference_id=request_service.generate_request_reference().replace("REQ", "SCH"),
        consumer_id=actor.id,
        sender_account_id=sender.id,
        receiver_account_id=receiver.id,
        amount=payload.amount,
        description=payload.description,
        scheduled_at=payload.scheduled_at,
        frequency=payload.frequency,
        status=ScheduledTransferStatus.SCHEDULED,
    )
    session.add(schedule)
    await session.flush()
    await log_action(
        session,
        actor_id=actor.id,
        action="SCHEDULED_TRANSFER_CREATED",
        target_type="scheduled_transfer",
        target_id=str(schedule.id),
        metadata={
            "reference_id": schedule.reference_id,
            "amount": format(schedule.amount, "f"),
            "frequency": schedule.frequency.value,
        },
        ip_address=client_ip(request),
    )
    await session.commit()
    return ScheduledTransferPublic.model_validate(schedule)


@router.post("/scheduled-transfers/{schedule_id}/cancel", response_model=ScheduledTransferPublic)
async def cancel_scheduled_transfer(
    schedule_id: uuid.UUID,
    request: Request,
    actor: ConsumerOnly,
    session: AsyncSession = Depends(get_db),
) -> ScheduledTransferPublic:
    schedule = await session.get(ScheduledTransfer, schedule_id)
    if schedule is None or schedule.consumer_id != actor.id:
        raise AppError(404, "SCHEDULE_NOT_FOUND", "Scheduled transfer was not found.")
    if schedule.status != ScheduledTransferStatus.SCHEDULED:
        raise AppError(409, "SCHEDULE_NOT_ACTIVE", "This schedule is not active.")
    schedule.status = ScheduledTransferStatus.CANCELLED
    await log_action(
        session,
        actor_id=actor.id,
        action="SCHEDULED_TRANSFER_CANCELLED",
        target_type="scheduled_transfer",
        target_id=str(schedule.id),
        metadata={"reference_id": schedule.reference_id},
        ip_address=client_ip(request),
    )
    await session.commit()
    return ScheduledTransferPublic.model_validate(schedule)


@router.post("/scheduled-transfers/run", response_model=list[str])
async def run_scheduled_transfers(
    request: Request,
    actor: Officer,
    session: AsyncSession = Depends(get_db),
) -> list[str]:
    return await request_service.run_due_scheduled_transfers(
        session, actor=actor, ip_address=client_ip(request)
    )
