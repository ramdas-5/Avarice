"""FastAPI application entrypoint."""

from __future__ import annotations

import os
from collections.abc import AsyncGenerator
from contextlib import asynccontextmanager
from typing import Annotated

from fastapi import Depends, FastAPI, Request
from fastapi.exceptions import RequestValidationError
from fastapi.middleware.cors import CORSMiddleware
from fastapi.responses import JSONResponse
from sqlalchemy import text
from sqlalchemy.exc import IntegrityError
from sqlalchemy.ext.asyncio import AsyncSession

from app import __version__
from app.api.v1.router import api_router
from app.core.config import get_settings
from app.core.errors import AppError
from app.db.session import engine, get_db

settings = get_settings()

# Render injects the deployed commit; the deploy workflow compares it with the
# push SHA to prove the live service really picked up the new code. Local runs
# report "unknown".
BUILD_COMMIT = (
    os.getenv("RENDER_GIT_COMMIT") or os.getenv("GIT_COMMIT") or "unknown"
)


@asynccontextmanager
async def lifespan(_: FastAPI) -> AsyncGenerator[None, None]:
    """Release Neon connections cleanly on shutdown."""

    yield
    await engine.dispose()


app = FastAPI(
    title=settings.app_name,
    version=__version__,
    description=(
        "Avarice 2.O banking management API. Public registration is disabled; "
        "all accounts are provisioned by ADMIN or MANAGER roles."
    ),
    lifespan=lifespan,
)

app.add_middleware(
    CORSMiddleware,
    allow_origins=settings.cors_origins,
    allow_credentials=True,
    allow_methods=["*"],
    allow_headers=["*"],
)


@app.exception_handler(AppError)
async def app_error_handler(_: Request, exc: AppError) -> JSONResponse:
    body: dict[str, object] = {
        "error": {
            "code": exc.code,
            "message": exc.message,
        }
    }
    if exc.details is not None:
        body["error"]["details"] = exc.details  # type: ignore[index]
    return JSONResponse(
        status_code=exc.status_code,
        content=body,
        headers=exc.headers,
    )


@app.exception_handler(RequestValidationError)
async def validation_error_handler(
    _: Request, exc: RequestValidationError
) -> JSONResponse:
    details = [
        {
            "loc": list(error.get("loc", ())),
            "message": error.get("msg", "Invalid value."),
            "type": error.get("type", "value_error"),
        }
        for error in exc.errors()
    ]
    return JSONResponse(
        status_code=422,
        content={
            "error": {
                "code": "VALIDATION_ERROR",
                "message": "The request payload is invalid.",
                "details": details,
            }
        },
    )


@app.exception_handler(IntegrityError)
async def integrity_error_handler(_: Request, __: IntegrityError) -> JSONResponse:
    return JSONResponse(
        status_code=409,
        content={
            "error": {
                "code": "CONSTRAINT_VIOLATION",
                "message": "The operation conflicts with an existing record.",
            }
        },
    )


@app.get("/", tags=["system"], include_in_schema=False)
async def root() -> dict[str, str]:
    return {
        "name": settings.app_name,
        "version": __version__,
        "environment": settings.app_env,
        "docs": "/docs",
        "api": settings.api_v1_prefix,
    }


@app.get("/health", tags=["system"])
async def health() -> dict[str, str]:
    """Liveness probe — does not touch the database."""

    return {
        "status": "ok",
        "environment": settings.app_env,
        "commit": BUILD_COMMIT,
    }


@app.get("/health/db", tags=["system"])
async def database_health(
    session: Annotated[AsyncSession, Depends(get_db)],
) -> dict[str, str]:
    """Readiness probe used to validate Neon connectivity/cold starts."""

    await session.execute(text("SELECT 1"))
    return {"status": "ok", "database": "reachable"}


app.include_router(api_router, prefix=settings.api_v1_prefix)
