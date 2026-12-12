"""In-app notification helpers.

Notifications are written inside the caller's unit of work (no commit), so a
decision and the notice that explains it become visible together or not at all.
"""

from __future__ import annotations

import uuid

from sqlalchemy.ext.asyncio import AsyncSession

from app.models import Notification


def notify(
    session: AsyncSession,
    *,
    user_id: uuid.UUID,
    title: str,
    message: str,
    category: str = "GENERAL",
) -> Notification:
    entry = Notification(
        user_id=user_id,
        title=title[:160],
        message=message,
        category=category[:40],
    )
    session.add(entry)
    return entry


def notify_many(
    session: AsyncSession,
    *,
    user_ids: list[uuid.UUID],
    title: str,
    message: str,
    category: str = "GENERAL",
) -> list[Notification]:
    return [
        notify(session, user_id=user_id, title=title, message=message, category=category)
        for user_id in dict.fromkeys(user_ids)
    ]
