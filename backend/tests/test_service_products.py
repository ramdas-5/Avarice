"""Tests for the service-request engine's pure logic.

These checks do not need a database: they cover interest mathematics, approval
limits, EMI schedules, and statement rendering.
"""

from __future__ import annotations

from datetime import date
from decimal import Decimal
from types import SimpleNamespace

import pytest

from app.models.enums import RequestAuthority, ServiceRequestType, UserRole
from app.services.deposits import (
    add_months,
    calculate_fixed_deposit_maturity,
    calculate_recurring_deposit_maturity,
    term_deposit_rate,
)
from app.services.limits import evaluate_authority
from app.services.loans import build_repayment_plan
from app.services.statements import (
    build_statement_rows,
    render_csv,
    render_pdf,
)


def test_fixed_deposit_maturity_is_simple_interest() -> None:
    maturity, interest = calculate_fixed_deposit_maturity(
        Decimal("10000"), Decimal("0.05"), 12
    )
    assert interest == Decimal("500.0000")
    assert maturity == Decimal("10500.0000")


def test_fixed_deposit_rejects_invalid_inputs() -> None:
    with pytest.raises(ValueError):
        calculate_fixed_deposit_maturity(Decimal("0"), Decimal("0.05"), 12)
    with pytest.raises(ValueError):
        calculate_fixed_deposit_maturity(Decimal("1000"), Decimal("0.05"), 0)
    with pytest.raises(ValueError):
        calculate_fixed_deposit_maturity(Decimal("1000"), Decimal("-1"), 12)


def test_recurring_deposit_maturity_adds_installments_and_interest() -> None:
    maturity, interest = calculate_recurring_deposit_maturity(
        Decimal("1000"), Decimal("0.12"), 12
    )
    assert Decimal("12000.0000") < maturity < Decimal("12900.0000")
    assert interest > 0
    assert maturity == Decimal("12000.0000") + interest


def test_term_rate_premium_grows_with_duration() -> None:
    base = Decimal("0.0250")
    assert term_deposit_rate(base, 6) == base
    assert term_deposit_rate(base, 12) > base
    assert term_deposit_rate(base, 36) > term_deposit_rate(base, 12)


def test_add_months_clamps_short_months() -> None:
    assert add_months(date(2026, 1, 31), 1) == date(2026, 2, 28)
    assert add_months(date(2026, 11, 15), 3) == date(2027, 2, 15)


def test_staff_authority_respects_the_limit() -> None:
    assert (
        evaluate_authority(UserRole.STAFF, Decimal("100"), Decimal("1000"))
        == RequestAuthority.WITHIN_LIMIT
    )
    assert (
        evaluate_authority(UserRole.STAFF, Decimal("5000"), Decimal("1000"))
        == RequestAuthority.EXCEEDS_LIMIT
    )


def test_administrators_are_never_limited() -> None:
    assert (
        evaluate_authority(UserRole.ADMIN, Decimal("9999999"), Decimal("1"))
        == RequestAuthority.WITHIN_LIMIT
    )
    assert (
        evaluate_authority(UserRole.ADMIN, None, None) == RequestAuthority.WITHIN_LIMIT
    )


def test_consumers_cannot_approve() -> None:
    assert (
        evaluate_authority(UserRole.CONSUMER, Decimal("10"), Decimal("1000"))
        == RequestAuthority.EXCEEDS_LIMIT
    )


def test_non_financial_requests_bypass_amount_limits() -> None:
    assert (
        evaluate_authority(UserRole.STAFF, None, Decimal("0"))
        == RequestAuthority.WITHIN_LIMIT
    )


def test_repayment_plan_clears_the_principal() -> None:
    plan = build_repayment_plan(
        Decimal("12000"), Decimal("0.12"), 12, date(2026, 1, 1)
    )
    assert len(plan) == 12
    principal_total = sum(row["principal_portion"] for row in plan)  # type: ignore[arg-type]
    assert principal_total == Decimal("12000.0000")
    assert plan[0]["due_date"] == date(2026, 2, 1)
    assert plan[-1]["installment_number"] == 12


def test_repayment_plan_rejects_bad_terms() -> None:
    with pytest.raises(ValueError):
        build_repayment_plan(Decimal("1000"), Decimal("0.1"), 0, date(2026, 1, 1))


def _account() -> SimpleNamespace:
    return SimpleNamespace(
        id="00000000-0000-0000-0000-000000000001",
        account_number="AV000000000001",
        account_type=SimpleNamespace(value="SAVINGS"),
        status=SimpleNamespace(value="ACTIVE"),
        currency="USD",
        balance=Decimal("1500.0000"),
    )


def _transaction() -> SimpleNamespace:
    account_id = _account().id
    return SimpleNamespace(
        id="00000000-0000-0000-0000-000000000002",
        created_at=date(2026, 1, 2),
        reference_id="TXN1",
        type=SimpleNamespace(value="DEPOSIT"),
        status=SimpleNamespace(value="COMPLETED"),
        description="Cash deposit",
        amount=Decimal("500.0000"),
        from_account_id=None,
        to_account_id=account_id,
    )


def test_statement_rows_and_csv_render() -> None:
    account = _account()  # type: ignore[assignment]
    transaction = _transaction()
    transaction.created_at = __import__("datetime").datetime(2026, 1, 2, 9, 30)
    rows = build_statement_rows(account, [transaction])  # type: ignore[arg-type]
    assert rows[0][0] == "Date"
    assert rows[1][1] == "TXN1"
    csv_bytes = render_csv(rows)
    assert csv_bytes.startswith(b"Date,Reference,Type")


def test_pdf_statement_is_a_valid_document() -> None:
    pdf = render_pdf(["Statement"], [["row"]], columns=2)
    assert pdf.startswith(b"%PDF-1.4")
    assert pdf.rstrip().endswith(b"%%EOF")
    assert b"Statement" in pdf


def test_request_types_cover_the_specification() -> None:
    expected = {
        "ACCOUNT_FREEZE",
        "ACCOUNT_UNFREEZE",
        "ACCOUNT_CLOSURE",
        "DEBIT_CARD",
        "CREDIT_CARD",
        "CARD_BLOCK",
        "CARD_UNBLOCK",
        "KYC_SUBMISSION",
        "BILL_PAYMENT",
        "FIXED_DEPOSIT",
        "RECURRING_DEPOSIT",
        "SERVICE_REQUEST",
    }
    assert {item.value for item in ServiceRequestType} == expected
