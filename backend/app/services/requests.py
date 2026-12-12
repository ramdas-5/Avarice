"""Consumer service-request engine: submission, decision, cancellation.

One workflow covers every consumer request that needs an officer decision:

* account freeze, unfreeze, and closure
* debit/credit card issuance, card block and unblock
* bill payments
* fixed and recurring deposits
* free-form banking service requests

Rules enforced here (not just in the SPA):

* only consumers submit; only KYC-verified consumers submit financial products
* nobody decides their own request, administrators included
* a request is decided exactly once (row-locked before the check)
* the decider must be within the configured approval limit for that type
* money only moves at approval, through the immutable ledger
* every action writes a request-history row, an audit row, and a notification
"""

from __future__ import annotations

import secrets
import uuid
from datetime import UTC, date, datetime
from decimal import Decimal
from typing import Any

from sqlalchemy import select
from sqlalchemy.ext.asyncio import AsyncSession
from sqlalchemy.orm import joinedload, selectinload

from app.core.errors import AppError
from app.models import (
    AccountStatus,
    BankAccount,
    BillPayment,
    BillStatus,
    Card,
    CardStatus,
    CardType,
    FixedDeposit,
    KycStatus,
    RecurringDeposit,
    RequestAuthority,
    ScheduledTransfer,
    ScheduledTransferStatus,
    ServiceRequest,
    ServiceRequestHistory,
    ServiceRequestStatus,
    ServiceRequestType,
    TermDepositStatus,
    User,
    UserRole,
)
from app.services import cards as card_helpers
from app.services import deposits as deposit_helpers
from app.services import ledger
from app.services.audit import log_action
from app.services.bank_settings import get_bank_settings
from app.services.limits import authority_for
from app.services.notifications import notify

REQUEST_OPTIONS = (
    joinedload(ServiceRequest.consumer),
    joinedload(ServiceRequest.account),
    joinedload(ServiceRequest.reviewed_by),
    selectinload(ServiceRequest.history),
)

DECIDER_ROLES = {UserRole.ADMIN, UserRole.MANAGER, UserRole.STAFF}
PENDING_STATUSES = (ServiceRequestStatus.PENDING, ServiceRequestStatus.UNDER_REVIEW)

# Types that debit a consumer account when approved.
FINANCIAL_TYPES = {
    ServiceRequestType.FIXED_DEPOSIT,
    ServiceRequestType.RECURRING_DEPOSIT,
    ServiceRequestType.BILL_PAYMENT,
}

MIN_TERM_MONTHS = 6
MAX_TERM_MONTHS = 60


def _now() -> datetime:
    return datetime.now(UTC)


def generate_request_reference() -> str:
    stamp = _now().strftime("%Y%m%d%H%M%S")
    return f"REQ{stamp}{secrets.token_hex(3).upper()}"


def request_visibility_clause(actor: User):  # type: ignore[no-untyped-def]
    """Role and branch scope for request listings."""

    if actor.role == UserRole.ADMIN:
        return None
    if actor.role == UserRole.MANAGER and actor.branch_id is None:
        return ServiceRequest.consumer_id.in_(
            select(User.id).where(User.role == UserRole.CONSUMER)
        )
    if actor.role in {UserRole.MANAGER, UserRole.STAFF}:
        scope = select(User.id).where(User.role == UserRole.CONSUMER)
        if actor.branch_id is not None:
            scope = scope.where(User.branch_id == actor.branch_id)
        return ServiceRequest.consumer_id.in_(scope)
    return ServiceRequest.consumer_id == actor.id


async def load_request(
    session: AsyncSession, request_id: uuid.UUID, *, lock: bool = False
) -> ServiceRequest:
    stmt = (
        select(ServiceRequest)
        .where(ServiceRequest.id == request_id)
        .options(*REQUEST_OPTIONS)
        .execution_options(populate_existing=True)
    )
    if lock:
        stmt = stmt.with_for_update(of=ServiceRequest)
    request = await session.scalar(stmt)
    if request is None:
        raise AppError(404, "REQUEST_NOT_FOUND", "Request was not found.")
    return request


async def _assert_consumer(actor: User) -> None:
    if actor.role != UserRole.CONSUMER:
        raise AppError(403, "FORBIDDEN", "Only consumers can submit this request.")


async def _active_account(
    session: AsyncSession, *, actor: User, account_id: uuid.UUID
) -> BankAccount:
    account = await session.get(BankAccount, account_id)
    if account is None or account.user_id != actor.id:
        raise AppError(403, "FORBIDDEN", "You can only use your own account.")
    if account.status != AccountStatus.ACTIVE:
        raise AppError(409, "ACCOUNT_NOT_ACTIVE", "The selected account is not active.")
    return account


def _add_history(
    session: AsyncSession,
    request: ServiceRequest,
    *,
    action: str,
    actor_id: uuid.UUID | None,
    remarks: str | None = None,
) -> None:
    session.add(
        ServiceRequestHistory(
            request_id=request.id,
            action=action,
            performed_by_id=actor_id,
            remarks=remarks,
        )
    )


async def _persist(
    session: AsyncSession,
    *,
    actor: User,
    request: ServiceRequest,
    audit_action: str = "SERVICE_REQUEST_SUBMITTED",
    ip_address: str | None,
) -> ServiceRequest:
    session.add(request)
    await session.flush()
    _add_history(
        session, request, action="SUBMITTED", actor_id=actor.id, remarks=request.description
    )
    notify(
        session,
        user_id=actor.id,
        title="Request submitted",
        message=(
            f"{request.request_type.value.replace('_', ' ').title()} request "
            f"{request.reference_id} is pending review."
        ),
        category="REQUEST",
    )
    await log_action(
        session,
        actor_id=actor.id,
        action=audit_action,
        target_type="service_request",
        target_id=str(request.id),
        metadata={
            "reference_id": request.reference_id,
            "request_type": request.request_type.value,
            "amount": format(request.amount, "f") if request.amount is not None else None,
        },
        ip_address=ip_address,
    )
    await session.commit()
    return await load_request(session, request.id)


def _base_request(
    *,
    actor: User,
    request_type: ServiceRequestType,
    description: str,
    account_id: uuid.UUID | None,
    amount: Decimal | None,
    payload: dict[str, Any] | None = None,
) -> ServiceRequest:
    return ServiceRequest(
        reference_id=generate_request_reference(),
        consumer_id=actor.id,
        account_id=account_id,
        request_type=request_type,
        amount=amount,
        description=description,
        payload=payload or {},
        status=ServiceRequestStatus.PENDING,
    )


async def _assert_financial_allowed(session: AsyncSession, actor: User) -> None:
    if actor.kyc_status != KycStatus.VERIFIED:
        raise AppError(
            403,
            "KYC_REQUIRED",
            "Complete KYC verification before using financial products.",
        )
    settings = await get_bank_settings(session)
    if settings.system_frozen:
        raise AppError(
            423, "SYSTEM_FROZEN", "New financial activity is temporarily disabled."
        )


async def request_account_action(
    session: AsyncSession,
    *,
    actor: User,
    account_id: uuid.UUID,
    request_type: ServiceRequestType,
    description: str | None,
    ip_address: str | None,
) -> ServiceRequest:
    await _assert_consumer(actor)
    if request_type not in {
        ServiceRequestType.ACCOUNT_FREEZE,
        ServiceRequestType.ACCOUNT_UNFREEZE,
        ServiceRequestType.ACCOUNT_CLOSURE,
    }:
        raise AppError(400, "INVALID_REQUEST_TYPE", "Unsupported account request type.")

    account = await session.get(BankAccount, account_id)
    if account is None or account.user_id != actor.id:
        raise AppError(403, "FORBIDDEN", "You can only act on your own account.")
    if account.status == AccountStatus.CLOSED:
        raise AppError(409, "ACCOUNT_CLOSED", "This account is already closed.")
    if (
        request_type == ServiceRequestType.ACCOUNT_UNFREEZE
        and account.status != AccountStatus.FROZEN
    ):
        raise AppError(409, "ACCOUNT_NOT_FROZEN", "This account is not frozen.")
    if (
        request_type == ServiceRequestType.ACCOUNT_FREEZE
        and account.status != AccountStatus.ACTIVE
    ):
        raise AppError(409, "ACCOUNT_NOT_ACTIVE", "This account is not active.")

    pending = await session.scalar(
        select(ServiceRequest.id).where(
            ServiceRequest.account_id == account_id,
            ServiceRequest.request_type == request_type,
            ServiceRequest.status.in_(PENDING_STATUSES),
        )
    )
    if pending is not None:
        raise AppError(
            409, "REQUEST_ALREADY_PENDING", "An identical request is already pending."
        )

    request = _base_request(
        actor=actor,
        request_type=request_type,
        description=description
        or f"{request_type.value.replace('_', ' ').title()} for {account.account_number}",
        account_id=account.id,
        amount=None,
        payload={"account_number": account.account_number},
    )
    return await _persist(session, actor=actor, request=request, ip_address=ip_address)


async def request_card(
    session: AsyncSession,
    *,
    actor: User,
    card_type: CardType,
    account_id: uuid.UUID,
    ip_address: str | None,
) -> ServiceRequest:
    await _assert_consumer(actor)
    await _assert_financial_allowed(session, actor)
    account = await _active_account(session, actor=actor, account_id=account_id)

    request_type = (
        ServiceRequestType.DEBIT_CARD
        if card_type == CardType.DEBIT
        else ServiceRequestType.CREDIT_CARD
    )
    pending = await session.scalar(
        select(ServiceRequest.id).where(
            ServiceRequest.consumer_id == actor.id,
            ServiceRequest.request_type == request_type,
            ServiceRequest.status.in_(PENDING_STATUSES),
        )
    )
    if pending is not None:
        raise AppError(
            409, "REQUEST_ALREADY_PENDING", "A card request of this type is already pending."
        )

    request = _base_request(
        actor=actor,
        request_type=request_type,
        description=f"{card_type.value.title()} card request for {account.account_number}",
        account_id=account.id,
        amount=None,
        payload={
            "card_type": card_type.value,
            "account_id": str(account.id),
            "account_number": account.account_number,
        },
    )
    return await _persist(session, actor=actor, request=request, ip_address=ip_address)


async def request_card_state(
    session: AsyncSession,
    *,
    actor: User,
    card_id: uuid.UUID,
    block: bool,
    ip_address: str | None,
) -> ServiceRequest:
    await _assert_consumer(actor)
    card = await session.get(Card, card_id)
    if card is None or card.consumer_id != actor.id:
        raise AppError(403, "FORBIDDEN", "You can only manage your own cards.")

    if block and card.status != CardStatus.ACTIVE:
        raise AppError(409, "CARD_NOT_ACTIVE", "Only active cards can be blocked.")
    if not block and card.status != CardStatus.BLOCKED:
        raise AppError(409, "CARD_NOT_BLOCKED", "This card is not blocked.")

    request_type = (
        ServiceRequestType.CARD_BLOCK if block else ServiceRequestType.CARD_UNBLOCK
    )
    request = _base_request(
        actor=actor,
        request_type=request_type,
        description=(
            f"{'Block' if block else 'Unblock'} card {card.masked_card_number}"
        ),
        account_id=card.account_id,
        amount=None,
        payload={"card_id": str(card.id), "masked_card_number": card.masked_card_number},
    )
    return await _persist(session, actor=actor, request=request, ip_address=ip_address)


async def request_bill_payment(
    session: AsyncSession,
    *,
    actor: User,
    account_id: uuid.UUID,
    biller_name: str,
    bill_type: Any,
    amount: Decimal,
    ip_address: str | None,
) -> ServiceRequest:
    await _assert_consumer(actor)
    await _assert_financial_allowed(session, actor)
    account = await _active_account(session, actor=actor, account_id=account_id)
    if account.balance < amount:
        raise AppError(409, "INSUFFICIENT_FUNDS", "The account has insufficient funds.")

    bill = BillPayment(
        reference_id=generate_request_reference().replace("REQ", "BILL"),
        consumer_id=actor.id,
        account_id=account.id,
        biller_name=biller_name,
        bill_type=bill_type,
        amount=amount,
        status=BillStatus.PENDING,
    )
    session.add(bill)
    await session.flush()

    request = _base_request(
        actor=actor,
        request_type=ServiceRequestType.BILL_PAYMENT,
        description=f"{bill_type.value.title()} bill to {biller_name}",
        account_id=account.id,
        amount=amount,
        payload={
            "bill_id": str(bill.id),
            "bill_reference": bill.reference_id,
            "biller_name": biller_name,
            "bill_type": bill_type.value,
        },
    )
    saved = await _persist(session, actor=actor, request=request, ip_address=ip_address)
    bill.request_id = saved.id
    await session.commit()
    return saved


async def request_fixed_deposit(
    session: AsyncSession,
    *,
    actor: User,
    account_id: uuid.UUID,
    principal: Decimal,
    duration_months: int,
    ip_address: str | None,
) -> ServiceRequest:
    await _assert_consumer(actor)
    await _assert_financial_allowed(session, actor)
    if not MIN_TERM_MONTHS <= duration_months <= MAX_TERM_MONTHS:
        raise AppError(
            400,
            "TERM_OUT_OF_RANGE",
            f"Choose a term between {MIN_TERM_MONTHS} and {MAX_TERM_MONTHS} months.",
        )
    account = await _active_account(session, actor=actor, account_id=account_id)
    if account.balance < principal:
        raise AppError(409, "INSUFFICIENT_FUNDS", "The account has insufficient funds.")

    settings = await get_bank_settings(session)
    rate = deposit_helpers.term_deposit_rate(settings.interest_rate, duration_months)
    maturity_amount, _ = deposit_helpers.calculate_fixed_deposit_maturity(
        principal, rate, duration_months
    )

    deposit = FixedDeposit(
        reference_id=generate_request_reference().replace("REQ", "FD"),
        consumer_id=actor.id,
        account_id=account.id,
        principal_amount=principal,
        interest_rate=rate,
        duration_months=duration_months,
        maturity_amount=maturity_amount,
        maturity_date=deposit_helpers.add_months(date.today(), duration_months),
        status=TermDepositStatus.PENDING,
    )
    session.add(deposit)
    await session.flush()

    request = _base_request(
        actor=actor,
        request_type=ServiceRequestType.FIXED_DEPOSIT,
        description=f"Fixed deposit of {principal} for {duration_months} months",
        account_id=account.id,
        amount=principal,
        payload={
            "deposit_id": str(deposit.id),
            "deposit_reference": deposit.reference_id,
            "interest_rate": format(rate, "f"),
            "maturity_amount": format(maturity_amount, "f"),
        },
    )
    saved = await _persist(session, actor=actor, request=request, ip_address=ip_address)
    deposit.request_id = saved.id
    await session.commit()
    return saved


async def request_recurring_deposit(
    session: AsyncSession,
    *,
    actor: User,
    account_id: uuid.UUID,
    monthly_amount: Decimal,
    duration_months: int,
    ip_address: str | None,
) -> ServiceRequest:
    await _assert_consumer(actor)
    await _assert_financial_allowed(session, actor)
    if not MIN_TERM_MONTHS <= duration_months <= MAX_TERM_MONTHS:
        raise AppError(
            400,
            "TERM_OUT_OF_RANGE",
            f"Choose a term between {MIN_TERM_MONTHS} and {MAX_TERM_MONTHS} months.",
        )
    account = await _active_account(session, actor=actor, account_id=account_id)
    if account.balance < monthly_amount:
        raise AppError(409, "INSUFFICIENT_FUNDS", "The account has insufficient funds.")

    settings = await get_bank_settings(session)
    rate = deposit_helpers.term_deposit_rate(settings.interest_rate, duration_months)
    maturity_amount, _ = deposit_helpers.calculate_recurring_deposit_maturity(
        monthly_amount, rate, duration_months
    )

    deposit = RecurringDeposit(
        reference_id=generate_request_reference().replace("REQ", "RD"),
        consumer_id=actor.id,
        account_id=account.id,
        monthly_amount=monthly_amount,
        interest_rate=rate,
        duration_months=duration_months,
        maturity_amount=maturity_amount,
        installments_paid=0,
        status=TermDepositStatus.PENDING,
    )
    session.add(deposit)
    await session.flush()

    request = _base_request(
        actor=actor,
        request_type=ServiceRequestType.RECURRING_DEPOSIT,
        description=(
            f"Recurring deposit of {monthly_amount} monthly for {duration_months} months"
        ),
        account_id=account.id,
        amount=monthly_amount,
        payload={
            "deposit_id": str(deposit.id),
            "deposit_reference": deposit.reference_id,
            "interest_rate": format(rate, "f"),
            "maturity_amount": format(maturity_amount, "f"),
        },
    )
    saved = await _persist(session, actor=actor, request=request, ip_address=ip_address)
    deposit.request_id = saved.id
    await session.commit()
    return saved


async def request_service(
    session: AsyncSession,
    *,
    actor: User,
    description: str,
    account_id: uuid.UUID | None,
    ip_address: str | None,
) -> ServiceRequest:
    await _assert_consumer(actor)
    if account_id is not None:
        account = await session.get(BankAccount, account_id)
        if account is None or account.user_id != actor.id:
            raise AppError(403, "FORBIDDEN", "You can only reference your own account.")
    request = _base_request(
        actor=actor,
        request_type=ServiceRequestType.SERVICE_REQUEST,
        description=description,
        account_id=account_id,
        amount=None,
    )
    return await _persist(session, actor=actor, request=request, ip_address=ip_address)


async def _execute_effect(
    session: AsyncSession,
    *,
    actor: User,
    request: ServiceRequest,
    ip_address: str | None,
) -> dict[str, Any]:
    """Apply the approved request. Raises ``AppError`` when impossible."""

    consumer = request.consumer
    payload = dict(request.payload or {})
    extra: dict[str, Any] = {}

    if request.request_type in {
        ServiceRequestType.ACCOUNT_FREEZE,
        ServiceRequestType.ACCOUNT_UNFREEZE,
        ServiceRequestType.ACCOUNT_CLOSURE,
    }:
        account = await session.get(BankAccount, request.account_id) if request.account_id else None
        if account is None:
            raise AppError(404, "ACCOUNT_NOT_FOUND", "The account no longer exists.")
        if request.request_type == ServiceRequestType.ACCOUNT_FREEZE:
            if account.status != AccountStatus.ACTIVE:
                raise AppError(409, "ACCOUNT_NOT_ACTIVE", "The account is not active.")
            account.status = AccountStatus.FROZEN
        elif request.request_type == ServiceRequestType.ACCOUNT_UNFREEZE:
            if account.status != AccountStatus.FROZEN:
                raise AppError(409, "ACCOUNT_NOT_FROZEN", "The account is not frozen.")
            account.status = AccountStatus.ACTIVE
        else:
            if account.balance != Decimal("0.0000"):
                raise AppError(
                    409,
                    "BALANCE_NOT_ZERO",
                    "The account must have a zero balance before it can be closed.",
                )
            account.status = AccountStatus.CLOSED
        extra["account_status"] = account.status.value

    elif request.request_type in {
        ServiceRequestType.DEBIT_CARD,
        ServiceRequestType.CREDIT_CARD,
    }:
        account = await session.get(BankAccount, request.account_id) if request.account_id else None
        if account is None or account.user_id != request.consumer_id:
            raise AppError(409, "ACCOUNT_INVALID", "The funding account is no longer valid.")
        if account.status != AccountStatus.ACTIVE:
            raise AppError(409, "ACCOUNT_NOT_ACTIVE", "The funding account is not active.")
        card_type = CardType(payload.get("card_type", CardType.DEBIT.value))
        card = Card(
            consumer_id=request.consumer_id,
            account_id=account.id,
            card_type=card_type,
            masked_card_number=card_helpers.mask_card_number(),
            expiry_date=card_helpers.card_expiry(),
            status=CardStatus.ACTIVE,
        )
        session.add(card)
        await session.flush()
        payload["card_id"] = str(card.id)
        request.payload = payload
        extra["card_id"] = str(card.id)
        extra["masked_card_number"] = card.masked_card_number

    elif request.request_type in {
        ServiceRequestType.CARD_BLOCK,
        ServiceRequestType.CARD_UNBLOCK,
    }:
        card_id = payload.get("card_id")
        card = await session.get(Card, uuid.UUID(str(card_id))) if card_id else None
        if card is None or card.consumer_id != request.consumer_id:
            raise AppError(404, "CARD_NOT_FOUND", "The card no longer exists.")
        if request.request_type == ServiceRequestType.CARD_BLOCK:
            if card.status != CardStatus.ACTIVE:
                raise AppError(409, "CARD_NOT_ACTIVE", "Only active cards can be blocked.")
            card.status = CardStatus.BLOCKED
        else:
            if card.status != CardStatus.BLOCKED:
                raise AppError(409, "CARD_NOT_BLOCKED", "This card is not blocked.")
            card.status = CardStatus.ACTIVE
        extra["card_status"] = card.status.value

    elif request.request_type == ServiceRequestType.BILL_PAYMENT:
        bill_id = payload.get("bill_id")
        bill = await session.get(BillPayment, uuid.UUID(str(bill_id))) if bill_id else None
        if bill is None:
            raise AppError(404, "BILL_NOT_FOUND", "The bill payment no longer exists.")
        if bill.status != BillStatus.PENDING:
            raise AppError(409, "BILL_ALREADY_SETTLED", "This bill was already settled.")
        transaction = await ledger.post_debit(
            session,
            actor=actor,
            account_id=bill.account_id,
            amount=bill.amount,
            description=f"Bill payment {bill.biller_name} ({bill.reference_id})",
            idempotency_key=f"BILL-{bill.reference_id}",
            ip_address=ip_address,
        )
        bill.status = BillStatus.COMPLETED
        bill.transaction_id = transaction.id
        extra["transaction_reference"] = transaction.reference_id

    elif request.request_type == ServiceRequestType.FIXED_DEPOSIT:
        deposit_id = payload.get("deposit_id")
        deposit = (
            await session.get(FixedDeposit, uuid.UUID(str(deposit_id)))
            if deposit_id
            else None
        )
        if deposit is None or deposit.status != TermDepositStatus.PENDING:
            raise AppError(409, "DEPOSIT_NOT_PENDING", "This deposit is not awaiting funding.")
        transaction = await ledger.post_debit(
            session,
            actor=actor,
            account_id=deposit.account_id,
            amount=deposit.principal_amount,
            description=f"Fixed deposit funding ({deposit.reference_id})",
            idempotency_key=f"FD-{deposit.reference_id}",
            ip_address=ip_address,
        )
        deposit.status = TermDepositStatus.ACTIVE
        deposit.funding_transaction_id = transaction.id
        extra["transaction_reference"] = transaction.reference_id
        extra["maturity_amount"] = format(deposit.maturity_amount, "f")

    elif request.request_type == ServiceRequestType.RECURRING_DEPOSIT:
        deposit_id = payload.get("deposit_id")
        deposit = (
            await session.get(RecurringDeposit, uuid.UUID(str(deposit_id)))
            if deposit_id
            else None
        )
        if deposit is None or deposit.status != TermDepositStatus.PENDING:
            raise AppError(409, "DEPOSIT_NOT_PENDING", "This deposit is not awaiting funding.")
        transaction = await ledger.post_debit(
            session,
            actor=actor,
            account_id=deposit.account_id,
            amount=deposit.monthly_amount,
            description=f"Recurring deposit installment 1 ({deposit.reference_id})",
            idempotency_key=f"RD-{deposit.reference_id}-1",
            ip_address=ip_address,
        )
        deposit.status = TermDepositStatus.ACTIVE
        deposit.installments_paid = 1
        deposit.next_installment_date = deposit_helpers.add_months(date.today(), 1)
        extra["transaction_reference"] = transaction.reference_id

    elif request.request_type == ServiceRequestType.KYC_SUBMISSION:
        consumer.kyc_status = KycStatus.VERIFIED
        consumer.kyc_verified_at = _now()
        consumer.kyc_verified_by_id = actor.id
        extra["kyc_status"] = consumer.kyc_status.value

    return extra


async def decide_request(
    session: AsyncSession,
    *,
    actor: User,
    request_id: uuid.UUID,
    action: str,
    note: str | None,
    ip_address: str | None,
) -> ServiceRequest:
    if actor.role not in DECIDER_ROLES:
        raise AppError(403, "FORBIDDEN", "Your role cannot decide service requests.")

    request = await load_request(session, request_id, lock=True)
    if request.status not in PENDING_STATUSES:
        raise AppError(
            409,
            "REQUEST_NOT_PENDING",
            f"Only pending requests can be decided (current: {request.status.value}).",
        )
    if request.consumer_id == actor.id:
        raise AppError(
            403,
            "SEGREGATION_OF_DUTIES",
            "You cannot decide a request you submitted yourself.",
        )

    normalized = action.strip().upper()
    reason = (note or "").strip() or None

    if normalized == "REJECT":
        if len(note or "") < 3:
            raise AppError(
                422,
                "REJECTION_REASON_REQUIRED",
                "Provide a reason of at least 3 characters when rejecting a request.",
            )
        await _mark_children(session, request, rejected=True)
        request.status = ServiceRequestStatus.REJECTED
        request.reviewed_by_id = actor.id
        request.reviewed_at = _now()
        request.rejection_reason = reason
        _add_history(
            session, request, action="REJECTED", actor_id=actor.id, remarks=reason
        )
        notify(
            session,
            user_id=request.consumer_id,
            title="Request rejected",
            message=f"Request {request.reference_id} was rejected: {reason}",
            category="REQUEST",
        )
        await log_action(
            session,
            actor_id=actor.id,
            action="SERVICE_REQUEST_REJECTED",
            target_type="service_request",
            target_id=str(request.id),
            metadata={"reference_id": request.reference_id, "reason": reason},
            ip_address=ip_address,
        )
        await session.commit()
        return await load_request(session, request.id)

    if normalized != "APPROVE":
        raise AppError(400, "INVALID_ACTION", "Decision must be APPROVE or REJECT.")

    authority, limit = await authority_for(
        session, actor=actor, request_type=request.request_type, amount=request.amount
    )
    if authority == RequestAuthority.EXCEEDS_LIMIT:
        request.escalated = True
        if request.status == ServiceRequestStatus.PENDING:
            request.status = ServiceRequestStatus.UNDER_REVIEW
        _add_history(
            session,
            request,
            action="ESCALATED",
            actor_id=actor.id,
            remarks=(
                f"{actor.full_name} could not approve {request.amount} "
                f"within a limit of {limit}."
            ),
        )
        await log_action(
            session,
            actor_id=actor.id,
            action="SERVICE_REQUEST_ESCALATED",
            target_type="service_request",
            target_id=str(request.id),
            metadata={
                "reference_id": request.reference_id,
                "limit": format(limit, "f") if limit is not None else None,
            },
            ip_address=ip_address,
        )
        await session.commit()
        raise AppError(
            403,
            "APPROVAL_LIMIT_EXCEEDED",
            "This request is above your approval limit and was escalated.",
        )

    request.status = ServiceRequestStatus.PROCESSING
    try:
        extra = await _execute_effect(
            session, actor=actor, request=request, ip_address=ip_address
        )
    except AppError as error:
        request.status = ServiceRequestStatus.FAILED
        request.reviewed_by_id = actor.id
        request.reviewed_at = _now()
        request.officer_note = error.message
        _add_history(
            session, request, action="FAILED", actor_id=actor.id, remarks=error.message
        )
        notify(
            session,
            user_id=request.consumer_id,
            title="Request could not be completed",
            message=f"Request {request.reference_id} failed: {error.message}",
            category="REQUEST",
        )
        await log_action(
            session,
            actor_id=actor.id,
            action="SERVICE_REQUEST_FAILED",
            target_type="service_request",
            target_id=str(request.id),
            metadata={"reference_id": request.reference_id, "reason": error.message},
            ip_address=ip_address,
        )
        await session.commit()
        raise

    request.status = ServiceRequestStatus.COMPLETED
    request.reviewed_by_id = actor.id
    request.reviewed_at = _now()
    request.officer_note = reason
    request.escalated = False
    _add_history(
        session,
        request,
        action="APPROVED",
        actor_id=actor.id,
        remarks=reason or "Approved.",
    )
    notify(
        session,
        user_id=request.consumer_id,
        title="Request approved",
        message=f"Request {request.reference_id} was approved and completed.",
        category="REQUEST",
    )
    await log_action(
        session,
        actor_id=actor.id,
        action="SERVICE_REQUEST_APPROVED",
        target_type="service_request",
        target_id=str(request.id),
        metadata={
            "reference_id": request.reference_id,
            "request_type": request.request_type.value,
            "effects": extra,
        },
        ip_address=ip_address,
    )
    await session.commit()
    return await load_request(session, request.id)


async def escalate_request(
    session: AsyncSession,
    *,
    actor: User,
    request_id: uuid.UUID,
    note: str | None,
    ip_address: str | None,
) -> ServiceRequest:
    if actor.role not in DECIDER_ROLES:
        raise AppError(403, "FORBIDDEN", "Your role cannot escalate service requests.")
    request = await load_request(session, request_id, lock=True)
    if request.status not in PENDING_STATUSES:
        raise AppError(409, "REQUEST_NOT_PENDING", "Only pending requests can be escalated.")
    if request.consumer_id == actor.id:
        raise AppError(
            403, "SEGREGATION_OF_DUTIES", "You cannot escalate your own request."
        )

    request.escalated = True
    request.status = ServiceRequestStatus.UNDER_REVIEW
    _add_history(
        session,
        request,
        action="ESCALATED",
        actor_id=actor.id,
        remarks=(note or "").strip() or "Escalated to a senior officer.",
    )
    await log_action(
        session,
        actor_id=actor.id,
        action="SERVICE_REQUEST_ESCALATED",
        target_type="service_request",
        target_id=str(request.id),
        metadata={"reference_id": request.reference_id, "note": note},
        ip_address=ip_address,
    )
    await session.commit()
    return await load_request(session, request.id)


async def cancel_request(
    session: AsyncSession,
    *,
    actor: User,
    request_id: uuid.UUID,
    ip_address: str | None,
) -> ServiceRequest:
    request = await load_request(session, request_id, lock=True)
    if request.consumer_id != actor.id:
        raise AppError(403, "FORBIDDEN", "You can only cancel your own request.")
    if request.status not in PENDING_STATUSES:
        raise AppError(
            409, "REQUEST_NOT_PENDING", "Only pending requests can be cancelled."
        )

    await _mark_children(session, request, rejected=False)
    request.status = ServiceRequestStatus.CANCELLED
    _add_history(
        session, request, action="CANCELLED", actor_id=actor.id, remarks="Withdrawn by consumer."
    )
    await log_action(
        session,
        actor_id=actor.id,
        action="SERVICE_REQUEST_CANCELLED",
        target_type="service_request",
        target_id=str(request.id),
        metadata={"reference_id": request.reference_id},
        ip_address=ip_address,
    )
    await session.commit()
    return await load_request(session, request.id)


async def _mark_children(
    session: AsyncSession, request: ServiceRequest, *, rejected: bool
) -> None:
    """Close any product row created with the request and not yet funded."""

    payload = dict(request.payload or {})
    if request.request_type == ServiceRequestType.BILL_PAYMENT:
        bill_id = payload.get("bill_id")
        bill = await session.get(BillPayment, uuid.UUID(str(bill_id))) if bill_id else None
        if bill is not None and bill.status == BillStatus.PENDING:
            bill.status = BillStatus.REJECTED if rejected else BillStatus.CANCELLED
    elif request.request_type == ServiceRequestType.FIXED_DEPOSIT:
        deposit_id = payload.get("deposit_id")
        deposit = (
            await session.get(FixedDeposit, uuid.UUID(str(deposit_id)))
            if deposit_id
            else None
        )
        if deposit is not None and deposit.status == TermDepositStatus.PENDING:
            deposit.status = (
                TermDepositStatus.REJECTED if rejected else TermDepositStatus.CANCELLED
            )
    elif request.request_type == ServiceRequestType.RECURRING_DEPOSIT:
        deposit_id = payload.get("deposit_id")
        deposit = (
            await session.get(RecurringDeposit, uuid.UUID(str(deposit_id)))
            if deposit_id
            else None
        )
        if deposit is not None and deposit.status == TermDepositStatus.PENDING:
            deposit.status = (
                TermDepositStatus.REJECTED if rejected else TermDepositStatus.CANCELLED
            )


async def collect_recurring_installment(
    session: AsyncSession,
    *,
    actor: User,
    deposit_id: uuid.UUID,
    ip_address: str | None,
) -> RecurringDeposit:
    if actor.role != UserRole.CONSUMER:
        raise AppError(403, "FORBIDDEN", "Only the owner can pay a recurring installment.")
    deposit = await session.get(RecurringDeposit, deposit_id)
    if deposit is None or deposit.consumer_id != actor.id:
        raise AppError(404, "DEPOSIT_NOT_FOUND", "Recurring deposit was not found.")
    if deposit.status != TermDepositStatus.ACTIVE:
        raise AppError(409, "DEPOSIT_NOT_ACTIVE", "This deposit is not active.")
    if deposit.installments_paid >= deposit.duration_months:
        raise AppError(409, "DEPOSIT_COMPLETE", "All installments are already paid.")

    installment_number = deposit.installments_paid + 1
    await ledger.post_debit(
        session,
        actor=actor,
        account_id=deposit.account_id,
        amount=deposit.monthly_amount,
        description=f"Recurring deposit installment {installment_number} ({deposit.reference_id})",
        idempotency_key=f"RD-{deposit.reference_id}-{installment_number}",
        ip_address=ip_address,
    )
    deposit.installments_paid = installment_number
    deposit.next_installment_date = deposit_helpers.add_months(date.today(), 1)
    if deposit.installments_paid >= deposit.duration_months:
        deposit.status = TermDepositStatus.MATURED
    await log_action(
        session,
        actor_id=actor.id,
        action="RECURRING_DEPOSIT_INSTALLMENT_PAID",
        target_type="recurring_deposit",
        target_id=str(deposit.id),
        metadata={
            "reference_id": deposit.reference_id,
            "installment": installment_number,
            "amount": format(deposit.monthly_amount, "f"),
        },
        ip_address=ip_address,
    )
    await session.commit()
    return deposit


async def settle_matured_deposits(
    session: AsyncSession,
    *,
    actor: User,
    ip_address: str | None,
) -> list[str]:
    """Credit matured fixed deposits back to their funding account.

    Both product families are swept: a fixed deposit pays out its maturity
    value, and a recurring deposit whose installments are complete pays out its
    accumulated maturity value. This is simulated settlement, run on demand by
    an officer.
    """

    if actor.role not in DECIDER_ROLES:
        raise AppError(403, "FORBIDDEN", "Your role cannot settle deposits.")

    today = date.today()
    settled: list[str] = []

    fixed = list(
        (
            await session.scalars(
                select(FixedDeposit).where(
                    FixedDeposit.status == TermDepositStatus.ACTIVE,
                    FixedDeposit.maturity_date <= today,
                )
            )
        ).all()
    )
    for deposit in fixed:
        await ledger.post_credit(
            session,
            actor=actor,
            account_id=deposit.account_id,
            amount=deposit.maturity_amount,
            description=f"Fixed deposit maturity ({deposit.reference_id})",
            idempotency_key=f"FDMAT-{deposit.reference_id}",
            ip_address=ip_address,
        )
        deposit.status = TermDepositStatus.MATURED
        notify(
            session,
            user_id=deposit.consumer_id,
            title="Fixed deposit matured",
            message=(
                f"Fixed deposit {deposit.reference_id} matured. "
                f"{deposit.maturity_amount} was credited to your account."
            ),
            category="DEPOSIT",
        )
        settled.append(deposit.reference_id)

    recurring = list(
        (
            await session.scalars(
                select(RecurringDeposit).where(
                    RecurringDeposit.status == TermDepositStatus.MATURED,
                )
            )
        ).all()
    )
    for deposit in recurring:
        await ledger.post_credit(
            session,
            actor=actor,
            account_id=deposit.account_id,
            amount=deposit.maturity_amount,
            description=f"Recurring deposit maturity ({deposit.reference_id})",
            idempotency_key=f"RDMAT-{deposit.reference_id}",
            ip_address=ip_address,
        )
        deposit.status = TermDepositStatus.CLOSED
        notify(
            session,
            user_id=deposit.consumer_id,
            title="Recurring deposit matured",
            message=(
                f"Recurring deposit {deposit.reference_id} matured. "
                f"{deposit.maturity_amount} was credited to your account."
            ),
            category="DEPOSIT",
        )
        settled.append(deposit.reference_id)

    if settled:
        await log_action(
            session,
            actor_id=actor.id,
            action="TERM_DEPOSITS_SETTLED",
            target_type="system",
            target_id="deposits",
            metadata={"references": settled},
            ip_address=ip_address,
        )
        await session.commit()
    return settled


async def run_due_scheduled_transfers(
    session: AsyncSession,
    *,
    actor: User,
    ip_address: str | None,
) -> list[str]:
    """Execute scheduled transfers whose date has arrived.

    Each execution creates a normal ledger transfer, so a consumer's transfer
    still follows the usual approval rules. Recurring schedules advance to their
    next date; one-off schedules complete.
    """

    if actor.role not in DECIDER_ROLES:
        raise AppError(403, "FORBIDDEN", "Your role cannot run scheduled transfers.")

    due = list(
        (
            await session.scalars(
                select(ScheduledTransfer).where(
                    ScheduledTransfer.status == ScheduledTransferStatus.SCHEDULED,
                    ScheduledTransfer.scheduled_at <= _now(),
                )
            )
        ).all()
    )
    executed: list[str] = []
    for schedule in due:
        owner = await session.get(User, schedule.consumer_id)
        if owner is None or not owner.is_active:
            schedule.status = ScheduledTransferStatus.FAILED
            continue
        try:
            transaction = await ledger.create_transfer(
                session,
                actor=owner,
                from_account_id=schedule.sender_account_id,
                to_account_id=schedule.receiver_account_id,
                amount=schedule.amount,
                description=schedule.description or f"Scheduled transfer {schedule.reference_id}",
                idempotency_key=f"SCHED-{schedule.reference_id}-{schedule.last_run_at or 'INIT'}",
                ip_address=ip_address,
            )
        except AppError:
            schedule.status = ScheduledTransferStatus.FAILED
            notify(
                session,
                user_id=schedule.consumer_id,
                title="Scheduled transfer failed",
                message=(
                    f"Scheduled transfer {schedule.reference_id} could not run. "
                    "Check the balance and try again."
                ),
                category="TRANSFER",
            )
            continue

        schedule.last_run_at = _now()
        schedule.last_transaction_id = transaction.id
        if schedule.frequency == schedule.frequency.ONCE:
            schedule.status = ScheduledTransferStatus.COMPLETED
        else:
            schedule.scheduled_at = _next_occurrence(
                schedule.scheduled_at, schedule.frequency.value
            )
        executed.append(schedule.reference_id)

    if executed:
        await log_action(
            session,
            actor_id=actor.id,
            action="SCHEDULED_TRANSFERS_RUN",
            target_type="system",
            target_id="scheduled_transfers",
            metadata={"references": executed},
            ip_address=ip_address,
        )
        await session.commit()
    return executed


def _next_occurrence(moment: datetime, frequency: str) -> datetime:
    from datetime import timedelta

    if frequency == "DAILY":
        return moment + timedelta(days=1)
    if frequency == "WEEKLY":
        return moment + timedelta(days=7)
    if frequency == "MONTHLY":
        return moment + timedelta(days=30)
    return moment
