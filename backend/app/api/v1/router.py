"""Version 1 API router."""

from __future__ import annotations

from fastapi import APIRouter

from app.api.v1 import (
    accounts,
    analytics,
    audit,
    auth,
    branches,
    extras,
    kyc,
    loans,
    services,
    settings,
    transactions,
    users,
)

api_router = APIRouter()
api_router.include_router(auth.router, prefix="/auth", tags=["auth"])
api_router.include_router(users.router, prefix="/users", tags=["users"])
api_router.include_router(kyc.router, prefix="/kyc", tags=["kyc"])
api_router.include_router(accounts.router, prefix="/accounts", tags=["accounts"])
api_router.include_router(loans.router, prefix="/loans", tags=["loans"])
api_router.include_router(
    transactions.router, prefix="/transactions", tags=["transactions"]
)
api_router.include_router(analytics.router, prefix="/analytics", tags=["analytics"])
api_router.include_router(audit.router, prefix="/audit-logs", tags=["audit"])
api_router.include_router(settings.router, prefix="/settings", tags=["settings"])
api_router.include_router(branches.router, tags=["branches"])
api_router.include_router(services.router, tags=["services"])
api_router.include_router(extras.router, tags=["extras"])

__all__ = ["api_router"]
