"""Card helpers. Full card numbers never enter the system or the API."""

from __future__ import annotations

import secrets
from datetime import date


def mask_card_number() -> str:
    """Build a display-only card number such as ``**** **** **** 4821``."""

    last_four = "".join(secrets.choice("0123456789") for _ in range(4))
    return f"**** **** **** {last_four}"


def card_expiry(today: date | None = None) -> date:
    """Cards are issued for four years."""

    start = today or date.today()
    return date(start.year + 4, start.month, 1)
