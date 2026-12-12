"""Bank account lifecycle endpoints."""

from __future__ import annotations

import secrets
import string
import uuid
from datetime import date, datetime, time
from decimal import Decimal
from typing import Annotated, Literal

from fastapi import APIRouter, Depends, Query, Request, Response
from sqlalchemy import func, or_, select
from sqlalchemy.ext.asyncio import AsyncSession
from sqlalchemy.orm import joinedload

from app.api.deps import get_ready_user, require_roles
from app.core.errors import AppError
from app.db.session import get_db
from app.models import (
    AccountStatus,
    AccountType,
    BankAccount,
    KycStatus,
    Transaction,
    User,
    UserRole,
)
from app.schemas.account import (
    AccountCreate,
    AccountLookup,
    AccountPublic,
    AccountUpdate,
)
from app.schemas.common import Page
from app.services import statements as statement_service
from app.services.audit import client_ip, log_action
from app.services.bank_settings import get_bank_settings

router = APIRouter()

ManagerOnly = Annotated[
    User, Depends(require_roles(UserRole.ADMIN, UserRole.MANAGER))
]

AccountCreator = Annotated[
    User,
    Depends(require_roles(UserRole.ADMIN, UserRole.MANAGER, UserRole.STAFF)),
]


def _visible_clause(actor: User):  # type: ignore[no-untyped-def]
    if actor.role in {UserRole.ADMIN, UserRole.MANAGER}:
        return None
    if actor.role == UserRole.STAFF:
        return BankAccount.user_id.in_(
            select(User.id).where(User.role == UserRole.CONSUMER)
        )
    return BankAccount.user_id == actor.id


def _can_view(actor: User, account: BankAccount) -> bool:
    if actor.role in {UserRole.ADMIN, UserRole.MANAGER}:
        return True
    if actor.role == UserRole.STAFF:
        return account.user is not None and account.user.role == UserRole.CONSUMER
    return account.user_id == actor.id


def _generate_account_number() -> str:
    digits = "".join(secrets.choice(string.digits) for _ in range(12))
    return f"AV{digits}"


async def _load_account(
    session: AsyncSession, account_id: uuid.UUID
) -> BankAccount:
    account = await session.scalar(
        select(BankAccount)
        .where(BankAccount.id == account_id)
        .options(joinedload(BankAccount.user))
    )
    if account is None:
        raise AppError(404, "ACCOUNT_NOT_FOUND", "Account was not found.")
    return account


@router.get("", response_model=Page[AccountPublic])
async def list_accounts(
    actor: User = Depends(get_ready_user),
    session: AsyncSession = Depends(get_db),
    page: int = Query(default=1, ge=1),
    page_size: int = Query(default=25, ge=1, le=100),
    status: AccountStatus | None = Query(default=None),
    account_type: AccountType | None = Query(default=None),
    user_id: uuid.UUID | None = Query(default=None),
    q: str | None = Query(default=None, max_length=100),
) -> Page[AccountPublic]:
    filters = []
    clause = _visible_clause(actor)
    if clause is not None:
        filters.append(clause)
    if status is not None:
        filters.append(BankAccount.status == status)
    if account_type is not None:
        filters.append(BankAccount.account_type == account_type)
    if user_id is not None:
        filters.append(BankAccount.user_id == user_id)

    stmt = select(BankAccount).options(joinedload(BankAccount.user))
    count_stmt = select(func.count(BankAccount.id)).select_from(BankAccount)
    if q:
        needle = f"%{q.strip()}%"
        filters.append(
            or_(
                BankAccount.account_number.ilike(needle),
                User.full_name.ilike(needle),
                User.email.ilike(needle),
            )
        )
        stmt = stmt.outerjoin(User)
        count_stmt = count_stmt.join(User)

    total = (
        await session.scalar(count_stmt.where(*filters)) or 0
    )
    stmt = stmt.where(*filters)
    rows = list(
        (
            await session.scalars(
                stmt.order_by(BankAccount.created_at.desc())
                .offset((page - 1) * page_size)
                .limit(page_size)
            )
        ).all()
    )
    return Page.build(
        [AccountPublic.model_validate(row) for row in rows], total, page, page_size
    )


@router.post("", response_model=AccountPublic, status_code=201)
async def create_account(
    payload: AccountCreate,
    request: Request,
    actor: AccountCreator,
    session: AsyncSession = Depends(get_db),
) -> AccountPublic:
    owner = await session.get(User, payload.user_id)
    if owner is None:
        raise AppError(404, "USER_NOT_FOUND", "Account owner was not found.")
    if owner.role == UserRole.ADMIN:
        raise AppError(400, "INVALID_OWNER", "ADMIN accounts cannot own bank accounts.")
    if actor.role == UserRole.STAFF and owner.role != UserRole.CONSUMER:
        raise AppError(
            403,
            "FORBIDDEN",
            "Staff can only open accounts for consumers.",
        )
    if actor.role == UserRole.MANAGER and owner.role not in {
        UserRole.STAFF,
        UserRole.CONSUMER,
    }:
        raise AppError(403, "FORBIDDEN", "You cannot open an account for this user.")
    if owner.role == UserRole.CONSUMER and owner.kyc_status != KycStatus.VERIFIED:
        raise AppError(
            409,
            "KYC_REQUIRED",
            "The customer must complete KYC verification before an account is opened.",
        )

    currency = payload.normalized_currency()
    settings = await get_bank_settings(session)
    limit = payload.daily_transfer_limit or settings.default_daily_transfer_limit

    account: BankAccount | None = None
    for _ in range(8):
        candidate = BankAccount(
            account_number=_generate_account_number(),
            user_id=owner.id,
            account_type=payload.account_type,
            balance=Decimal("0.0000"),
            currency=currency,
            status=AccountStatus.ACTIVE,
            daily_transfer_limit=limit,
        )
        exists = await session.scalar(
            select(BankAccount.id).where(
                BankAccount.account_number == candidate.account_number
            )
        )
        if exists is None:
            account = candidate
            break
    if account is None:
        raise AppError(500, "ACCOUNT_NUMBER_EXHAUSTED", "Could not allocate an account number.")

    session.add(account)
    await session.flush()
    await log_action(
        session,
        actor_id=actor.id,
        action="ACCOUNT_OPENED",
        target_type="account",
        target_id=str(account.id),
        metadata={
            "account_number": account.account_number,
            "user_id": str(owner.id),
            "type": account.account_type.value,
            "currency": currency,
        },
        ip_address=client_ip(request),
    )
    await session.commit()
    return AccountPublic.model_validate(await _load_account(session, account.id))


@router.get("/lookup", response_model=AccountLookup)
async def lookup_account(
    account_number: str = Query(min_length=4, max_length=20),
    _: User = Depends(get_ready_user),
    session: AsyncSession = Depends(get_db),
) -> AccountLookup:
    """Resolve an account number to a transfer destination.

    Only the fields required to confirm a transfer are returned, so this does
    not become an account-enumeration endpoint for balances.
    """

    account = await session.scalar(
        select(BankAccount)
        .where(BankAccount.account_number == account_number.strip().upper())
        .options(joinedload(BankAccount.user))
    )
    if account is None:
        raise AppError(404, "ACCOUNT_NOT_FOUND", "No account matches that number.")
    return AccountLookup(
        id=account.id,
        account_number=account.account_number,
        owner_name=account.user.full_name if account.user else "Account holder",
        status=account.status,
        currency=account.currency,
    )


@router.get("/{account_id}", response_model=AccountPublic)
async def get_account(
    account_id: uuid.UUID,
    actor: User = Depends(get_ready_user),
    session: AsyncSession = Depends(get_db),
) -> AccountPublic:
    account = await _load_account(session, account_id)
    if not _can_view(actor, account):
        raise AppError(403, "FORBIDDEN", "You cannot view this account.")
    return AccountPublic.model_validate(account)


@router.get("/{account_id}/statement")
async def download_statement(
    account_id: uuid.UUID,
    actor: User = Depends(get_ready_user),
    session: AsyncSession = Depends(get_db),
    date_from: date | None = Query(default=None),
    date_to: date | None = Query(default=None),
    format: Literal["pdf", "csv"] = Query(default="pdf"),
) -> Response:
    """Download a statement for a visible account as PDF or CSV.

    The statement lists the ledger entries in the period and the closing
    balance. Pending entries are included with their status so the customer sees
    the full picture without the balance being affected.
    """

    account = await _load_account(session, account_id)
    if not _can_view(actor, account):
        raise AppError(403, "FORBIDDEN", "You cannot view this account.")

    start = datetime.combine(date_from, time.min) if date_from else None
    end = datetime.combine(date_to, time.max) if date_to else None

    filters = [
        or_(
            Transaction.from_account_id == account.id,
            Transaction.to_account_id == account.id,
        )
    ]
    if start is not None:
        filters.append(Transaction.created_at >= start)
    if end is not None:
        filters.append(Transaction.created_at <= end)

    rows = list(
        (
            await session.scalars(
                select(Transaction)
                .where(*filters)
                .order_by(Transaction.created_at.asc())
            )
        ).all()
    )

    period = "All time"
    if date_from or date_to:
        period = f"{date_from or 'start'} to {date_to or 'today'}"

    opening_balance, balances = statement_service.statement_balances(account, rows)
    header = statement_service.build_statement_text(
        account, period, account.balance, opening_balance
    )
    table = statement_service.build_statement_rows(account, rows, balances)
    filename = statement_service.statement_filename(account.account_number)

    if format == "csv":
        body = statement_service.render_csv(table)
        return Response(
            content=body,
            media_type="text/csv",
            headers={"Content-Disposition": f'attachment; filename="{filename}.csv"'},
        )

    pdf_rows = table[1:]
    body = statement_service.render_pdf(header, [table[0], *pdf_rows], columns=7)
    return Response(
        content=body,
        media_type="application/pdf",
        headers={"Content-Disposition": f'attachment; filename="{filename}.pdf"'},
    )


@router.patch("/{account_id}", response_model=AccountPublic)
async def update_account(
    account_id: uuid.UUID,
    payload: AccountUpdate,
    request: Request,
    actor: ManagerOnly,
    session: AsyncSession = Depends(get_db),
) -> AccountPublic:
    account = await _load_account(session, account_id)
    changes = payload.model_dump(exclude_unset=True)

    if "status" in changes:
        new_status = changes["status"]
        if account.status == AccountStatus.CLOSED and new_status != AccountStatus.CLOSED:
            raise AppError(409, "ACCOUNT_CLOSED", "Closed accounts cannot be reopened.")
        if new_status == AccountStatus.CLOSED and account.balance != 0:
            raise AppError(
                409,
                "BALANCE_NOT_ZERO",
                "An account can only be closed with a zero balance.",
            )
        account.status = new_status

    if "daily_transfer_limit" in changes:
        account.daily_transfer_limit = changes["daily_transfer_limit"]

    await log_action(
        session,
        actor_id=actor.id,
        action="ACCOUNT_UPDATED",
        target_type="account",
        target_id=str(account.id),
        metadata={
            "fields": sorted(changes),
            "status": account.status.value,
            "daily_transfer_limit": format(account.daily_transfer_limit, "f"),
        },
        ip_address=client_ip(request),
    )
    await session.commit()
    return AccountPublic.model_validate(await _load_account(session, account.id))
