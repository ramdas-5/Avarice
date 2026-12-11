"""Approval-decision hierarchy tests (ADMIN > MANAGER > STAFF > CONSUMER).

DB-free: the guard is a pure function over actor and transaction attributes.
"""

from __future__ import annotations

from types import SimpleNamespace

from app.core.errors import AppError
from app.models.enums import TransactionType, UserRole
from app.services.ledger import _assert_can_decide


def _actor(role: UserRole) -> SimpleNamespace:
    return SimpleNamespace(role=role)


def _transaction(
    transaction_type: TransactionType, initiator_role: UserRole
) -> SimpleNamespace:
    return SimpleNamespace(
        type=transaction_type,
        initiated_by=SimpleNamespace(role=initiator_role),
    )


def _allowed(actor_role: UserRole, tx_type: TransactionType, initiator_role: UserRole) -> bool:
    try:
        _assert_can_decide(_actor(actor_role), _transaction(tx_type, initiator_role))
    except AppError as error:
        assert error.status_code == 403
        return False
    return True


def test_staff_decide_consumer_cash_requests() -> None:
    assert _allowed(UserRole.STAFF, TransactionType.DEPOSIT, UserRole.CONSUMER)
    assert _allowed(UserRole.STAFF, TransactionType.WITHDRAWAL, UserRole.CONSUMER)


def test_staff_cannot_decide_transfers_or_staff_items() -> None:
    assert not _allowed(UserRole.STAFF, TransactionType.TRANSFER, UserRole.CONSUMER)
    assert not _allowed(UserRole.STAFF, TransactionType.DEPOSIT, UserRole.STAFF)


def test_manager_decides_staff_and_consumer_items() -> None:
    assert _allowed(UserRole.MANAGER, TransactionType.DEPOSIT, UserRole.STAFF)
    assert _allowed(UserRole.MANAGER, TransactionType.TRANSFER, UserRole.CONSUMER)
    assert _allowed(UserRole.MANAGER, TransactionType.WITHDRAWAL, UserRole.STAFF)


def test_manager_cannot_decide_manager_or_admin_items() -> None:
    assert not _allowed(UserRole.MANAGER, TransactionType.DEPOSIT, UserRole.MANAGER)
    assert not _allowed(UserRole.MANAGER, TransactionType.WITHDRAWAL, UserRole.ADMIN)


def test_admin_decides_any_item() -> None:
    assert _allowed(UserRole.ADMIN, TransactionType.DEPOSIT, UserRole.MANAGER)
    assert _allowed(UserRole.ADMIN, TransactionType.TRANSFER, UserRole.ADMIN)


def test_consumer_cannot_decide() -> None:
    assert not _allowed(UserRole.CONSUMER, TransactionType.DEPOSIT, UserRole.CONSUMER)
