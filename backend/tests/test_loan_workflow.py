"""Loan review-chain tests.

DB-free: the stage guard and the amortization helper are pure functions over
their inputs.
"""

from __future__ import annotations

from decimal import Decimal
from types import SimpleNamespace

import pytest

from app.core.errors import AppError
from app.models.enums import LoanStatus, UserRole
from app.services.loans import assert_can_decide, calculate_monthly_payment


def _actor(role: UserRole) -> SimpleNamespace:
    return SimpleNamespace(role=role)


def _loan(status: LoanStatus) -> SimpleNamespace:
    return SimpleNamespace(status=status)


def _allowed(actor_role: UserRole, status: LoanStatus) -> bool:
    try:
        assert_can_decide(_actor(actor_role), _loan(status))
    except AppError as error:
        assert error.status_code in {403, 409}
        return False
    return True


def test_staff_handles_the_first_stage() -> None:
    assert _allowed(UserRole.STAFF, LoanStatus.SUBMITTED)
    assert not _allowed(UserRole.STAFF, LoanStatus.STAFF_APPROVED)
    assert not _allowed(UserRole.STAFF, LoanStatus.MANAGER_APPROVED)


def test_manager_handles_the_second_stage_only() -> None:
    assert _allowed(UserRole.MANAGER, LoanStatus.STAFF_APPROVED)
    assert not _allowed(UserRole.MANAGER, LoanStatus.SUBMITTED)


def test_admin_handles_the_final_stage_and_can_override() -> None:
    assert _allowed(UserRole.ADMIN, LoanStatus.MANAGER_APPROVED)
    assert _allowed(UserRole.ADMIN, LoanStatus.SUBMITTED)
    assert _allowed(UserRole.ADMIN, LoanStatus.STAFF_APPROVED)


def test_consumers_and_terminal_states_cannot_decide() -> None:
    assert not _allowed(UserRole.CONSUMER, LoanStatus.SUBMITTED)
    for status in (
        LoanStatus.APPROVED,
        LoanStatus.REJECTED,
        LoanStatus.CANCELLED,
    ):
        assert not _allowed(UserRole.ADMIN, status)


def test_monthly_payment_amortizes_the_principal() -> None:
    payment = calculate_monthly_payment(Decimal("12000"), Decimal("0.12"), 12)
    # 1% monthly over 12 months on 12,000 is ~1,066.19 per month.
    assert payment == Decimal("1066.1855")


def test_zero_rate_divides_the_principal() -> None:
    payment = calculate_monthly_payment(Decimal("12000"), Decimal("0"), 12)
    assert payment == Decimal("1000.0000")


def test_invalid_term_is_rejected() -> None:
    with pytest.raises(ValueError):
        calculate_monthly_payment(Decimal("1000"), Decimal("0.05"), 0)
