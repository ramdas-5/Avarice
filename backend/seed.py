#!/usr/bin/env python
"""Bootstrap the first ADMIN account.

Public registration is permanently disabled, so a privileged operator must seed
the initial account out-of-band. The script is idempotent:

* Missing account  -> creates a new ADMIN.
* Existing account -> reports it and exits, unless `--reset-password` is given.
* `--dry-run`      -> validates config/Argon2id without connecting to Postgres.

Examples
--------
    python seed.py --email admin@bank.com --password "..."
    python seed.py --email admin@bank.com --reset-password
    python seed.py --dry-run

If no password is supplied, a random temporary password is generated and printed
exactly once. New/reset accounts always default to `must_change_password=True`.
"""

from __future__ import annotations

import argparse
import asyncio
import secrets
import sys
from datetime import UTC, datetime

from pydantic import EmailStr, TypeAdapter, ValidationError
from sqlalchemy import select
from sqlalchemy.exc import ProgrammingError, SQLAlchemyError

from app.core.config import get_settings
from app.core.security import hash_password, validate_password_strength, verify_password
from app.models import AuditLog, KycStatus, User, UserRole

_email_adapter: TypeAdapter[EmailStr] = TypeAdapter(EmailStr)


def _build_parser() -> argparse.ArgumentParser:
    parser = argparse.ArgumentParser(
        description="Seed the initial Avarice ADMIN account (public registration is disabled).",
        formatter_class=argparse.ArgumentDefaultsHelpFormatter,
    )
    parser.add_argument("--email", help="ADMIN email; defaults to INITIAL_ADMIN_EMAIL")
    parser.add_argument(
        "--password",
        help=(
            "Temporary password (min 12 chars). Prefer INITIAL_ADMIN_PASSWORD or "
            "omit to generate a random one."
        ),
    )
    parser.add_argument("--full-name", help="Defaults to INITIAL_ADMIN_FULL_NAME")
    parser.add_argument("--phone", help="Optional phone number")
    parser.add_argument(
        "--reset-password",
        action="store_true",
        help="Reset the password/role of an existing account with this email",
    )
    parser.add_argument(
        "--no-force-change",
        action="store_true",
        help="Do not force a password change on first login (not recommended)",
    )
    parser.add_argument(
        "--dry-run",
        action="store_true",
        help="Validate inputs and Argon2id hashing without touching the database",
    )
    return parser


def _normalize_email(raw: str) -> str:
    try:
        return str(_email_adapter.validate_python(raw)).lower()
    except ValidationError as exc:
        reason = exc.errors()[0].get("msg", "invalid email address")
        raise ValueError(f"Invalid email address {raw!r}: {reason}") from exc


def _validate_password(password: str) -> None:
    try:
        validate_password_strength(password)
    except ValueError as exc:
        raise ValueError(str(exc)) from exc


async def _seed(args: argparse.Namespace) -> int:
    # Imported lazily so `python seed.py --help` works without environment
    # secrets or a database connection.
    from app.db.session import AsyncSessionLocal

    settings = get_settings()

    email = _normalize_email(args.email or settings.initial_admin_email)
    full_name = (args.full_name or settings.initial_admin_full_name).strip()
    phone_value = args.phone if args.phone is not None else settings.initial_admin_phone
    phone = (phone_value or "").strip() or None

    if not full_name:
        raise ValueError("--full-name must not be empty.")

    supplied_password = args.password or settings.initial_admin_password
    generated = False
    if supplied_password:
        password = supplied_password
        _validate_password(password)
    else:
        password = secrets.token_urlsafe(18)
        generated = True

    # Hash/verify even in dry-run mode so operators know Argon2id works.
    password_hash = hash_password(password)
    if not verify_password(password, password_hash):
        raise RuntimeError("Argon2id self-check failed; refusing to seed.")

    force_change = not args.no_force_change

    print(f"Target ADMIN : {email}")
    print(f"Full name    : {full_name}")
    print(f"Phone        : {phone or '-'}")
    print(f"Force change : {force_change}")

    if args.dry_run:
        print("Dry run OK: configuration, email, password policy, and Argon2id are valid.")
        return 0

    async with AsyncSessionLocal() as session:
        existing = await session.scalar(select(User).where(User.email == email))

        if existing and not args.reset_password:
            print(
                f"ADMIN {email} already exists (id={existing.id}). "
                "Nothing changed. Use --reset-password to rotate its credential.",
                file=sys.stderr,
            )
            return 0

        if existing:
            existing.password_hash = password_hash
            # Preserve the existing profile unless the operator explicitly
            # supplied replacement values; --reset-password only rotates creds.
            if args.full_name:
                existing.full_name = full_name
            if args.phone is not None:
                existing.phone = phone
            existing.role = UserRole.ADMIN
            existing.is_active = True
            existing.must_change_password = force_change
            existing.kyc_status = KycStatus.VERIFIED
            existing.kyc_verified_at = existing.kyc_verified_at or datetime.now(UTC)
            existing.kyc_verified_by_id = existing.kyc_verified_by_id or existing.id
            existing.token_version += 1
            await session.flush()

            session.add(
                AuditLog(
                    actor_id=None,
                    action="ADMIN_PASSWORD_RESET",
                    target_type="user",
                    target_id=str(existing.id),
                    metadata_json={
                        "source": "seed.py",
                        "email": email,
                        "must_change_password": force_change,
                    },
                )
            )
            await session.commit()
            user_id = existing.id
            action = "reset"
        else:
            admin = User(
                email=email,
                full_name=full_name,
                phone=phone,
                password_hash=password_hash,
                role=UserRole.ADMIN,
                is_active=True,
                must_change_password=force_change,
                kyc_status=KycStatus.VERIFIED,
                kyc_verified_at=datetime.now(UTC),
                created_by_id=None,
            )
            session.add(admin)
            await session.flush()
            admin.kyc_verified_by_id = admin.id

            session.add(
                AuditLog(
                    actor_id=None,
                    action="ADMIN_BOOTSTRAPPED",
                    target_type="user",
                    target_id=str(admin.id),
                    metadata_json={
                        "source": "seed.py",
                        "email": email,
                        "must_change_password": force_change,
                    },
                )
            )
            await session.commit()
            user_id = admin.id
            action = "created"

    print(f"ADMIN {action} successfully (id={user_id}).")
    if generated:
        print("=" * 72)
        print("TEMPORARY PASSWORD (shown once — store it securely):")
        print(password)
        print("=" * 72)
        print("The account must change this password on first login.")
    return 0


async def _run(args: argparse.Namespace) -> int:
    """Run the seed and dispose the pool on the *same* event loop."""

    from app.db.session import engine

    try:
        return await _seed(args)
    finally:
        await engine.dispose()


def main() -> int:
    args = _build_parser().parse_args()

    # asyncpg on Windows is most reliable on the selector loop.
    if sys.platform == "win32":
        asyncio.set_event_loop_policy(asyncio.WindowsSelectorEventLoopPolicy())

    try:
        return asyncio.run(_run(args))
    except ValueError as exc:
        print(f"ERROR: {exc}", file=sys.stderr)
        return 2
    except ProgrammingError as exc:
        print(
            "ERROR: database schema is missing or out of date. "
            "Run `alembic upgrade head` first.\n"
            f"Details: {exc}",
            file=sys.stderr,
        )
        return 3
    except SQLAlchemyError as exc:
        print(f"ERROR: database operation failed: {exc}", file=sys.stderr)
        return 3
    except Exception as exc:  # noqa: BLE001 - CLI boundary
        print(f"ERROR: {exc}", file=sys.stderr)
        return 1


if __name__ == "__main__":
    raise SystemExit(main())
