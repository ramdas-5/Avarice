"""Loan application workflow: apply, sequential review, disbursement, cancel.

Decision chain (strictly sequential):

* ``SUBMITTED``      -> STAFF review
* ``STAFF_APPROVED`` -> MANAGER final review (disburses the principal)

Only the manager's final approval mutates money, and it does so through the
ledger service so the balance change and its immutable entry commit together.

ADMIN is an oversight role. An administrator sees every application and may
reject one at any pending stage, but never approves and never disburses.
"""

from __future__ import annotations

import secrets
import uuid
from datetime import UTC, date, datetime
from decimal import ROUND_HALF_UP, Decimal

from sqlalchemy import select
from sqlalchemy.ext.asyncio import AsyncSession
from sqlalchemy.orm import joinedload, selectinload

from app.core.errors import AppError
from app.models import (
    AccountStatus,
    BankAccount,
    KycStatus,
    Loan,
    LoanInstallmentStatus,
    LoanRepayment,
    LoanStatus,
    User,
    UserRole,
)
from app.schemas.loan import LoanApplyRequest
from app.services import ledger
from app.services.audit import log_action
from app.services.bank_settings import get_bank_settings
from app.services.notifications import notify

CENT = Decimal("0.0001")

MIN_AMOUNT = Decimal("100.0000")
MAX_AMOUNT = Decimal("1000000.0000")
MIN_TERM_MONTHS = 6
MAX_TERM_MONTHS = 120

# The only APPROVE path, in review order: status -> the role that approves it.
STAGE_REQUIREMENT: dict[LoanStatus, UserRole] = {
    LoanStatus.SUBMITTED: UserRole.STAFF,
    LoanStatus.STAFF_APPROVED: UserRole.MANAGER,
}

# Statuses still waiting for a decision. ``MANAGER_APPROVED`` is kept here so an
# application created under the old three-stage chain still blocks a second
# application and can still be rejected by an administrator.
PENDING_STATUSES = (
    LoanStatus.SUBMITTED,
    LoanStatus.STAFF_APPROVED,
    LoanStatus.MANAGER_APPROVED,
)

LOAN_OPTIONS = (
    joinedload(Loan.user),
    joinedload(Loan.account),
    joinedload(Loan.staff_approved_by),
    joinedload(Loan.manager_approved_by),
    joinedload(Loan.admin_approved_by),
    joinedload(Loan.rejected_by),
    selectinload(Loan.repayments),
)


def _now() -> datetime:
    return datetime.now(UTC)


def _money(value: Decimal) -> Decimal:
    return value.quantize(CENT)


def generate_loan_reference() -> str:
    stamp = _now().strftime("%Y%m%d%H%M%S")
    return f"LN{stamp}{secrets.token_hex(3).upper()}"


def calculate_monthly_payment(
    amount: Decimal, annual_rate: Decimal, term_months: int
) -> Decimal:
    """Standard amortizing payment, rounded to the ledger's 4 dp."""

    if term_months <= 0:
        raise ValueError("term_months must be positive.")
    monthly_rate = annual_rate / Decimal(12)
    if monthly_rate == 0:
        payment = amount / Decimal(term_months)
    else:
        growth = (Decimal(1) + monthly_rate) ** term_months
        payment = amount * monthly_rate * growth / (growth - Decimal(1))
    return payment.quantize(CENT, rounding=ROUND_HALF_UP)


def loan_visibility_clause(actor: User):  # type: ignore[no-untyped-def]
    if actor.role in {UserRole.ADMIN, UserRole.MANAGER}:
        return None
    if actor.role == UserRole.STAFF:
        consumer_ids = select(User.id).where(User.role == UserRole.CONSUMER)
        return Loan.user_id.in_(consumer_ids)
    return Loan.user_id == actor.id


def assert_can_decide(actor: User, loan: Loan, action: str) -> UserRole:
    """Return the stage the actor is deciding, or raise ``AppError``.

    The chain is sequential: STAFF approves the first stage and MANAGER gives the
    final approval. ADMIN holds oversight only: it may reject a pending
    application at any stage, and it may never approve one.
    """

    required = STAGE_REQUIREMENT.get(loan.status)
    normalized = action.strip().upper()

    if actor.role == UserRole.ADMIN:
        if loan.status not in PENDING_STATUSES:
            raise AppError(
                409,
                "LOAN_NOT_PENDING",
                f"Only pending loans can be decided (current: {loan.status.value}).",
            )
        if normalized != "REJECT":
            raise AppError(
                403,
                "ADMIN_CANNOT_APPROVE",
                (
                    "Administrators can see and reject every application, "
                    "but only staff and managers approve loans."
                ),
            )
        # Oversight rejection: the recorded stage is the pending stage.
        return required or UserRole.MANAGER

    if required is None:
        raise AppError(
            409,
            "LOAN_NOT_PENDING",
            f"Only pending loans can be decided (current: {loan.status.value}).",
        )
    if actor.role == required:
        return required
    raise AppError(
        403,
        "FORBIDDEN",
        f"This application is waiting for {required.value.lower()} review.",
    )


async def load_loan(
    session: AsyncSession, loan_id: uuid.UUID, *, lock: bool = False
) -> Loan:
    stmt = (
        select(Loan)
        .where(Loan.id == loan_id)
        .options(*LOAN_OPTIONS)
        .execution_options(populate_existing=True)
    )
    if lock:
        stmt = stmt.with_for_update(of=Loan)
    loan = await session.scalar(stmt)
    if loan is None:
        raise AppError(404, "LOAN_NOT_FOUND", "Loan application was not found.")
    return loan


async def apply_for_loan(
    session: AsyncSession,
    *,
    actor: User,
    payload: LoanApplyRequest,
    ip_address: str | None,
) -> Loan:
    if actor.role != UserRole.CONSUMER:
        raise AppError(403, "FORBIDDEN", "Only consumers can apply for a loan.")

    if actor.kyc_status != KycStatus.VERIFIED:
        raise AppError(
            403,
            "KYC_REQUIRED",
            "Complete KYC verification before applying for a loan.",
        )

    settings = await get_bank_settings(session)
    if settings.system_frozen:
        raise AppError(
            423,
            "SYSTEM_FROZEN",
            "New financial activity is temporarily disabled.",
        )

    amount = _money(payload.amount)
    if amount < MIN_AMOUNT or amount > MAX_AMOUNT:
        raise AppError(
            400,
            "LOAN_AMOUNT_OUT_OF_RANGE",
            (
                "The requested amount is outside the allowed range "
                f"({MIN_AMOUNT} - {MAX_AMOUNT})."
            ),
        )
    if not MIN_TERM_MONTHS <= payload.term_months <= MAX_TERM_MONTHS:
        raise AppError(
            400,
            "LOAN_TERM_OUT_OF_RANGE",
            f"Choose a term between {MIN_TERM_MONTHS} and {MAX_TERM_MONTHS} months.",
        )

    account = await session.get(BankAccount, payload.account_id)
    if account is None or account.user_id != actor.id:
        raise AppError(
            403,
            "FORBIDDEN",
            "You can only receive a loan into your own account.",
        )
    if account.status != AccountStatus.ACTIVE:
        raise AppError(
            409,
            "ACCOUNT_NOT_ACTIVE",
            "The selected account is not active.",
        )

    pending = await session.scalar(
        select(Loan.id).where(
            Loan.user_id == actor.id,
            Loan.status.in_(PENDING_STATUSES),
        )
    )
    if pending is not None:
        raise AppError(
            409,
            "LOAN_ALREADY_PENDING",
            "You already have a loan application under review.",
        )

    rate = _money(settings.interest_rate)
    loan = Loan(
        reference_id=generate_loan_reference(),
        user_id=actor.id,
        account_id=account.id,
        amount=amount,
        term_months=payload.term_months,
        annual_interest_rate=rate,
        monthly_payment=calculate_monthly_payment(amount, rate, payload.term_months),
        purpose=payload.purpose.strip(),
        status=LoanStatus.SUBMITTED,
    )
    session.add(loan)
    await session.flush()

    await log_action(
        session,
        actor_id=actor.id,
        action="LOAN_SUBMITTED",
        target_type="loan",
        target_id=str(loan.id),
        metadata={
            "reference_id": loan.reference_id,
            "amount": format(loan.amount, "f"),
            "term_months": loan.term_months,
            "annual_interest_rate": format(loan.annual_interest_rate, "f"),
            "account_id": str(account.id),
        },
        ip_address=ip_address,
    )
    await session.commit()
    return await load_loan(session, loan.id)


async def decide_loan(
    session: AsyncSession,
    *,
    actor: User,
    loan_id: uuid.UUID,
    action: str,
    note: str | None,
    ip_address: str | None,
) -> Loan:
    loan = await load_loan(session, loan_id, lock=True)
    stage = assert_can_decide(actor, loan, action)

    normalized = action.strip().upper()
    if normalized == "REJECT":
        reason = (note or "").strip()
        if len(reason) < 3:
            raise AppError(
                422,
                "REJECTION_REASON_REQUIRED",
                "Provide a reason of at least 3 characters when rejecting a loan.",
            )
        loan.status = LoanStatus.REJECTED
        loan.rejected_by_id = actor.id
        loan.rejected_at = _now()
        loan.rejection_reason = reason
        await log_action(
            session,
            actor_id=actor.id,
            action="LOAN_REJECTED",
            target_type="loan",
            target_id=str(loan.id),
            metadata={
                "reference_id": loan.reference_id,
                "stage": stage.value,
                "reason": reason,
                "actor_role": actor.role.value,
            },
            ip_address=ip_address,
        )
        await session.commit()
        return await load_loan(session, loan.id)

    if normalized != "APPROVE":
        raise AppError(400, "INVALID_ACTION", "Decision must be APPROVE or REJECT.")

    now = _now()
    clean_note = (note or "").strip() or None

    if stage == UserRole.STAFF:
        loan.staff_approved_by_id = actor.id
        loan.staff_decided_at = now
        loan.staff_note = clean_note
        loan.status = LoanStatus.STAFF_APPROVED
        action_name = "LOAN_STAFF_APPROVED"
        metadata = {"reference_id": loan.reference_id, "stage": stage.value}
    else:
        # MANAGER final approval: disburse the principal to the applicant.
        settings = await get_bank_settings(session)
        if settings.system_frozen:
            raise AppError(
                423,
                "SYSTEM_FROZEN",
                "New financial activity is temporarily disabled.",
            )

        account = await session.get(BankAccount, loan.account_id)
        if account is None or account.user_id != loan.user_id:
            raise AppError(
                409,
                "LOAN_ACCOUNT_INVALID",
                "The disbursement account no longer belongs to the applicant.",
            )

        transaction = await ledger.create_loan_disbursement(
            session,
            actor=actor,
            account_id=loan.account_id,
            amount=loan.amount,
            loan_reference=loan.reference_id,
            ip_address=ip_address,
        )
        loan.manager_approved_by_id = actor.id
        loan.manager_decided_at = now
        loan.manager_note = clean_note
        loan.disbursed_at = now
        loan.disbursement_transaction_id = transaction.id
        loan.status = LoanStatus.APPROVED
        loan.outstanding_amount = loan.amount
        _schedule_repayments(session, loan=loan)
        notify(
            session,
            user_id=loan.user_id,
            title="Loan approved and disbursed",
            message=(
                f"Loan {loan.reference_id} was approved. {loan.amount} was credited "
                f"and the first installment is due in one month."
            ),
            category="LOAN",
        )
        action_name = "LOAN_APPROVED"
        metadata = {
            "reference_id": loan.reference_id,
            "stage": stage.value,
            "disbursement_reference": transaction.reference_id,
            "amount": format(loan.amount, "f"),
        }

    await log_action(
        session,
        actor_id=actor.id,
        action=action_name,
        target_type="loan",
        target_id=str(loan.id),
        metadata=metadata,
        ip_address=ip_address,
    )
    await session.commit()
    return await load_loan(session, loan.id)


def _monthly_rate(annual_rate: Decimal) -> Decimal:
    return annual_rate / Decimal(12)


def build_repayment_plan(
    amount: Decimal, annual_rate: Decimal, term_months: int, start: date
) -> list[dict[str, object]]:
    """Build the EMI schedule: (installment, amount, principal, interest, due).

    Pure helper so the schedule can be unit-tested without a database. The final
    installment absorbs rounding so the plan always clears the principal.
    """

    if term_months <= 0:
        raise ValueError("term_months must be positive")
    payment = calculate_monthly_payment(amount, annual_rate, term_months)
    monthly_rate = _monthly_rate(annual_rate)
    outstanding = _money(amount)
    plan: list[dict[str, object]] = []
    for installment in range(1, term_months + 1):
        interest = _money(outstanding * monthly_rate)
        principal = _money(payment - interest)
        if installment == term_months or principal > outstanding:
            principal = outstanding
        due = _add_months(start, installment)
        plan.append(
            {
                "installment_number": installment,
                "amount": _money(principal + interest),
                "principal_portion": principal,
                "interest_portion": interest,
                "due_date": due,
            }
        )
        outstanding = _money(outstanding - principal)
    return plan


def _add_months(start: date, months: int) -> date:
    total = start.month - 1 + months
    year = start.year + total // 12
    month = total % 12 + 1
    day = min(start.day, 28) if month == 2 else start.day
    return date(year, month, day)


def _schedule_repayments(session: AsyncSession, *, loan: Loan) -> None:
    plan = build_repayment_plan(
        loan.amount,
        loan.annual_interest_rate,
        loan.term_months,
        loan.disbursed_at.date() if loan.disbursed_at else date.today(),
    )
    for row in plan:
        session.add(
            LoanRepayment(
                loan_id=loan.id,
                installment_number=int(row["installment_number"]),  # type: ignore[arg-type]
                amount=row["amount"],  # type: ignore[arg-type]
                principal_portion=row["principal_portion"],  # type: ignore[arg-type]
                interest_portion=row["interest_portion"],  # type: ignore[arg-type]
                due_date=row["due_date"],  # type: ignore[arg-type]
                status=LoanInstallmentStatus.PENDING,
            )
        )


async def repay_installment(
    session: AsyncSession,
    *,
    actor: User,
    loan_id: uuid.UUID,
    installment_number: int,
    ip_address: str | None,
) -> Loan:
    """Settle one EMI from the applicant's disbursement account.

    The debit is a normal immutable ledger withdrawal and the installment row is
    updated in the same transaction, so the outstanding principal and the money
    can never disagree.
    """

    if actor.role != UserRole.CONSUMER:
        raise AppError(403, "FORBIDDEN", "Only the borrower can repay a loan.")

    loan = await load_loan(session, loan_id, lock=True)
    if loan.user_id != actor.id:
        raise AppError(403, "FORBIDDEN", "You can only repay your own loan.")
    if loan.status != LoanStatus.APPROVED:
        raise AppError(409, "LOAN_NOT_ACTIVE", "This loan is not active.")

    installment = await session.scalar(
        select(LoanRepayment).where(
            LoanRepayment.loan_id == loan.id,
            LoanRepayment.installment_number == installment_number,
        )
    )
    if installment is None:
        raise AppError(404, "INSTALLMENT_NOT_FOUND", "Installment was not found.")
    if installment.status == LoanInstallmentStatus.PAID:
        raise AppError(409, "INSTALLMENT_PAID", "This installment was already paid.")

    transaction = await ledger.post_debit(
        session,
        actor=actor,
        account_id=loan.account_id,
        amount=installment.amount,
        description=(
            f"Loan {loan.reference_id} installment {installment.installment_number}"
        ),
        idempotency_key=f"LOANPAY-{loan.reference_id}-{installment.installment_number}",
        ip_address=ip_address,
    )

    installment.status = LoanInstallmentStatus.PAID
    installment.payment_date = _now()
    installment.transaction_id = transaction.id
    loan.outstanding_amount = max(
        Decimal("0.0000"), _money(loan.outstanding_amount - installment.principal_portion)
    )
    notify(
        session,
        user_id=loan.user_id,
        title="Loan installment paid",
        message=(
            f"Installment {installment.installment_number} of loan "
            f"{loan.reference_id} was paid. Outstanding principal: "
            f"{loan.outstanding_amount}."
        ),
        category="LOAN",
    )
    await log_action(
        session,
        actor_id=actor.id,
        action="LOAN_INSTALLMENT_PAID",
        target_type="loan",
        target_id=str(loan.id),
        metadata={
            "reference_id": loan.reference_id,
            "installment": installment.installment_number,
            "amount": format(installment.amount, "f"),
            "transaction_reference": transaction.reference_id,
            "outstanding_amount": format(loan.outstanding_amount, "f"),
        },
        ip_address=ip_address,
    )
    await session.commit()
    return await load_loan(session, loan.id)


async def cancel_loan(
    session: AsyncSession,
    *,
    actor: User,
    loan_id: uuid.UUID,
    ip_address: str | None,
) -> Loan:
    loan = await load_loan(session, loan_id, lock=True)
    if loan.user_id != actor.id:
        raise AppError(403, "FORBIDDEN", "You can only cancel your own loan application.")
    if loan.status != LoanStatus.SUBMITTED:
        raise AppError(
            409,
            "LOAN_REVIEW_STARTED",
            "A loan can only be cancelled before staff begin the review.",
        )

    loan.status = LoanStatus.CANCELLED
    await log_action(
        session,
        actor_id=actor.id,
        action="LOAN_CANCELLED",
        target_type="loan",
        target_id=str(loan.id),
        metadata={"reference_id": loan.reference_id},
        ip_address=ip_address,
    )
    await session.commit()
    return await load_loan(session, loan.id)
