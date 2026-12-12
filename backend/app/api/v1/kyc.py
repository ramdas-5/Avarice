"""Three-step KYC application endpoints.

Step 1 saves personal details, step 2 uploads the identity documents, and step
3 records the signed declaration. Customers own one application; officers
(STAFF, MANAGER, ADMIN) can read every submitted application, its details and
the uploaded files, then verify or reject it.

Uploaded files are stored in the database (`kyc_documents.file_data`) so they
survive redeploys on hosts without a persistent disk. Files are capped at
`MAX_UPLOAD_BYTES`.
"""

from __future__ import annotations

import re
import uuid
from datetime import UTC, datetime
from typing import Annotated

from fastapi import APIRouter, Depends, File, Form, Query, Request, Response, UploadFile
from sqlalchemy import func, select
from sqlalchemy.ext.asyncio import AsyncSession
from sqlalchemy.orm import joinedload, selectinload

from app.api.deps import get_ready_user, require_roles
from app.core.errors import AppError
from app.db.session import get_db
from app.models import (
    KycApplication,
    KycApplicationStatus,
    KycDocument,
    KycDocumentStatus,
    KycDocumentType,
    KycStatus,
    User,
    UserRole,
)
from app.schemas.common import Message, Page
from app.schemas.kyc import (
    KycApplicationDecision,
    KycApplicationDetails,
    KycApplicationPublic,
    KycApplicationSubmit,
    KycRequirements,
)
from app.schemas.services import KycDocumentPublic
from app.services.audit import client_ip, log_action
from app.services.notifications import notify

router = APIRouter()

ConsumerOnly = Annotated[User, Depends(require_roles(UserRole.CONSUMER))]
Officer = Annotated[
    User, Depends(require_roles(UserRole.ADMIN, UserRole.MANAGER, UserRole.STAFF))
]

REQUIRED_DOCUMENTS: tuple[KycDocumentType, ...] = (
    KycDocumentType.AADHAAR_CARD,
    KycDocumentType.PAN_CARD,
    KycDocumentType.RESIDENTIAL_CERTIFICATE,
)
OPTIONAL_DOCUMENTS: tuple[KycDocumentType, ...] = (
    KycDocumentType.PASSPORT,
    KycDocumentType.NATIONAL_ID,
    KycDocumentType.DRIVING_LICENSE,
    KycDocumentType.UTILITY_BILL,
    KycDocumentType.OTHER,
)
MAX_UPLOAD_BYTES = 5 * 1024 * 1024
ACCEPTED_FILE_TYPES = (
    "application/pdf",
    "image/jpeg",
    "image/png",
    "image/webp",
)
_EDITABLE = {KycApplicationStatus.DRAFT, KycApplicationStatus.REJECTED}


def _now() -> datetime:
    return datetime.now(UTC)


# Every relation `KycApplicationPublic` reads must be eager-loaded: the session
# is async, so a lazy load raises instead of fetching the row on demand.
_APPLICATION_OPTIONS = (
    selectinload(KycApplication.documents).joinedload(KycDocument.consumer),
    joinedload(KycApplication.consumer),
    joinedload(KycApplication.staff_reviewed_by),
    joinedload(KycApplication.reviewed_by),
)


async def _load_application(
    session: AsyncSession, consumer_id: uuid.UUID
) -> KycApplication | None:
    return await session.scalar(
        select(KycApplication)
        .options(*_APPLICATION_OPTIONS)
        .where(KycApplication.consumer_id == consumer_id)
    )


async def _reload_application(
    session: AsyncSession, application_id: uuid.UUID
) -> KycApplicationPublic:
    """Re-read one application with every relation the response needs."""

    application = await session.scalar(
        select(KycApplication)
        .options(*_APPLICATION_OPTIONS)
        .where(KycApplication.id == application_id)
    )
    assert application is not None
    return KycApplicationPublic.model_validate(application)


async def _get_or_create_application(
    session: AsyncSession, consumer: User
) -> KycApplication:
    application = await _load_application(session, consumer.id)
    if application is not None:
        return application

    application = KycApplication(
        consumer_id=consumer.id,
        status=KycApplicationStatus.DRAFT,
        full_name=consumer.full_name,
        phone=consumer.phone,
    )
    session.add(application)
    await session.flush()
    return application


def _require_editable(application: KycApplication) -> None:
    if application.status not in _EDITABLE:
        if application.status in (
            KycApplicationStatus.SUBMITTED,
            KycApplicationStatus.STAFF_APPROVED,
        ):
            raise AppError(
                409,
                "KYC_UNDER_REVIEW",
                "Your KYC application is under review and cannot be changed.",
            )
        raise AppError(
            409,
            "KYC_ALREADY_VERIFIED",
            "Your KYC is already verified. No changes are allowed.",
        )


def _restart_if_account_rejected(actor: User, application: KycApplication) -> None:
    """An account an officer rejected may correct the form and apply again."""

    if actor.kyc_status != KycStatus.REJECTED:
        return
    if application.status in (
        KycApplicationStatus.DRAFT,
        KycApplicationStatus.REJECTED,
    ):
        return

    application.status = KycApplicationStatus.REJECTED
    application.review_note = (
        application.review_note
        or "Your KYC was rejected. Correct the form and submit it again."
    )
    for document in application.documents:
        document.verification_status = KycDocumentStatus.REJECTED


@router.get("/requirements", response_model=KycRequirements)
async def kyc_requirements(actor: User = Depends(get_ready_user)) -> KycRequirements:
    """Which documents the KYC form asks for and what files it accepts."""

    return KycRequirements(
        required_documents=list(REQUIRED_DOCUMENTS),
        optional_documents=list(OPTIONAL_DOCUMENTS),
        max_file_size_mb=MAX_UPLOAD_BYTES // (1024 * 1024),
        accepted_file_types=list(ACCEPTED_FILE_TYPES),
    )


@router.get("/application", response_model=KycApplicationPublic | None)
async def get_my_application(
    actor: ConsumerOnly,
    session: AsyncSession = Depends(get_db),
) -> KycApplicationPublic | None:
    application = await _load_application(session, actor.id)
    if application is None:
        return None
    return KycApplicationPublic.model_validate(application)


@router.put("/application", response_model=KycApplicationPublic)
async def save_my_details(
    payload: KycApplicationDetails,
    request: Request,
    actor: ConsumerOnly,
    session: AsyncSession = Depends(get_db),
) -> KycApplicationPublic:
    """Step 1: save the personal details of the KYC form."""

    application = await _get_or_create_application(session, actor)
    _restart_if_account_rejected(actor, application)
    _require_editable(application)

    for field, value in payload.model_dump().items():
        setattr(application, field, value)
    if application.status == KycApplicationStatus.REJECTED:
        # Correcting a rejected application restarts the review.
        application.status = KycApplicationStatus.DRAFT

    await log_action(
        session,
        actor_id=actor.id,
        action="KYC_DETAILS_SAVED",
        target_type="kyc_application",
        target_id=str(application.id),
        metadata={"consumer_id": str(actor.id)},
        ip_address=client_ip(request),
    )
    await session.commit()
    refreshed = await _load_application(session, actor.id)
    assert refreshed is not None
    return KycApplicationPublic.model_validate(refreshed)


@router.post("/documents", response_model=KycDocumentPublic, status_code=201)
async def upload_my_document(
    request: Request,
    actor: ConsumerOnly,
    document_type: Annotated[KycDocumentType, Form()],
    file: Annotated[UploadFile, File()],
    session: AsyncSession = Depends(get_db),
) -> KycDocumentPublic:
    """Step 2: upload one identity document."""

    application = await _get_or_create_application(session, actor)
    _restart_if_account_rejected(actor, application)
    _require_editable(application)

    content_type = (file.content_type or "").lower()
    if content_type not in ACCEPTED_FILE_TYPES:
        raise AppError(
            422,
            "UNSUPPORTED_FILE_TYPE",
            "Upload a PDF, JPG, PNG or WebP file.",
        )

    if file.size is not None and file.size > MAX_UPLOAD_BYTES:
        raise AppError(
            413,
            "FILE_TOO_LARGE",
            f"Each file must be {MAX_UPLOAD_BYTES // (1024 * 1024)} MB or smaller.",
        )

    data = await file.read()
    if not data:
        raise AppError(422, "EMPTY_FILE", "The uploaded file is empty.")
    if len(data) > MAX_UPLOAD_BYTES:
        raise AppError(
            413,
            "FILE_TOO_LARGE",
            f"Each file must be {MAX_UPLOAD_BYTES // (1024 * 1024)} MB or smaller.",
        )

    file_name = (file.filename or "document").strip()[:255]

    # One file per document type: a re-upload replaces the previous file.
    existing = await session.scalar(
        select(KycDocument).where(
            KycDocument.consumer_id == actor.id,
            KycDocument.document_type == document_type,
        )
    )
    if existing is not None:
        await session.delete(existing)
        await session.flush()

    document = KycDocument(
        consumer_id=actor.id,
        application_id=application.id,
        document_type=document_type,
        document_reference=file_name[:120],
        file_name=file_name,
        content_type=content_type,
        file_size=len(data),
        file_data=data,
        verification_status=KycDocumentStatus.PENDING,
    )
    session.add(document)
    await session.flush()

    await log_action(
        session,
        actor_id=actor.id,
        action="KYC_DOCUMENT_UPLOADED",
        target_type="kyc_document",
        target_id=str(document.id),
        metadata={
            "document_type": document_type.value,
            "file_name": file_name,
            "file_size": len(data),
            "replaced": existing is not None,
        },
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


@router.delete("/documents/{document_id}", response_model=Message)
async def delete_my_document(
    document_id: uuid.UUID,
    actor: ConsumerOnly,
    session: AsyncSession = Depends(get_db),
) -> Message:
    document = await session.get(KycDocument, document_id)
    if document is None or document.consumer_id != actor.id:
        raise AppError(404, "DOCUMENT_NOT_FOUND", "Document was not found.")
    application = await _load_application(session, actor.id)
    if application is not None:
        _require_editable(application)
    await session.delete(document)
    await session.commit()
    return Message(message="Document removed.")


@router.get("/documents/{document_id}/file")
async def download_document_file(
    document_id: uuid.UUID,
    actor: User = Depends(get_ready_user),
    session: AsyncSession = Depends(get_db),
) -> Response:
    """Serve the uploaded file to its owner or to an officer."""

    document = await session.get(KycDocument, document_id)
    if document is None:
        raise AppError(404, "DOCUMENT_NOT_FOUND", "Document was not found.")
    if actor.role == UserRole.CONSUMER and document.consumer_id != actor.id:
        raise AppError(403, "FORBIDDEN", "You cannot view this document.")
    if document.file_data is None:
        raise AppError(
            404,
            "FILE_NOT_STORED",
            "This document was recorded without a file upload.",
        )

    file_name = re.sub(r'["\\\r\n]', "_", document.file_name or "document")
    return Response(
        content=document.file_data,
        media_type=document.content_type or "application/octet-stream",
        headers={
            "Content-Disposition": f'inline; filename="{file_name}"',
            "Cache-Control": "private, no-store",
        },
    )


def _missing_details(application: KycApplication) -> list[str]:
    required = (
        "full_name",
        "date_of_birth",
        "gender",
        "father_name",
        "phone",
        "address_line1",
        "city",
        "state",
        "postal_code",
        "country",
        "occupation",
        "annual_income",
        "source_of_funds",
        "pan_number",
        "aadhaar_number",
    )
    return [field for field in required if getattr(application, field) in (None, "")]


@router.post("/application/submit", response_model=KycApplicationPublic)
async def submit_my_application(
    payload: KycApplicationSubmit,
    request: Request,
    actor: ConsumerOnly,
    session: AsyncSession = Depends(get_db),
) -> KycApplicationPublic:
    """Step 3: accept the declaration and send the form for review."""

    application = await _get_or_create_application(session, actor)
    _restart_if_account_rejected(actor, application)
    _require_editable(application)

    missing = _missing_details(application)
    if missing:
        raise AppError(
            422,
            "KYC_DETAILS_INCOMPLETE",
            "Fill in every personal detail before you submit.",
            details=missing,
        )

    uploaded = {
        document.document_type
        for document in application.documents
        if document.file_data is not None
    }
    missing_documents = [
        document_type.value
        for document_type in REQUIRED_DOCUMENTS
        if document_type not in uploaded
    ]
    if missing_documents:
        raise AppError(
            422,
            "KYC_DOCUMENTS_MISSING",
            "Upload every required document before you submit.",
            details=missing_documents,
        )

    application.declaration_accepted = True
    application.declaration_name = payload.declaration_name.strip()
    application.declaration_accepted_at = _now()
    application.status = KycApplicationStatus.SUBMITTED
    application.submitted_at = _now()
    application.reviewed_by_id = None
    application.reviewed_at = None

    for document in application.documents:
        document.verification_status = KycDocumentStatus.PENDING
        document.reviewer_note = None

    actor.kyc_status = KycStatus.PENDING
    actor.kyc_verified_at = None

    notify(
        session,
        user_id=actor.id,
        title="KYC application submitted",
        message=(
            "Your KYC form was submitted. Staff and managers can now review "
            "your details and documents."
        ),
        category="KYC",
    )
    await log_action(
        session,
        actor_id=actor.id,
        action="KYC_APPLICATION_SUBMITTED",
        target_type="kyc_application",
        target_id=str(application.id),
        metadata={
            "consumer_id": str(actor.id),
            "documents": sorted(item.value for item in uploaded),
        },
        ip_address=client_ip(request),
    )
    await session.commit()

    refreshed = await _load_application(session, actor.id)
    assert refreshed is not None
    return KycApplicationPublic.model_validate(refreshed)


@router.get("/applications", response_model=Page[KycApplicationPublic])
async def list_applications(
    actor: Officer,
    session: AsyncSession = Depends(get_db),
    page: int = Query(default=1, ge=1),
    page_size: int = Query(default=25, ge=1, le=100),
    status: KycApplicationStatus | None = Query(default=None),
    q: str | None = Query(default=None, max_length=100),
) -> Page[KycApplicationPublic]:
    """Officer queue: every submitted KYC form with details and documents."""

    filters = []
    if status is not None:
        filters.append(KycApplication.status == status)
    else:
        filters.append(KycApplication.status != KycApplicationStatus.DRAFT)
    if q:
        needle = f"%{q.strip()}%"
        filters.append(
            KycApplication.full_name.ilike(needle)
            | KycApplication.consumer.has(User.full_name.ilike(needle))
        )

    total = (
        await session.scalar(select(func.count(KycApplication.id)).where(*filters)) or 0
    )
    rows = list(
        (
            await session.scalars(
                select(KycApplication)
                .options(*_APPLICATION_OPTIONS)
                .where(*filters)
                .order_by(KycApplication.submitted_at.desc().nullslast())
                .offset((page - 1) * page_size)
                .limit(page_size)
            )
        ).all()
    )
    return Page.build(
        [KycApplicationPublic.model_validate(row) for row in rows],
        total,
        page,
        page_size,
    )


@router.get("/applications/{application_id}", response_model=KycApplicationPublic)
async def get_application(
    application_id: uuid.UUID,
    actor: User = Depends(get_ready_user),
    session: AsyncSession = Depends(get_db),
) -> KycApplicationPublic:
    application = await session.scalar(
        select(KycApplication)
        .options(*_APPLICATION_OPTIONS)
        .where(KycApplication.id == application_id)
    )
    if application is None:
        raise AppError(404, "KYC_APPLICATION_NOT_FOUND", "Application was not found.")
    if actor.role == UserRole.CONSUMER and application.consumer_id != actor.id:
        raise AppError(403, "FORBIDDEN", "You cannot view this application.")
    return KycApplicationPublic.model_validate(application)


@router.post("/applications/{application_id}/decision", response_model=KycApplicationPublic)
async def decide_application(
    application_id: uuid.UUID,
    payload: KycApplicationDecision,
    request: Request,
    actor: Officer,
    session: AsyncSession = Depends(get_db),
) -> KycApplicationPublic:
    application = await session.scalar(
        select(KycApplication)
        .options(selectinload(KycApplication.documents))
        .where(KycApplication.id == application_id)
    )
    if application is None:
        raise AppError(404, "KYC_APPLICATION_NOT_FOUND", "Application was not found.")
    if application.consumer_id == actor.id:
        raise AppError(403, "SEGREGATION_OF_DUTIES", "You cannot review your own KYC.")
    if application.status not in (
        KycApplicationStatus.SUBMITTED,
        KycApplicationStatus.STAFF_APPROVED,
    ):
        raise AppError(
            409,
            "APPLICATION_NOT_PENDING",
            "Only an application that waits for a decision can be decided.",
        )

    now = _now()
    note = (payload.note or "").strip() or None
    consumer = await session.get(User, application.consumer_id)

    # ----- First approval: staff -----------------------------------------
    if payload.status == "STAFF_APPROVED":
        if actor.role not in (UserRole.STAFF, UserRole.ADMIN):
            raise AppError(
                403,
                "MANAGER_WAIT_FOR_STAFF",
                "Wait for staff approval. A manager gives only the last approval.",
            )
        if application.status != KycApplicationStatus.SUBMITTED:
            raise AppError(
                409,
                "ALREADY_STAFF_APPROVED",
                "Staff already approved this application.",
            )

        application.status = KycApplicationStatus.STAFF_APPROVED
        application.staff_reviewed_by_id = actor.id
        application.staff_reviewed_at = now
        application.staff_note = note

        if consumer is not None:
            notify(
                session,
                user_id=consumer.id,
                title="KYC checked by staff",
                message=(
                    "Staff checked your KYC form. A manager will now give the "
                    "last approval."
                ),
                category="KYC",
            )

        await log_action(
            session,
            actor_id=actor.id,
            action="KYC_APPLICATION_STAFF_APPROVED",
            target_type="kyc_application",
            target_id=str(application.id),
            metadata={
                "consumer_id": str(application.consumer_id),
                "note": note,
            },
            ip_address=client_ip(request),
        )
        await session.commit()
        return await _reload_application(session, application_id)

    # ----- Last approval (manager) or rejection ---------------------------
    verified = payload.status == "VERIFIED"
    if verified:
        if actor.role == UserRole.STAFF:
            raise AppError(
                403,
                "MANAGER_APPROVAL_REQUIRED",
                "Only a manager can give the last approval.",
            )
        if application.status != KycApplicationStatus.STAFF_APPROVED:
            raise AppError(
                409,
                "WAITING_FOR_STAFF_APPROVAL",
                "Wait for staff approval before the last approval.",
            )
        if application.staff_reviewed_by_id == actor.id:
            raise AppError(
                403,
                "SEGREGATION_OF_DUTIES",
                "Another officer must give the last approval.",
            )

    application.status = (
        KycApplicationStatus.VERIFIED if verified else KycApplicationStatus.REJECTED
    )
    application.reviewed_by_id = actor.id
    application.reviewed_at = now
    application.review_note = note

    document_status = (
        KycDocumentStatus.VERIFIED if verified else KycDocumentStatus.REJECTED
    )
    for document in application.documents:
        document.verification_status = document_status
        document.reviewer_note = application.review_note
        document.verified_by_id = actor.id
        document.verified_at = now

    if consumer is not None:
        consumer.kyc_status = KycStatus.VERIFIED if verified else KycStatus.REJECTED
        consumer.kyc_verified_at = now if verified else None
        consumer.kyc_verified_by_id = actor.id
        notify(
            session,
            user_id=consumer.id,
            title="KYC verified" if verified else "KYC application rejected",
            message=(
                "Your identity documents were verified. All services are unlocked."
                if verified
                else (
                    application.review_note
                    or "Your KYC application was rejected. Correct it and resubmit."
                )
            ),
            category="KYC",
        )

    await log_action(
        session,
        actor_id=actor.id,
        action=f"KYC_APPLICATION_{payload.status}",
        target_type="kyc_application",
        target_id=str(application.id),
        metadata={
            "consumer_id": str(application.consumer_id),
            "note": application.review_note,
        },
        ip_address=client_ip(request),
    )
    await session.commit()
    return await _reload_application(session, application_id)
