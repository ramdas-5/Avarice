"""Ledger operations: deposits, withdrawals, transfers, approvals, reversals.

Every balance mutation in this module happens inside the same database
transaction as its immutable `transactions` row. Account rows are locked with
`SELECT ... FOR UPDATE` before their balances change so concurrent operations
cannot overspend an account.
"""

from __future__ import annotations

import secrets
import uuid
from datetime import UTC, datetime, timedelta
from decimal import Decimal

from sqlalchemy import func, or_, select
from sqlalchemy.ext.asyncio import AsyncSession
from sqlalchemy.orm import joinedload

from app.core.errors import AppError
from app.models import (
    AccountStatus,
    BankAccount,
    KycStatus,
    Transaction,
    TransactionStatus,
    TransactionType,
    User,
    UserRole,
)
from app.services.audit import log_action
from app.services.bank_settings import get_bank_settings

CENT = Decimal("0.0001")
ZERO = Decimal("0.0000")

# All four relations are many-to-one, so a single JOIN is cheaper than four
# extra `selectinload` round trips per page of transactions.
TRANSACTION_OPTIONS = (
    joinedload(Transaction.from_account),
    joinedload(Transaction.to_account),
    joinedload(Transaction.initiated_by),
    joinedload(Transaction.approved_by),
)


def _now() -> datetime:
    return datetime.now(UTC)


def _money(value: Decimal) -> Decimal:
    return value.quantize(CENT)


def generate_reference_id() -> str:
    stamp = _now().strftime("%Y%m%d%H%M%S")
    return f"TXN{stamp}{secrets.token_hex(4).upper()}"


def derive_idempotency_key(supplied: str | None) -> str:
    return supplied or f"AUTO-{uuid.uuid4().hex}"


async def load_transaction(
    session: AsyncSession, transaction_id: uuid.UUID, *, lock: bool = False
) -> Transaction:
    stmt = (
        select(Transaction)
        .where(Transaction.id == transaction_id)
        .options(*TRANSACTION_OPTIONS)
        .execution_options(populate_existing=True)
    )
    if lock:
        stmt = stmt.with_for_update(of=Transaction)
    transaction = await session.scalar(stmt)
    if transaction is None:
        raise AppError(404, "TRANSACTION_NOT_FOUND", "Transaction was not found.")
    return transaction


def transaction_visibility_clause(actor: User):  # type: ignore[no-untyped-def]
    if actor.role in {UserRole.ADMIN, UserRole.MANAGER}:
        return None
    if actor.role == UserRole.STAFF:
        consumer_ids = select(User.id).where(User.role == UserRole.CONSUMER)
        consumer_accounts = select(BankAccount.id).where(
            BankAccount.user_id.in_(consumer_ids)
        )
        return or_(
            Transaction.initiated_by_id.in_(consumer_ids),
            Transaction.from_account_id.in_(consumer_accounts),
            Transaction.to_account_id.in_(consumer_accounts),
        )
    own_accounts = select(BankAccount.id).where(BankAccount.user_id == actor.id)
    return or_(
        Transaction.from_account_id.in_(own_accounts),
        Transaction.to_account_id.in_(own_accounts),
        Transaction.initiated_by_id == actor.id,
    )


async def _find_by_idempotency(
    session: AsyncSession, actor: User, key: str
) -> Transaction | None:
    existing = await session.scalar(
        select(Transaction)
        .where(Transaction.idempotency_key == key)
        .options(*TRANSACTION_OPTIONS)
        .execution_options(populate_existing=True)
    )
    if existing is None:
        return None
    if actor.role == UserRole.CONSUMER and existing.initiated_by_id != actor.id:
        raise AppError(
            409,
            "IDEMPOTENCY_CONFLICT",
            "This idempotency key is already in use.",
        )
    return existing


async def _lock_accounts(
    session: AsyncSession, account_ids: set[uuid.UUID]
) -> dict[uuid.UUID, BankAccount]:
    rows = list(
        (
            await session.scalars(
                select(BankAccount)
                .where(BankAccount.id.in_(account_ids))
                .order_by(BankAccount.id)
                .with_for_update()
            )
        ).all()
    )
    mapping = {account.id: account for account in rows}
    if len(mapping) != len(account_ids):
        raise AppError(404, "ACCOUNT_NOT_FOUND", "One or more accounts were not found.")
    return mapping


def _assert_account_usable(account: BankAccount, *, label: str) -> None:
    if account.status != AccountStatus.ACTIVE:
        raise AppError(
            409,
            "ACCOUNT_NOT_ACTIVE",
            f"{label} account is {account.status.value.lower()} and cannot be used.",
        )


async def _daily_used(session: AsyncSession, account_id: uuid.UUID) -> Decimal:
    since = _now() - timedelta(days=1)
    total = await session.scalar(
        select(func.coalesce(func.sum(Transaction.amount), ZERO)).where(
            Transaction.from_account_id == account_id,
            Transaction.type.in_(
                [TransactionType.WITHDRAWAL, TransactionType.TRANSFER]
            ),
            Transaction.status.in_(
                [TransactionStatus.PENDING, TransactionStatus.COMPLETED]
            ),
            Transaction.created_at >= since,
        )
    )
    return Decimal(total or ZERO)


async def _enforce_daily_limit(
    session: AsyncSession, account: BankAccount, amount: Decimal
) -> None:
    used = await _daily_used(session, account.id)
    if used + amount > account.daily_transfer_limit:
        remaining = max(ZERO, account.daily_transfer_limit - used)
        raise AppError(
            409,
            "DAILY_LIMIT_EXCEEDED",
            (
                "This transaction exceeds the account's daily limit. "
                f"Remaining allowance: {remaining} {account.currency}."
            ),
            details={
                "daily_limit": format(account.daily_transfer_limit, "f"),
                "used_today": format(used, "f"),
                "requested": format(amount, "f"),
            },
        )


def _requires_approval(actor: User, amount: Decimal, threshold: Decimal) -> bool:
    if actor.role in {UserRole.ADMIN, UserRole.MANAGER}:
        return False
    return amount >= threshold


def _assert_can_decide(actor: User, transaction: Transaction) -> None:
    """Enforce the ADMIN > MANAGER > STAFF > CONSUMER decision hierarchy.

    STAFF decide consumer cash requests only; MANAGER decide STAFF and CONSUMER
    items; ADMIN decide anything. Nobody approves their own entry except ADMIN.
    """

    if actor.role == UserRole.ADMIN:
        return
    initiator_role = (
        transaction.initiated_by.role if transaction.initiated_by else None
    )
    if actor.role == UserRole.STAFF:
        if (
            transaction.type
            not in {TransactionType.DEPOSIT, TransactionType.WITHDRAWAL}
            or initiator_role != UserRole.CONSUMER
        ):
            raise AppError(
                403,
                "FORBIDDEN",
                "Staff can only decide consumer deposit and withdrawal requests.",
            )
        return
    if actor.role == UserRole.MANAGER:
        if initiator_role in {UserRole.MANAGER, UserRole.ADMIN}:
            raise AppError(
                403,
                "FORBIDDEN",
                "Managers can only decide staff and consumer requests.",
            )
        return
    raise AppError(403, "FORBIDDEN", "Your role cannot decide transactions.")


def _apply(account: BankAccount, delta: Decimal) -> None:
    new_balance = _money(account.balance + delta)
    if new_balance < ZERO:
        raise AppError(
            409,
            "INSUFFICIENT_FUNDS",
            "The account does not have sufficient funds for this transaction.",
        )
    account.balance = new_balance


def _validate_transfer_payload(from_id: uuid.UUID, to_id: uuid.UUID) -> None:
    if from_id == to_id:
        raise AppError(
            400, "SAME_ACCOUNT", "Source and destination accounts must differ."
        )


async def _create_entry(
    session: AsyncSession,
    *,
    actor: User,
    transaction_type: TransactionType,
    amount: Decimal,
    from_account: BankAccount | None,
    to_account: BankAccount | None,
    idempotency_key: str,
    status: TransactionStatus,
    description: str | None,
    ip_address: str | None,
) -> Transaction:
    transaction = Transaction(
        reference_id=generate_reference_id(),
        idempotency_key=idempotency_key,
        from_account_id=from_account.id if from_account else None,
        to_account_id=to_account.id if to_account else None,
        amount=_money(amount),
        type=transaction_type,
        status=status,
        initiated_by_id=actor.id,
        description=description,
    )
    session.add(transaction)
    await session.flush()

    if status == TransactionStatus.COMPLETED:
        if transaction_type == TransactionType.DEPOSIT:
            assert to_account is not None
            _apply(to_account, amount)
        elif transaction_type == TransactionType.WITHDRAWAL:
            assert from_account is not None
            _apply(from_account, -amount)
        else:
            assert from_account is not None and to_account is not None
            _apply(from_account, -amount)
            _apply(to_account, amount)

    await log_action(
        session,
        actor_id=actor.id,
        action=f"TRANSACTION_{transaction_type.value}_{status.value}",
        target_type="transaction",
        target_id=str(transaction.id),
        metadata={
            "reference_id": transaction.reference_id,
            "amount": format(transaction.amount, "f"),
            "type": transaction_type.value,
            "status": status.value,
            "from_account_id": str(from_account.id) if from_account else None,
            "to_account_id": str(to_account.id) if to_account else None,
        },
        ip_address=ip_address,
    )
    return transaction


async def create_deposit(
    session: AsyncSession,
    *,
    actor: User,
    account_id: uuid.UUID,
    amount: Decimal,
    description: str | None,
    idempotency_key: str | None,
    ip_address: str | None,
) -> Transaction:
    key = derive_idempotency_key(idempotency_key)
    existing = await _find_by_idempotency(session, actor, key)
    if existing is not None:
        return existing

    settings = await get_bank_settings(session)
    if settings.system_frozen:
        raise AppError(423, "SYSTEM_FROZEN", "New financial activity is temporarily disabled.")

    accounts = await _lock_accounts(session, {account_id})
    account = accounts[account_id]
    _assert_account_usable(account, label="Destination")

    status = (
        TransactionStatus.PENDING
        if _requires_approval(actor, amount, settings.high_value_threshold)
        else TransactionStatus.COMPLETED
    )
    transaction = await _create_entry(
        session,
        actor=actor,
        transaction_type=TransactionType.DEPOSIT,
        amount=amount,
        from_account=None,
        to_account=account,
        idempotency_key=key,
        status=status,
        description=description,
        ip_address=ip_address,
    )
    await session.commit()
    return await load_transaction(session, transaction.id)


async def create_withdrawal(
    session: AsyncSession,
    *,
    actor: User,
    account_id: uuid.UUID,
    amount: Decimal,
    description: str | None,
    idempotency_key: str | None,
    ip_address: str | None,
) -> Transaction:
    key = derive_idempotency_key(idempotency_key)
    existing = await _find_by_idempotency(session, actor, key)
    if existing is not None:
        return existing

    settings = await get_bank_settings(session)
    if settings.system_frozen:
        raise AppError(423, "SYSTEM_FROZEN", "New financial activity is temporarily disabled.")

    accounts = await _lock_accounts(session, {account_id})
    account = accounts[account_id]
    _assert_account_usable(account, label="Source")
    await _enforce_daily_limit(session, account, amount)
    if account.balance < amount:
        raise AppError(409, "INSUFFICIENT_FUNDS", "The account has insufficient funds.")

    status = (
        TransactionStatus.PENDING
        if _requires_approval(actor, amount, settings.high_value_threshold)
        else TransactionStatus.COMPLETED
    )
    transaction = await _create_entry(
        session,
        actor=actor,
        transaction_type=TransactionType.WITHDRAWAL,
        amount=amount,
        from_account=account,
        to_account=None,
        idempotency_key=key,
        status=status,
        description=description,
        ip_address=ip_address,
    )
    await session.commit()
    return await load_transaction(session, transaction.id)


async def create_cash_request(
    session: AsyncSession,
    *,
    actor: User,
    transaction_type: TransactionType,
    account_id: uuid.UUID,
    amount: Decimal,
    description: str | None,
    idempotency_key: str | None,
    ip_address: str | None,
) -> Transaction:
    """Create a PENDING consumer deposit/withdrawal request for staff review.

    No balance changes here: the ledger entry only posts when a STAFF, MANAGER,
    or ADMIN approves it.
    """

    key = derive_idempotency_key(idempotency_key)
    existing = await _find_by_idempotency(session, actor, key)
    if existing is not None:
        return existing

    if actor.kyc_status != KycStatus.VERIFIED:
        raise AppError(
            403,
            "KYC_REQUIRED",
            "KYC verification is required before requesting cash movements.",
        )

    settings = await get_bank_settings(session)
    if settings.system_frozen:
        raise AppError(423, "SYSTEM_FROZEN", "New financial activity is temporarily disabled.")

    accounts = await _lock_accounts(session, {account_id})
    account = accounts[account_id]
    if account.user_id != actor.id:
        raise AppError(
            403,
            "FORBIDDEN",
            "You can only request cash movements on your own accounts.",
        )
    _assert_account_usable(account, label="Account")

    if transaction_type == TransactionType.WITHDRAWAL:
        await _enforce_daily_limit(session, account, amount)
        if account.balance < amount:
            raise AppError(409, "INSUFFICIENT_FUNDS", "The account has insufficient funds.")

    transaction = await _create_entry(
        session,
        actor=actor,
        transaction_type=transaction_type,
        amount=amount,
        from_account=account if transaction_type == TransactionType.WITHDRAWAL else None,
        to_account=account if transaction_type == TransactionType.DEPOSIT else None,
        idempotency_key=key,
        status=TransactionStatus.PENDING,
        description=description,
        ip_address=ip_address,
    )
    await session.commit()
    return await load_transaction(session, transaction.id)


async def create_transfer(
    session: AsyncSession,
    *,
    actor: User,
    from_account_id: uuid.UUID,
    to_account_id: uuid.UUID,
    amount: Decimal,
    description: str | None,
    idempotency_key: str | None,
    ip_address: str | None,
) -> Transaction:
    _validate_transfer_payload(from_account_id, to_account_id)
    key = derive_idempotency_key(idempotency_key)
    existing = await _find_by_idempotency(session, actor, key)
    if existing is not None:
        return existing

    if actor.role == UserRole.CONSUMER and actor.kyc_status != KycStatus.VERIFIED:
        raise AppError(
            403,
            "KYC_REQUIRED",
            "KYC verification is required before sending money.",
        )

    settings = await get_bank_settings(session)
    if settings.system_frozen:
        raise AppError(423, "SYSTEM_FROZEN", "New financial activity is temporarily disabled.")

    accounts = await _lock_accounts(session, {from_account_id, to_account_id})
    source = accounts[from_account_id]
    destination = accounts[to_account_id]
    _assert_account_usable(source, label="Source")
    _assert_account_usable(destination, label="Destination")

    if actor.role == UserRole.CONSUMER and source.user_id != actor.id:
        raise AppError(403, "FORBIDDEN", "You can only send from your own accounts.")
    await _enforce_daily_limit(session, source, amount)
    if source.balance < amount:
        raise AppError(409, "INSUFFICIENT_FUNDS", "The source account has insufficient funds.")

    status = (
        TransactionStatus.PENDING
        if _requires_approval(actor, amount, settings.high_value_threshold)
        else TransactionStatus.COMPLETED
    )
    transaction = await _create_entry(
        session,
        actor=actor,
        transaction_type=TransactionType.TRANSFER,
        amount=amount,
        from_account=source,
        to_account=destination,
        idempotency_key=key,
        status=status,
        description=description,
        ip_address=ip_address,
    )
    await session.commit()
    return await load_transaction(session, transaction.id)


async def create_loan_disbursement(
    session: AsyncSession,
    *,
    actor: User,
    account_id: uuid.UUID,
    amount: Decimal,
    loan_reference: str,
    ip_address: str | None,
) -> Transaction:
    """Credit an approved loan principal to the applicant's account.

    The loan service owns the surrounding transaction so the status change, the
    ledger entry, and the audit rows commit atomically. The idempotency key is
    derived from the loan reference, so a retried final approval can never pay
    the principal twice.
    """

    key = f"LOAN-{loan_reference}"
    existing = await session.scalar(
        select(Transaction).where(Transaction.idempotency_key == key)
    )
    if existing is not None:
        return existing

    accounts = await _lock_accounts(session, {account_id})
    account = accounts[account_id]
    _assert_account_usable(account, label="Disbursement")

    return await _create_entry(
        session,
        actor=actor,
        transaction_type=TransactionType.DEPOSIT,
        amount=amount,
        from_account=None,
        to_account=account,
        idempotency_key=key,
        status=TransactionStatus.COMPLETED,
        description=f"Loan {loan_reference} disbursement",
        ip_address=ip_address,
    )


async def post_debit(
    session: AsyncSession,
    *,
    actor: User,
    account_id: uuid.UUID,
    amount: Decimal,
    description: str,
    idempotency_key: str,
    ip_address: str | None,
) -> Transaction:
    """Debit an account through the immutable ledger, without committing.

    Product services (term deposits, bills, EMI repayment) own the commit
    boundary so the product row, the ledger entry, and the notification land in
    the same database transaction. The key makes a retry idempotent.
    """

    existing = await session.scalar(
        select(Transaction)
        .where(Transaction.idempotency_key == idempotency_key)
        .options(*TRANSACTION_OPTIONS)
    )
    if existing is not None:
        return existing

    accounts = await _lock_accounts(session, {account_id})
    account = accounts[account_id]
    _assert_account_usable(account, label="Source")
    if account.balance < amount:
        raise AppError(409, "INSUFFICIENT_FUNDS", "The account has insufficient funds.")

    return await _create_entry(
        session,
        actor=actor,
        transaction_type=TransactionType.WITHDRAWAL,
        amount=amount,
        from_account=account,
        to_account=None,
        idempotency_key=idempotency_key,
        status=TransactionStatus.COMPLETED,
        description=description,
        ip_address=ip_address,
    )


async def post_credit(
    session: AsyncSession,
    *,
    actor: User,
    account_id: uuid.UUID,
    amount: Decimal,
    description: str,
    idempotency_key: str,
    ip_address: str | None,
) -> Transaction:
    """Credit an account through the immutable ledger, without committing."""

    existing = await session.scalar(
        select(Transaction)
        .where(Transaction.idempotency_key == idempotency_key)
        .options(*TRANSACTION_OPTIONS)
    )
    if existing is not None:
        return existing

    accounts = await _lock_accounts(session, {account_id})
    account = accounts[account_id]
    _assert_account_usable(account, label="Destination")

    return await _create_entry(
        session,
        actor=actor,
        transaction_type=TransactionType.DEPOSIT,
        amount=amount,
        from_account=None,
        to_account=account,
        idempotency_key=idempotency_key,
        status=TransactionStatus.COMPLETED,
        description=description,
        ip_address=ip_address,
    )


async def approve_transaction(
    session: AsyncSession,
    *,
    actor: User,
    transaction_id: uuid.UUID,
    ip_address: str | None,
) -> Transaction:
    transaction = await load_transaction(session, transaction_id, lock=True)
    if transaction.status != TransactionStatus.PENDING:
        raise AppError(
            409,
            "INVALID_STATUS",
            f"Only pending transactions can be approved (current: {transaction.status.value}).",
        )
    _assert_can_decide(actor, transaction)
    if transaction.initiated_by_id == actor.id and actor.role != UserRole.ADMIN:
        raise AppError(
            403,
            "SEGREGATION_OF_DUTIES",
            "You cannot decide a transaction you initiated yourself.",
        )

    account_ids = {
        account_id
        for account_id in (transaction.from_account_id, transaction.to_account_id)
        if account_id is not None
    }
    accounts = await _lock_accounts(session, account_ids)
    if transaction.from_account_id:
        _assert_account_usable(accounts[transaction.from_account_id], label="Source")
    if transaction.to_account_id:
        _assert_account_usable(accounts[transaction.to_account_id], label="Destination")

    if transaction.type == TransactionType.DEPOSIT:
        _apply(accounts[transaction.to_account_id], transaction.amount)  # type: ignore[index]
    elif transaction.type == TransactionType.WITHDRAWAL:
        source = accounts[transaction.from_account_id]  # type: ignore[index]
        if source.balance < transaction.amount:
            await _mark_failed(
                session,
                transaction,
                actor=actor,
                reason="Insufficient funds at approval time.",
                ip_address=ip_address,
            )
            await session.commit()
            raise AppError(409, "INSUFFICIENT_FUNDS", "The account has insufficient funds.")
        _apply(source, -transaction.amount)
    else:
        source = accounts[transaction.from_account_id]  # type: ignore[index]
        destination = accounts[transaction.to_account_id]  # type: ignore[index]
        if source.balance < transaction.amount:
            await _mark_failed(
                session,
                transaction,
                actor=actor,
                reason="Insufficient funds at approval time.",
                ip_address=ip_address,
            )
            await session.commit()
            raise AppError(409, "INSUFFICIENT_FUNDS", "The account has insufficient funds.")
        _apply(source, -transaction.amount)
        _apply(destination, transaction.amount)

    transaction.status = TransactionStatus.COMPLETED
    transaction.approved_by_id = actor.id
    transaction.approved_at = _now()
    await log_action(
        session,
        actor_id=actor.id,
        action="TRANSACTION_APPROVED",
        target_type="transaction",
        target_id=str(transaction.id),
        metadata={
            "reference_id": transaction.reference_id,
            "amount": format(transaction.amount, "f"),
            "type": transaction.type.value,
        },
        ip_address=ip_address,
    )
    await session.commit()
    return await load_transaction(session, transaction.id)


async def _mark_failed(
    session: AsyncSession,
    transaction: Transaction,
    *,
    actor: User,
    reason: str,
    ip_address: str | None,
) -> None:
    transaction.status = TransactionStatus.FAILED
    transaction.failure_reason = reason
    transaction.approved_by_id = actor.id
    transaction.approved_at = _now()
    await log_action(
        session,
        actor_id=actor.id,
        action="TRANSACTION_FAILED",
        target_type="transaction",
        target_id=str(transaction.id),
        metadata={"reason": reason},
        ip_address=ip_address,
    )


async def reject_transaction(
    session: AsyncSession,
    *,
    actor: User,
    transaction_id: uuid.UUID,
    reason: str,
    ip_address: str | None,
) -> Transaction:
    transaction = await load_transaction(session, transaction_id, lock=True)
    if transaction.status != TransactionStatus.PENDING:
        raise AppError(
            409,
            "INVALID_STATUS",
            f"Only pending transactions can be rejected (current: {transaction.status.value}).",
        )
    _assert_can_decide(actor, transaction)
    await _mark_failed(
        session,
        transaction,
        actor=actor,
        reason=reason,
        ip_address=ip_address,
    )
    await log_action(
        session,
        actor_id=actor.id,
        action="TRANSACTION_REJECTED",
        target_type="transaction",
        target_id=str(transaction.id),
        metadata={"reference_id": transaction.reference_id, "reason": reason},
        ip_address=ip_address,
    )
    await session.commit()
    return await load_transaction(session, transaction.id)


async def reverse_transaction(
    session: AsyncSession,
    *,
    actor: User,
    transaction_id: uuid.UUID,
    reason: str,
    idempotency_key: str | None,
    ip_address: str | None,
) -> Transaction:
    key = derive_idempotency_key(idempotency_key)
    existing = await _find_by_idempotency(session, actor, key)
    if existing is not None:
        return existing

    original = await load_transaction(session, transaction_id, lock=True)
    if original.status != TransactionStatus.COMPLETED:
        raise AppError(
            409,
            "INVALID_STATUS",
            "Only completed transactions can be reversed.",
        )

    already = await session.scalar(
        select(Transaction.id).where(Transaction.reversal_of_id == original.id)
    )
    if already is not None:
        raise AppError(409, "ALREADY_REVERSED", "This transaction was already reversed.")

    account_ids = {
        account_id
        for account_id in (original.from_account_id, original.to_account_id)
        if account_id is not None
    }
    accounts = await _lock_accounts(session, account_ids)

    if original.type == TransactionType.DEPOSIT:
        receiver = accounts[original.to_account_id]  # type: ignore[index]
        if receiver.balance < original.amount:
            raise AppError(
                409,
                "INSUFFICIENT_FUNDS",
                "The receiving account no longer holds enough funds to reverse this deposit.",
            )
        _apply(receiver, -original.amount)
        reversal = Transaction(
            reference_id=generate_reference_id(),
            idempotency_key=key,
            from_account_id=receiver.id,
            to_account_id=None,
            amount=original.amount,
            type=TransactionType.WITHDRAWAL,
            status=TransactionStatus.COMPLETED,
            initiated_by_id=actor.id,
            approved_by_id=actor.id,
            approved_at=_now(),
            reversal_of_id=original.id,
            description=f"Reversal of {original.reference_id}: {reason}",
        )
    elif original.type == TransactionType.WITHDRAWAL:
        source = accounts[original.from_account_id]  # type: ignore[index]
        _apply(source, original.amount)
        reversal = Transaction(
            reference_id=generate_reference_id(),
            idempotency_key=key,
            from_account_id=None,
            to_account_id=source.id,
            amount=original.amount,
            type=TransactionType.DEPOSIT,
            status=TransactionStatus.COMPLETED,
            initiated_by_id=actor.id,
            approved_by_id=actor.id,
            approved_at=_now(),
            reversal_of_id=original.id,
            description=f"Reversal of {original.reference_id}: {reason}",
        )
    else:
        source = accounts[original.to_account_id]  # type: ignore[index]
        destination = accounts[original.from_account_id]  # type: ignore[index]
        if source.balance < original.amount:
            raise AppError(
                409,
                "INSUFFICIENT_FUNDS",
                "The receiving account no longer holds enough funds to reverse this transfer.",
            )
        _apply(source, -original.amount)
        _apply(destination, original.amount)
        reversal = Transaction(
            reference_id=generate_reference_id(),
            idempotency_key=key,
            from_account_id=source.id,
            to_account_id=destination.id,
            amount=original.amount,
            type=TransactionType.TRANSFER,
            status=TransactionStatus.COMPLETED,
            initiated_by_id=actor.id,
            approved_by_id=actor.id,
            approved_at=_now(),
            reversal_of_id=original.id,
            description=f"Reversal of {original.reference_id}: {reason}",
        )

    session.add(reversal)
    original.status = TransactionStatus.REVERSED
    await session.flush()
    await log_action(
        session,
        actor_id=actor.id,
        action="TRANSACTION_REVERSED",
        target_type="transaction",
        target_id=str(original.id),
        metadata={
            "reference_id": original.reference_id,
            "reversal_reference_id": reversal.reference_id,
            "amount": format(original.amount, "f"),
            "reason": reason,
        },
        ip_address=ip_address,
    )
    await session.commit()
    return await load_transaction(session, reversal.id)
