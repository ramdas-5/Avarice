# Avarice 2.O — Backend

FastAPI + async SQLAlchemy 2.0 + Alembic + asyncpg, targeting PostgreSQL/Neon. This service owns authentication, RBAC, the immutable ledger, approvals, analytics, audit, and system settings for the Avarice 2.O console.

## Quick start

```bash
python -m venv .venv
.venv\Scripts\activate            # Windows
pip install -r requirements.txt
cp .env.example .env
# Set DATABASE_URL, JWT_SECRET_KEY, and development cookie/CORS values.

alembic upgrade head
python seed.py \
  --email admin@yourbank.com \
  --full-name "System Administrator" \
  --password "a-strong-temporary-password"

uvicorn app.main:app --reload
```

- `GET /health` — liveness
- `GET /health/db` — database connectivity
- `GET /docs` — OpenAPI
- API prefix: `/api/v1`

For local HTTP development set `COOKIE_SECURE=false`. In production set `COOKIE_SECURE=true` and serve the SPA and API from the same site (or configure `COOKIE_SAMESITE=none` deliberately).

## Layout

```text
backend/
├── app/
│   ├── api/
│   │   ├── deps.py           auth dependencies, ready-user gate, role guards
│   │   └── v1/               auth, users, accounts, transactions, analytics, audit, settings
│   ├── core/                 config, security, errors, request middleware
│   ├── db/                   declarative base, async engine/session
│   ├── models/               users, bank_accounts, transactions, audit_logs,
│   │                         refresh_tokens, system_settings
│   ├── schemas/              Pydantic v2 contracts
│   ├── services/             auth, ledger, analytics, bank_settings, audit
│   └── main.py               app wiring, CORS, error handlers, health probes
├── alembic/
│   ├── env.py
│   └── versions/
│       ├── 0001_initial_schema.py
│       └── 0002_auth_banking.py
├── tests/
│   └── test_schema_contract.py
├── seed.py                   one-shot ADMIN bootstrap
├── pyproject.toml
├── requirements.txt
└── .env.example
```

## Authentication and sessions

- `POST /auth/login` verifies the Argon2id hash, returns an access token, and sets the rotating refresh cookie.
- Access tokens are HS256 JWTs valid for 15 minutes and include `role` and `ver`.
- Refresh tokens are 7-day JWTs stored hashed in `refresh_tokens`, scoped to `Path=/api/v1/auth`, `HttpOnly`, `SameSite=Strict`.
- Every refresh rotates the token. Presenting a revoked/rotated token revokes the entire session family and returns `TOKEN_REUSE_DETECTED`.
- `users.token_version` is embedded in both token types. Password reset/change, role changes, deactivation, and forced logout bump it, invalidating outstanding tokens.
- `must_change_password` users are blocked from business endpoints by the `get_ready_user` dependency until they call `POST /auth/change-password`.

There is no public registration route by design.

## Roles

`ADMIN | MANAGER | STAFF | CONSUMER`

- `ADMIN`: full access; can manage all non-admin users and settings.
- `MANAGER`: user management for staff/consumers, KYC, account lifecycle, approvals (not own transactions), reversals.
- `STAFF`: consumer-scoped read access, opens accounts for consumers, cash deposits/withdrawals, transfers.
- `CONSUMER`: own accounts, own transfers, personal dashboard.

Visibility clauses are applied in list/detail queries in addition to dependency guards.

## Ledger invariants

- Money is `NUMERIC(18,4)` and Python `Decimal`; no floats.
- `transactions` rows are append-only. Reversals insert a new linked row and set the original to `REVERSED`.
- `idempotency_key` and `reference_id` are unique. Repeating a key returns the original result.
- Account rows are locked with `SELECT ... FOR UPDATE` before balance mutation.
- Deposits have only a destination, withdrawals only a source, and transfers require two distinct accounts (database check constraints).
- High-value rules: `ADMIN`/`MANAGER` auto-complete; `STAFF`/`CONSUMER` at/above `high_value_threshold` become `PENDING`.
- The rolling 24-hour limit counts pending and completed withdrawals/transfers.
- `system_frozen` blocks new deposits/withdrawals/transfers while approvals and reversals remain available.
- Consumers need `kyc_status=VERIFIED` before account opening or transfers.

## Audit

`audit_logs` is append-only. Rows store the actor (nullable with `ON DELETE SET NULL`), action code, target, JSONB metadata, `INET` client address, and timestamp. Examples: `AUTH_LOGIN`, `AUTH_REFRESH_REUSE_DETECTED`, `USER_PROVISIONED`, `KYC_VERIFIED`, `ACCOUNT_OPENED`, `TRANSACTION_APPROVED`, `TRANSACTION_REVERSED`, `SYSTEM_SETTINGS_UPDATED`. Reads are `ADMIN` only.

## Commands

```bash
# Database
alembic upgrade head
alembic downgrade -1
alembic check

# Seed / reset the first admin
python seed.py --email admin@example.com --full-name "Admin" --password "..."
python seed.py --email admin@example.com --reset-password
python seed.py --dry-run

# Quality
ruff check app tests seed.py
python -m pytest -q
```

## Configuration highlights

| Variable | Purpose |
| --- | --- |
| `DATABASE_URL` | PostgreSQL/Neon URL; normalized for asyncpg (`sslmode` → `ssl`, drops `channel_binding`). |
| `JWT_SECRET_KEY` | Signing key for access and refresh tokens. |
| `ACCESS_TOKEN_EXPIRE_MINUTES` | Default 15. |
| `REFRESH_TOKEN_EXPIRE_DAYS` | Default 7. |
| `REFRESH_COOKIE_NAME` / `_PATH` | Default `avarice_refresh_token` / `/api/v1/auth`. |
| `COOKIE_SECURE` / `COOKIE_SAMESITE` | Production cookie policy. |
| `CORS_ORIGINS` | Allowed SPA origins — JSON array, comma-separated list, or a single origin. |
| `DB_STATEMENT_CACHE_SIZE` | Set `0` for PgBouncer/Neon transaction pooling. |

See the root `README.md` for the full system documentation, API surface, and deployment notes.
