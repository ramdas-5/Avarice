"""Term deposit calculations and product helpers.

Interest is simple interest on the principal (fixed deposit) or on the
accumulated installments (recurring deposit), quoted as an annual rate. All
arithmetic uses Decimal rounded to the ledger's four decimal places.
"""

from __future__ import annotations

from datetime import date
from decimal import ROUND_HALF_UP, Decimal

from app.models import SystemSetting

CENT = Decimal("0.0001")
MONTHS_PER_YEAR = Decimal("12")
ZERO = Decimal("0.0000")


def _money(value: Decimal) -> Decimal:
    return value.quantize(CENT, rounding=ROUND_HALF_UP)


def calculate_fixed_deposit_maturity(
    principal: Decimal, annual_rate: Decimal, duration_months: int
) -> tuple[Decimal, Decimal]:
    """Return (maturity value, total interest) for a lump-sum deposit."""

    if principal <= 0:
        raise ValueError("principal must be positive.")
    if duration_months <= 0:
        raise ValueError("duration_months must be positive.")
    if annual_rate < 0:
        raise ValueError("annual_rate must not be negative.")

    years = Decimal(duration_months) / MONTHS_PER_YEAR
    interest = _money(principal * annual_rate * years)
    return _money(principal + interest), interest


def calculate_recurring_deposit_maturity(
    monthly_amount: Decimal, annual_rate: Decimal, duration_months: int
) -> tuple[Decimal, Decimal]:
    """Return (maturity value, total interest) for a monthly installment plan.

    Each installment earns interest for the months it stays invested.
    """

    if monthly_amount <= 0:
        raise ValueError("monthly_amount must be positive.")
    if duration_months <= 0:
        raise ValueError("duration_months must be positive.")
    if annual_rate < 0:
        raise ValueError("annual_rate must not be negative.")

    monthly_rate = annual_rate / MONTHS_PER_YEAR
    interest = ZERO
    for month_index in range(duration_months):
        # The first installment is invested for the whole term; the last one for
        # a single month.
        months_invested = Decimal(duration_months - month_index)
        interest += monthly_amount * monthly_rate * months_invested / MONTHS_PER_YEAR
    contributed = _money(monthly_amount * Decimal(duration_months))
    interest = _money(interest)
    return _money(contributed + interest), interest


def add_months(start: date, months: int) -> date:
    total = start.month - 1 + months
    year = start.year + total // 12
    month = total % 12 + 1
    # Clamp to the last day of the target month (Feb 29 -> Feb 28).
    day = min(start.day, 28) if month == 2 else start.day
    return date(year, month, day)


def term_deposit_rate(default_rate: Decimal, duration_months: int) -> Decimal:
    """Longer terms earn a small premium over the bank's base annual rate.

    The premium is capped at one percentage point so the quoted rate stays close
    to the configured policy rate and is easy to explain to a customer.
    """

    if duration_months >= 36:
        premium = Decimal("0.0100")
    elif duration_months >= 12:
        premium = Decimal("0.0050")
    else:
        premium = ZERO
    return (default_rate + premium).quantize(CENT, rounding=ROUND_HALF_UP)


def interest_rate_from_setting(value: object) -> Decimal:
    """Read the bank's base rate from a settings value or a raw row."""

    if isinstance(value, SystemSetting):
        value = value.value
    if value is None:
        return Decimal("0.0250")
    return Decimal(str(value))
