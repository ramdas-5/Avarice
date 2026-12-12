# Avarice 2.O — Banking Management System

A production-oriented, role-aware banking console. The backend is FastAPI with async SQLAlchemy 2.0 and PostgreSQL; the frontend is React, TypeScript, Vite, Tailwind, and TanStack. Money is stored as `NUMERIC(18,4)`/`Decimal`, the ledger is append-only, and every privileged action is audited.

> **Status: complete.** Auth/RBAC, account lifecycle, deposits, withdrawals, transfers, approvals, reversals, analytics, audit, settings, and the full React console are implemented and verified end to end.

---

## 1. What is included

| Area | Capability |
| --- | --- |
| Identity | Provisioned-only accounts (no public signup), Argon2id hashes, forced first-login password rotation, KYC status, activation/deactivation |
| Sessions | 15-minute access tokens kept in memory, 7-day HttpOnly refresh cookie with rotation, reuse detection, and DB-backed revocation via `token_version` |
| Accounts | Savings/checking accounts with generated `AV` numbers, balances, per-account daily transfer limits, active/frozen/closed lifecycle |
| Ledger | Deposit, withdrawal, and transfer services with row locking, idempotency keys, reference IDs, and insufficiency/limit checks |
| Approvals | Transactions at or above the configurable high-value threshold stay `PENDING` for manager review; approve/reject with reasons |
| Reversals | A completed entry is never mutated. Reversals create a linked ledger entry and mark the original `REVERSED` |
| Analytics | Dashboard totals, 7/14/30-day trend, product mix, recent activity, and pending approvals |
| Audit | Append-only admin-only trail with JSONB metadata, IP address, filters, and CSV export |
| Settings | High-value threshold, default daily limit, annual interest rate, and bank-wide freeze |
| Frontend | Responsive public landing page plus a light, role-aware console, protected routes, TanStack Query/Table screens, Recharts analytics, accessible dialogs/forms |
| Service desk | One approval engine for account freeze/unfreeze/closure, card issuance and blocking, KYC submission, bill payments, fixed and recurring deposits, and general service requests; every request keeps its own reference, history, and audit trail |
| Term deposits | Fixed and recurring deposits with rate premiums by term, maturity projection, funding through the ledger on approval, installment collection, and maturity settlement |
| Cards | Debit/credit card issuance with masked numbers only, block and unblock requests, and per-card account activity |
| Bills & schedules | Bill payments settled on approval and future-dated/one-off or recurring scheduled transfers executed by an officer run |
| Lending | EMI schedule generated on disbursement, outstanding principal tracking, installment repayment through the ledger, stateless EMI calculator |
| Statements | Account statements as PDF or CSV for a date range, with closing balance and every ledger entry |
| Governance | Branches with branch-level isolation, admin-configured approval limits per role/request type/branch, escalation, and role-scoped financial reports |

---

## 2. Monorepo layout

```text
Avarice 2.O/
├── backend/                 FastAPI API, async SQLAlchemy, Alembic, seed CLI
│   ├── app/
│   │   ├── api/v1/          auth, users, accounts, transactions, loans, branches, services, extras, analytics, audit, settings
│   │   ├── core/            settings, security, errors, middleware
│   │   ├── db/              async engine/session
│   │   ├── models/          users, branches, accounts, transactions, loans, EMIs, cards, term deposits, bills, schedules, requests, notifications, audit
│   │   ├── schemas/         Pydantic v2 request/response contracts
│   │   └── services/        auth, ledger, loans, requests, deposits, cards, limits, notifications, statements, reports, analytics, bank settings, audit
│   ├── alembic/             migrations 0001 through 0005
│   ├── tests/               schema-contract checks
│   └── seed.py              one-shot ADMIN bootstrap
├── frontend/                React + TypeScript + Vite + Tailwind console
├── agent.md                 Architecture, RBAC, and financial-integrity rules
├── new_design.md            Design tokens and visual system (current)
├── new_skill.md             Design-system implementation rules (current)
├── download.md              Previous design brief (legacy)
├── download (1).md          Previous implementation standards (legacy)
└── README.md
```

---

## 3. Quick start

### 3.1 Backend

Requirements: Python 3.11+, PostgreSQL 15+ (Neon is supported out of the box).

```bash
cd backend
python -m venv .venv

# Windows
.venv\Scripts\activate
# macOS/Linux
source .venv/bin/activate

pip install -r requirements.txt
# Test tooling (optional):
pip install -e ".[dev]"

cp .env.example .env
# Edit .env:
#   DATABASE_URL, JWT_SECRET_KEY, INITIAL_ADMIN_*
#   APP_ENV=development, COOKIE_SECURE=false for local HTTP

alembic upgrade head
python seed.py \
  --email admin@yourbank.com \
  --full-name "System Administrator" \
  --password "a-strong-temporary-password"

uvicorn app.main:app --reload
```

The API is available at `http://localhost:8000`:

- `GET /health` — liveness, environment, and deployed commit SHA
- `GET /health/db` — database connectivity
- `GET /docs` — OpenAPI/Swagger
- `GET /api/v1/...` — versioned application API

`seed.py` supports `--dry-run`, `--reset-password`, and `--no-force-change`. Without `--password`, it generates a cryptographically random temporary password and prints it once. Seeded admins rotate it at first sign-in unless `--no-force-change` is used.

### 3.2 Frontend

```bash
cd frontend
npm install
cp .env.example .env.local
npm run dev
```

Open `http://localhost:5173`. The default `VITE_API_BASE_URL` is `http://localhost:8000`.

Useful scripts:

```bash
npm run dev        # Vite dev server
npm run typecheck  # tsc --noEmit
npm run build      # typecheck + production build
npm run preview    # preview the production build
```

---

## 4. Roles and permissions

| Capability | ADMIN | MANAGER | STAFF | CONSUMER |
| --- | :-: | :-: | :-: | :-: |
| Sign in / manage own profile | ✓ | ✓ | ✓ | ✓ |
| View all users | ✓ | ✓ (non-admin) | consumers only | self |
| Provision users | managers, staff, consumers | staff, consumers | — | — |
| Change roles | ✓ | — | — | — |
| Verify/reject KYC | ✓ | ✓ (staff/consumer) | — | — |
| Reset passwords / revoke sessions | ✓ | ✓ (staff/consumer) | — | — |
| Open accounts | ✓ | ✓ | ✓ (consumers) | — |
| Close/freeze accounts, adjust limits | ✓ | ✓ | — | — |
| Deposit / withdraw cash | ✓ | ✓ | ✓ | request only |
| Transfer between accounts | ✓ | ✓ | ✓ | own accounts only |
| Approve / reject consumer cash requests | ✓ | ✓ | ✓ (deposits/withdrawals) | — |
| Approve / reject high-value items | ✓ | ✓ (not own) | — | — |
| Reverse completed entries | ✓ | ✓ | — | — |
| Global analytics | ✓ | ✓ | consumer scope | — |
| Personal dashboard | ✓ | ✓ | ✓ | ✓ |
| Audit log | ✓ | — | — | — |
| Bank settings | ✓ | — | — | — |

Role checks are enforced with FastAPI `Depends()` guards on the API. The frontend routes and controls are conveniences, not the security boundary.

---

## 5. Financial rules

- **Money precision** — PostgreSQL `NUMERIC(18,4)` and Python `Decimal`; floats are never used.
- **Immutable ledger** — transaction rows are append-only. Reversals create a new row with `reversal_of_id` and set the original status to `REVERSED`.
- **Idempotency** — every transaction has a unique `idempotency_key` and `reference_id`. Repeating a request with the same key returns the original transaction instead of double-posting.
- **Concurrency** — account rows are locked with `SELECT ... FOR UPDATE` before balances change.
- **Approvals** — `ADMIN` and `MANAGER` transactions complete immediately. Consumer cash requests are always `PENDING`; `STAFF` decisions on consumer deposits/withdrawals post immediately. `STAFF` and `CONSUMER` transactions at/above `high_value_threshold` become `PENDING`. Decision rights follow `ADMIN` > `MANAGER` > `STAFF` > `CONSUMER`: staff decide consumer cash requests, managers decide staff and consumer items, and only administrators can approve their own entries.
- **Daily limits** — withdrawals and transfers count against the source account's rolling 24-hour limit. Pending entries reserve limit headroom.
- **KYC** — consumers must be `VERIFIED` before an account is opened or money is sent.
- **Loans** — a consumer may hold one pending application at a time. Review is sequential (`STAFF` → `MANAGER`): staff approve the request, the manager's final approval disburses the principal through an immutable ledger deposit. `ADMIN` is oversight only: an administrator sees every application and may decline one at any stage, but cannot approve a loan.
- **System freeze** — new deposits, withdrawals, transfers, and loan applications/disbursements are blocked; approvals and reversals remain available.
- **Audit** — approvals, rejections, reversals, KYC decisions, credential events, and settings changes write append-only audit rows with JSONB metadata and the client IP.
- **Service requests** — non-cash consumer requests are stored once with a reference, a PENDING status, and an append-only history. Pending requests never move money. A request is decided once (row lock + status check), never by its own author, and only within the officer's configured approval limit; anything above the limit is escalated. Approvals post their effect through the ledger in the same transaction as the status change, and failures are recorded as FAILED with the reason.
- **Term deposits and EMIs** — a deposit is funded only at approval (immutable withdrawal), pays simple interest by term, and is credited back at maturity by an officer-run settlement. EMIs are generated at disbursement; each repayment is a ledger withdrawal plus a repayment row, so outstanding principal and money agree.
- **Approval limits** — administrators set a ceiling per role, request type, and optional branch. Lookup order: per-user override, role + branch, role bank-wide, then the built-in default (STAFF 1,000 / MANAGER 25,000). Administrators are never limited.
- **Branch isolation** — managers and staff only see customers of their assigned branch; requests, deposits, cards, bills, and reports use the same scope.

---

## 6. API surface

All routes are under `/api/v1`.

| Group | Endpoints |
| --- | --- |
| Auth | `POST /auth/login`, `POST /auth/refresh`, `POST /auth/logout?all_sessions=`, `GET /auth/me`, `PATCH /auth/profile`, `POST /auth/change-password` |
| Users | `GET/POST /users`, `GET/PATCH /users/{id}`, `POST /users/{id}/reset-password`, `POST /users/{id}/kyc`, `POST /users/{id}/force-logout` |
| Accounts | `GET/POST /accounts`, `GET /accounts/lookup`, `GET/PATCH /accounts/{id}` |
| Loans | `GET/POST /loans` (apply is CONSUMER only), `GET /loans/{id}`, `POST /loans/{id}/decision` (approve: STAFF → MANAGER; reject: the stage role or ADMIN), `POST /loans/{id}/cancel` |
| Transactions | `GET /transactions`, `GET /transactions/{id}`, `POST /transactions/deposit`, `/withdraw`, `/transfer`, `POST /transactions/requests/deposit`, `/requests/withdrawal` (consumer), `POST /transactions/{id}/approve`, `/reject`, `/reverse` |
| Requests | `GET /requests`, `GET /requests/{id}`, `POST /requests/account-action`, `/requests/cards`, `/requests/cards/{id}/state`, `/requests/bills`, `/requests/fixed-deposits`, `/requests/recurring-deposits`, `/requests/general`, `POST /requests/{id}/decision`, `/escalate`, `/cancel` |
| Cards | `GET /cards`, `GET /cards/{id}/activity` |
| Term deposits | `GET /deposits/fixed`, `GET /deposits/recurring`, `POST /deposits/recurring/{id}/installment`, `POST /deposits/settle` |
| Bills & schedules | `GET /bills`, `GET/POST /scheduled-transfers`, `POST /scheduled-transfers/{id}/cancel`, `POST /scheduled-transfers/run` |
| Profile services | `GET/POST/PATCH/DELETE /beneficiaries`, `GET /notifications`, `GET /notifications/unread-count`, `POST /notifications/{id}/read`, `/read-all`, `GET/POST /kyc-documents`, `POST /kyc-documents/{id}/decision` |
| Governance | `GET/POST /branches`, `PATCH /branches/{id}`, `GET/POST /approval-limits`, `PATCH /approval-limits/{id}`, `GET /reports/summary`, `GET /reports/branch-customers` |
| Statements & EMI | `GET /accounts/{id}/statement?date_from=&date_to=&format=pdf\|csv`, `POST /loans/emi-calculator`, `POST /loans/{id}/repayments/{installment}/pay` |
| Analytics | `GET /analytics/dashboard?days=7..90` |
| Audit | `GET /audit-logs` (ADMIN only) |
| Settings | `GET /settings`, `PUT /settings` (write is ADMIN only) |

Lists are paginated with `page`, `page_size` (max 100), and filtered by the visible scope of the caller.

---

## 7. Frontend routes

| Route | Access | Purpose |
| --- | --- | --- |
| `/` | public | Marketing landing page with a single Sign in entry point |
| `/login` | public | Provisioned-only sign-in |
| `/change-password` | authenticated | Forced rotation or voluntary update |
| `/dashboard` | all | Role-aware analytics or personal banking overview |
| `/accounts` | all | Portfolio / “My accounts” |
| `/accounts/:id` | visible accounts | Balance, holder, controls, ledger |
| `/transactions` | all | Ledger with filters and detail actions |
| `/loans` | all | Consumer applications, staged review queue, EMI calculator, repayment schedule |
| `/deposits` | all | Fixed and recurring deposits with approval, installments, and maturity settlement |
| `/cards` | all | Issued cards, block/unblock requests, card activity |
| `/scheduled-transfers` | all | Future-dated and recurring transfers |
| `/requests` | all | Service requests: account actions, bills, card services, review queue, escalation |
| `/beneficiaries` | all | Saved payees (write for consumers) |
| `/kyc` | all | KYC document submission and verification |
| `/notifications` | all | In-app notification inbox |
| `/approvals` | ADMIN, MANAGER, STAFF | Consumer cash requests and high-value queue |
| `/users` | ADMIN, MANAGER, STAFF | People, branch assignment, KYC, credentials |
| `/reports` | ADMIN, MANAGER | Role/branch-scoped financial reports |
| `/branches`, `/approval-limits` | ADMIN | Branch management and configurable approval ceilings |
| `/audit` | ADMIN | Immutable audit trail |
| `/settings` | ADMIN | Financial controls and system freeze |
| `/profile` | all | Contact details and session security |

The UI is light-first and uses semantic tokens declared in `frontend/src/index.css` and `frontend/tailwind.config.ts` (no raw hex values in components). Keyboard focus is always visible, dialogs trap focus and close on `Escape`, tables expose captions/sort state, and reduced-motion preferences are respected.

---

## 8. Security model

- **Passwords** — Argon2id via `pwdlib`; temporary credentials are generated with `secrets` and must be rotated.
- **Access tokens** — HS256 JWTs, 15 minutes, held only in memory by the SPA.
- **Refresh tokens** — HttpOnly, `SameSite=Strict`, `Path=/api/v1/auth` cookie; rotated on every refresh; hashed and stored in `refresh_tokens`; reuse revokes the session family and raises `TOKEN_REUSE_DETECTED`.
- **Revocation** — `users.token_version` invalidates all outstanding access and refresh tokens on password reset/change, role change, deactivation, or forced logout.
- **RBAC** — dependency-injected role guards on every protected endpoint plus service-level ownership checks.
- **CORS** — explicit origins with credentials enabled. Defaults: `http://localhost:5173`, `http://127.0.0.1:5173`.
- **Errors** — consistent `{ "error": { "code", "message", "details"? } }` envelope; validation details are returned without leaking internals.
- **Cookies in production** — set `COOKIE_SECURE=true`. `SameSite=Strict` requires the frontend and API to be same-site: use subdomains of the same registrable domain (for example `app.example.com` and `api.example.com`). If they must be cross-site, set `COOKIE_SAMESITE=none` and serve both over HTTPS.

---

## 9. Environment variables

### Backend (`backend/.env`)

| Variable | Notes |
| --- | --- |
| `DATABASE_URL` | PostgreSQL URL. Neon native URLs (`sslmode=require`, `channel_binding`) are normalized automatically. |
| `JWT_SECRET_KEY` | Required. Generate with `python -c "import secrets; print(secrets.token_urlsafe(64))"`. |
| `ACCESS_TOKEN_EXPIRE_MINUTES` | Default `15`. |
| `REFRESH_TOKEN_EXPIRE_DAYS` | Default `7`. |
| `REFRESH_COOKIE_NAME` | Default `avarice_refresh_token`. |
| `REFRESH_COOKIE_PATH` | Default `/api/v1/auth`. |
| `COOKIE_SECURE` | `false` for local HTTP, `true` in production. |
| `COOKIE_SAMESITE` | Default `strict`. |
| `CORS_ORIGINS` | Allowed frontend origins — JSON array, comma-separated list, or a single origin. |
| `APP_ENV`, `DEBUG` | `development` / `production`. |
| `INITIAL_ADMIN_*` | Defaults used by `seed.py`. |

### Frontend (`frontend/.env.local`)

| Variable | Notes |
| --- | --- |
| `VITE_API_BASE_URL` | API origin, default `http://localhost:8000`. |
| `VITE_APP_NAME` | Display name. |

---

## 10. Verification

Backend:

```bash
cd backend
.venv/Scripts/ruff.exe check app tests seed.py
.venv/Scripts/python.exe -m pytest -q
.venv/Scripts/python.exe -m alembic check
```

A tagged end-to-end API exercise (login, refresh rotation/reuse, forced password change, provisioning, KYC, account opening, deposit/withdraw/transfer, pending approval, rejection, reversal, settings, analytics, audit, and RBAC denials) was run against a throwaway PostgreSQL cluster and passed.

Frontend:

```bash
cd frontend
npm run typecheck
npm run build
```

A headless-browser pass covered admin and consumer sign-in, every route, refresh-cookie restoration after a hard reload, “sign out all”, and consumer route guarding.

---

## 11. Deployment (100% free tier)

| Layer | Service |
| --- | --- |
| PostgreSQL | **Neon Free** — pooled URL for the API, direct URL for migrations |
| API | **Render Free** web service via root [`render.yaml`](render.yaml) |
| Web console | **Vercel Hobby**, root directory `frontend` |
| Migrations + seed | **GitHub Actions** ([`.github/workflows/deploy-backend.yml`](.github/workflows/deploy-backend.yml)) — the Render free plan has no shell |

Full step-by-step runbook: [`DEPLOYMENT.md`](DEPLOYMENT.md) — database, API, migrations without the paid shell,
admin seeding, Vercel, CORS/cookie setup for the free `*.vercel.app` + `*.onrender.com` split, smoke tests,
keep-alive, rollback, and free-tier troubleshooting.

### Backend

1. Create a Neon project; copy the **pooled** (app) and **direct** (migrations) URLs.
2. Render → **New + → Blueprint** and point it at this repo; fill `DATABASE_URL`, `JWT_SECRET_KEY`,
   `CORS_ORIGINS`, `INITIAL_ADMIN_EMAIL`. The blueprint sets the free plan, Python version, start command,
   and `/health` check.
3. Add the GitHub Actions secrets (`DATABASE_URL_DIRECT`, `JWT_SECRET_KEY`, `RENDER_DEPLOY_HOOK_URL`) and run
   the workflow with `seed_admin: true`. It migrates Neon, seeds the first ADMIN, then deploys the API.
4. Production defaults: `APP_ENV=production`, `DEBUG=false`, `COOKIE_SECURE=true`,
   `COOKIE_SAMESITE=none` (free hostnames are cross-site), `DB_STATEMENT_CACHE_SIZE=0` for PgBouncer.
   Migrations are never run on boot — the API scales to one sleeping instance.

### Frontend

Deploy `frontend/` to Vercel with **Root Directory** set to `frontend`. `frontend/vercel.json` configures the
Vite build, SPA rewrite, immutable asset caching, and baseline security headers; the committed
`package-lock.json` pins the install. Set `VITE_API_BASE_URL` to the API **origin only**
(`https://<service>.onrender.com`) and redeploy after any change — Vite inlines it at build time.

---

## 12. Design system

`frontend/src/index.css` and `frontend/tailwind.config.ts` implement the supplied visual system:

- Ralegrotesk Regular / Arial / sans-serif, base 16px / 400 / 22px
- Light palette: white surfaces, raised `#f5f7fa`, ink `#333333` / `#222222` / `#5c5c5c`, accent `#f37021`
  (text-safe accent `#b23a0b` for AA contrast on white)
- Derived AA-safe success/warning/danger and chart tokens
- Radii 6px containers / 50px pills, spacing 5–16px, motion 200ms
- Semantic shadcn/ui variables, global `:focus-visible` outline, reduced-motion support

Components consume semantic classes (`bg-card`, `text-ink-secondary`, `border-border`, `text-brand-accent`) rather than hard-coded colors. Color tokens are exposed as RGB channels so utility opacity modifiers such as `bg-brand-accent/10` compile correctly.

---

## 13. Possible next steps

- Statement PDF generation and downloadable account statements
- Email/SMS delivery for temporary credentials and approval notices
- Scheduled interest accrual using the stored annual rate
- Full audit retention/export job and SIEM integration
- End-to-end browser tests in CI and containerized deployment manifests
