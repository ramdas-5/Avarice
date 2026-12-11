"""Password hashing policy tests (Argon2id, fail-closed verification)."""

from __future__ import annotations

from app.core.security import (
    hash_password,
    verify_and_update_password,
    verify_password,
)


def test_hashes_are_argon2id_and_verify() -> None:
    password = "correct-horse-battery-staple"
    password_hash = hash_password(password)

    assert password_hash.startswith("$argon2id$")
    assert verify_password(password, password_hash) is True
    assert verify_password("wrong-password", password_hash) is False


def test_current_hash_does_not_need_replacement() -> None:
    password = "current-argon2id-password"
    password_hash = hash_password(password)

    valid, updated_hash = verify_and_update_password(password, password_hash)
    assert valid is True
    assert updated_hash is None


def test_malformed_hash_fails_closed() -> None:
    assert verify_password("anything", "not-a-password-hash") is False
    assert verify_and_update_password("anything", "not-a-password-hash") == (False, None)
