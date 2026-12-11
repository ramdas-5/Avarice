"""Async engine/session management tuned for Neon serverless Postgres."""

from __future__ import annotations

from collections.abc import AsyncIterator

from sqlalchemy.ext.asyncio import AsyncSession, async_sessionmaker, create_async_engine

from app.core.config import get_settings

settings = get_settings()

# Neon's pooled endpoint sits behind PgBouncer. Disabling asyncpg's prepared
# statement cache (DB_STATEMENT_CACHE_SIZE=0) avoids "prepared statement ...
# already exists" errors across serverless connection reuse.
engine = create_async_engine(
    settings.database_url,
    echo=settings.debug,
    pool_pre_ping=True,
    pool_use_lifo=True,
    pool_size=settings.db_pool_size,
    max_overflow=settings.db_max_overflow,
    pool_recycle=settings.db_pool_recycle_seconds,
    pool_timeout=30,
    connect_args={
        "statement_cache_size": settings.db_statement_cache_size,
        "timeout": 30,
    },
)

AsyncSessionLocal = async_sessionmaker(
    bind=engine,
    class_=AsyncSession,
    expire_on_commit=False,
    autoflush=False,
)


async def get_db() -> AsyncIterator[AsyncSession]:
    """FastAPI dependency yielding a transactional session.

    Endpoints own the commit boundary. Any unhandled exception rolls the whole
    unit of work back, which is critical for ledger consistency.
    """

    async with AsyncSessionLocal() as session:
        try:
            yield session
        except Exception:
            await session.rollback()
            raise
