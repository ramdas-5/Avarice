"""Notifications, beneficiaries, KYC documents, and financial reports."""

from __future__ import annotations

import uuid
from datetime import UTC, datetime
from typing import Annotated

from fastapi import APIRouter, Depends, Query, Request
from sqlalchemy import func, select, update
from sqlalchemy.ext.asyncio import AsyncSession
from sqlalchemy.orm import joinedload

from app.api.deps import get_ready_user, require_roles
from app.core.errors import AppError
from app.db.session import get_db
from app.models import (
    BankAccount,
    Beneficiary,
    BeneficiaryStatus,
    KycDocument,
    KycDocumentStatus,
    KycStatus,
    Notification,
    User,
    UserRole,
)
from app.schemas.common import Message, Page
from app.schemas.reports import ReportSummary
from app.schemas.services import (
    BeneficiaryCreate,
    BeneficiaryPublic,
    BeneficiaryUpdate,
    KycDecision,
    KycDocumentCreate,
    KycDocumentPublic,
    NotificationPublic,
    NotificationUnreadCount,
)
from app.services import reports as report_service
from app.services.audit import client_ip, log_action
from app.services.notifications import notify

router = APIRouter()

ConsumerOnly = Annotated[User, Depends(require_roles(UserRole.CONSUMER))]
Officer = Annotated[
    User, Depends(require_roles(UserRole.ADMIN, UserRole.MANAGER, UserRole.STAFF))
]
ReportRole = Annotated[
    User, Depends(require_roles(UserRole.ADMIN, UserRole.MANAGER))
]


# ---------------------------------------------------------------------------
# Notifications
# ---------------------------------------------------------------------------
@router.get("/notifications", response_model=Page[NotificationPublic])
async def list_notifications(
    actor: User = Depends(get_ready_user),
    session: AsyncSession = Depends(get_db),
    page: int = Query(default=1, ge=1),
    page_size: int = Query(default=25, ge=1, le=100),
    unread_only: bool = Query(default=False),
) -> Page[NotificationPublic]:
    filters = [Notification.user_id == actor.id]
    if unread_only:
        filters.append(Notification.is_read.is_(False))
    total = await session.scalar(select(func.count(Notification.id)).where(*filters)) or 0
    rows = list(
        (
            await session.scalars(
                select(Notification)
                .where(*filters)
                .order_by(Notification.created_at.desc())
                .offset((page - 1) * page_size)
                .limit(page_size)
            )
        ).all()
    )
    return Page.build(
        [NotificationPublic.model_validate(row) for row in rows], total, page, page_size
    )


@router.get("/notifications/unread-count", response_model=NotificationUnreadCount)
async def unread_count(
    actor: User = Depends(get_ready_user),
    session: AsyncSession = Depends(get_db),
) -> NotificationUnreadCount:
    count = (
        await session.scalar(
            select(func.count(Notification.id)).where(
                Notification.user_id == actor.id, Notification.is_read.is_(False)
            )
        )
        or 0
    )
    return NotificationUnreadCount(unread=int(count))


@router.post("/notifications/{notification_id}/read", response_model=NotificationPublic)
async def mark_read(
    notification_id: uuid.UUID,
    actor: User = Depends(get_ready_user),
    session: AsyncSession = Depends(get_db),
) -> NotificationPublic:
    notification = await session.get(Notification, notification_id)
    if notification is None or notification.user_id != actor.id:
        raise AppError(404, "NOTIFICATION_NOT_FOUND", "Notification was not found.")
    notification.is_read = True
    await session.commit()
    return NotificationPublic.model_validate(notification)


@router.post("/notifications/read-all", response_model=Message)
async def mark_all_read(
    actor: User = Depends(get_ready_user),
    session: AsyncSession = Depends(get_db),
) -> Message:
    await session.execute(
        update(Notification)
        .where(Notification.user_id == actor.id, Notification.is_read.is_(False))
        .values(is_read=True)
    )
    await session.commit()
    return Message(message="All notifications marked as read.")


# ---------------------------------------------------------------------------
# Beneficiaries
# ---------------------------------------------------------------------------
@router.get("/beneficiaries", response_model=Page[BeneficiaryPublic])
async def list_beneficiaries(
    actor: User = Depends(get_ready_user),
    session: AsyncSession = Depends(get_db),
    page: int = Query(default=1, ge=1),
    page_size: int = Query(default=50, ge=1, le=100),
) -> Page[BeneficiaryPublic]:
    if actor.role == UserRole.CONSUMER:
        filters = [Beneficiary.consumer_id == actor.id]
    elif actor.role == UserRole.ADMIN:
        filters = []
    else:
        filters = [
            Beneficiary.consumer_id.in_(
                select(User.id).where(User.role == UserRole.CONSUMER)
            )
        ]
    total = await session.scalar(select(func.count(Beneficiary.id)).where(*filters)) or 0
    rows = list(
        (
            await session.scalars(
                select(Beneficiary)
                .where(*filters)
                .order_by(Beneficiary.created_at.desc())
                .offset((page - 1) * page_size)
                .limit(page_size)
            )
        ).all()
    )
    return Page.build(
        [BeneficiaryPublic.model_validate(row) for row in rows], total, page, page_size
    )


@router.post("/beneficiaries", response_model=BeneficiaryPublic, status_code=201)
async def create_beneficiary(
    payload: BeneficiaryCreate,
    request: Request,
    actor: ConsumerOnly,
    session: AsyncSession = Depends(get_db),
) -> BeneficiaryPublic:
    duplicate = await session.scalar(
        select(Beneficiary.id).where(
            Beneficiary.consumer_id == actor.id,
            Beneficiary.account_number == payload.account_number,
        )
    )
    if duplicate is not None:
        raise AppError(409, "BENEFICIARY_EXISTS", "This payee is already saved.")

    beneficiary = Beneficiary(
        consumer_id=actor.id,
        beneficiary_name=payload.beneficiary_name,
        account_number=payload.account_number,
        bank_name=payload.bank_name,
        status=BeneficiaryStatus.ACTIVE,
    )
    session.add(beneficiary)
    await session.flush()
    await log_action(
        session,
        actor_id=actor.id,
        action="BENEFICIARY_CREATED",
        target_type="beneficiary",
        target_id=str(beneficiary.id),
        metadata={
            "beneficiary_name": beneficiary.beneficiary_name,
            "account_number": beneficiary.account_number,
        },
        ip_address=client_ip(request),
    )
    await session.commit()
    return BeneficiaryPublic.model_validate(beneficiary)


@router.patch("/beneficiaries/{beneficiary_id}", response_model=BeneficiaryPublic)
async def update_beneficiary(
    beneficiary_id: uuid.UUID,
    payload: BeneficiaryUpdate,
    actor: ConsumerOnly,
    session: AsyncSession = Depends(get_db),
) -> BeneficiaryPublic:
    beneficiary = await session.get(Beneficiary, beneficiary_id)
    if beneficiary is None or beneficiary.consumer_id != actor.id:
        raise AppError(404, "BENEFICIARY_NOT_FOUND", "Payee was not found.")
    for field, value in payload.model_dump(exclude_unset=True).items():
        setattr(beneficiary, field, value)
    await session.commit()
    return BeneficiaryPublic.model_validate(beneficiary)


@router.delete("/beneficiaries/{beneficiary_id}", response_model=Message)
async def delete_beneficiary(
    beneficiary_id: uuid.UUID,
    actor: ConsumerOnly,
    session: AsyncSession = Depends(get_db),
) -> Message:
    beneficiary = await session.get(Beneficiary, beneficiary_id)
    if beneficiary is None or beneficiary.consumer_id != actor.id:
        raise AppError(404, "BENEFICIARY_NOT_FOUND", "Payee was not found.")
    await session.delete(beneficiary)
    await session.commit()
    return Message(message="Payee removed.")


# ---------------------------------------------------------------------------
# KYC documents
# ---------------------------------------------------------------------------
@router.get("/kyc-documents", response_model=Page[KycDocumentPublic])
async def list_kyc_documents(
    actor: User = Depends(get_ready_user),
    session: AsyncSession = Depends(get_db),
    page: int = Query(default=1, ge=1),
    page_size: int = Query(default=25, ge=1, le=100),
    status: KycDocumentStatus | None = Query(default=None),
) -> Page[KycDocumentPublic]:
    if actor.role == UserRole.CONSUMER:
        filters = [KycDocument.consumer_id == actor.id]
    elif actor.role == UserRole.ADMIN:
        filters = []
    else:
        filters = [
            KycDocument.consumer_id.in_(
                select(User.id).where(User.role == UserRole.CONSUMER)
            )
        ]
    if status is not None:
        filters.append(KycDocument.verification_status == status)

    total = await session.scalar(select(func.count(KycDocument.id)).where(*filters)) or 0
    rows = list(
        (
            await session.scalars(
                select(KycDocument)
                .options(joinedload(KycDocument.consumer))
                .where(*filters)
                .order_by(KycDocument.created_at.desc())
                .offset((page - 1) * page_size)
                .limit(page_size)
            )
        ).all()
    )
    return Page.build(
        [KycDocumentPublic.model_validate(row) for row in rows], total, page, page_size
    )


@router.post("/kyc-documents", response_model=KycDocumentPublic, status_code=201)
async def submit_kyc_document(
    payload: KycDocumentCreate,
    request: Request,
    actor: ConsumerOnly,
    session: AsyncSession = Depends(get_db),
) -> KycDocumentPublic:
    if actor.kyc_status == KycStatus.VERIFIED:
        raise AppError(409, "KYC_ALREADY_VERIFIED", "Your KYC is already verified.")
    document = KycDocument(
        consumer_id=actor.id,
        document_type=payload.document_type,
        document_reference=payload.document_reference.strip(),
        verification_status=KycDocumentStatus.PENDING,
    )
    session.add(document)
    await session.flush()
    await log_action(
        session,
        actor_id=actor.id,
        action="KYC_DOCUMENT_SUBMITTED",
        target_type="kyc_document",
        target_id=str(document.id),
        metadata={"document_type": document.document_type.value},
        ip_address=client_ip(request),
    )
    await session.commit()
    stored = await session.scalar(
        select(KycDocument)
        .options(joinedload(KycDocument.consumer))
        .where(KycDocument.id == document.id)
    )
    assert stored is not None
    return KycDocumentPublic.model_validate(stored)


@router.post("/kyc-documents/{document_id}/decision", response_model=KycDocumentPublic)
async def decide_kyc_document(
    document_id: uuid.UUID,
    payload: KycDecision,
    request: Request,
    actor: Officer,
    session: AsyncSession = Depends(get_db),
) -> KycDocumentPublic:
    document = await session.get(KycDocument, document_id)
    if document is None:
        raise AppError(404, "DOCUMENT_NOT_FOUND", "KYC document was not found.")
    if document.verification_status != KycDocumentStatus.PENDING:
        raise AppError(409, "DOCUMENT_DECIDED", "This document was already reviewed.")
    if document.consumer_id == actor.id:
        raise AppError(403, "SEGREGATION_OF_DUTIES", "You cannot verify your own document.")

    document.verification_status = KycDocumentStatus(payload.status)
    document.reviewer_note = payload.note
    document.verified_by_id = actor.id
    document.verified_at = datetime.now(UTC)

    consumer = await session.get(User, document.consumer_id)
    if consumer is not None:
        if payload.status == "VERIFIED":
            consumer.kyc_status = KycStatus.VERIFIED
            consumer.kyc_verified_at = document.verified_at
            consumer.kyc_verified_by_id = actor.id
            notify(
                session,
                user_id=consumer.id,
                title="KYC verified",
                message="Your identity documents were verified. All services are unlocked.",
                category="KYC",
            )
        else:
            consumer.kyc_status = KycStatus.REJECTED
            notify(
                session,
                user_id=consumer.id,
                title="KYC document rejected",
                message=payload.note or "One of your documents was rejected. Please resubmit.",
                category="KYC",
            )
    await log_action(
        session,
        actor_id=actor.id,
        action=f"KYC_DOCUMENT_{payload.status}",
        target_type="kyc_document",
        target_id=str(document.id),
        metadata={"consumer_id": str(document.consumer_id), "note": payload.note},
        ip_address=client_ip(request),
    )
    await session.commit()
    stored = await session.scalar(
        select(KycDocument)
        .options(joinedload(KycDocument.consumer))
        .where(KycDocument.id == document.id)
    )
    assert stored is not None
    return KycDocumentPublic.model_validate(stored)
# ---------------------------------------------------------------------------
@router.get("/reports/summary", response_model=ReportSummary)
async def reports_summary(
    actor: ReportRole,
    session: AsyncSession = Depends(get_db),
    days: int = Query(default=30, ge=7, le=365),
) -> ReportSummary:
    return await report_service.build_reports(session, actor=actor, days=days)


@router.get("/reports/branch-customers", response_model=Page[dict])
async def branch_customers(
    _: ReportRole,
    session: AsyncSession = Depends(get_db),
    branch_id: uuid.UUID | None = Query(default=None),
    page: int = Query(default=1, ge=1),
    page_size: int = Query(default=25, ge=1, le=100),
) -> Page[dict]:
    """Account holders per branch with their active balance."""

    stmt = (
        select(
            User.id,
            User.full_name,
            User.email,
            BankAccount.account_number,
            BankAccount.balance,
            BankAccount.status,
        )
        .select_from(User)
        .outerjoin(BankAccount, BankAccount.user_id == User.id)
        .where(User.role == UserRole.CONSUMER)
    )
    if branch_id is not None:
        stmt = stmt.where(User.branch_id == branch_id)
    rows = (await session.execute(stmt.order_by(User.full_name))).all()
    items = [
        {
            "user_id": str(row[0]),
            "full_name": row[1],
            "email": row[2],
            "account_number": row[3],
            "balance": format(row[4], "f") if row[4] is not None else None,
            "account_status": row[5].value if row[5] is not None else None,
        }
        for row in rows
    ]
    start = (page - 1) * page_size
    return Page.build(items[start : start + page_size], len(items), page, page_size)
