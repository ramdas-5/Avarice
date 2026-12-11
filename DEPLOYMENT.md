# Deployment Guide — Avarice 2.O

This document is the step-by-step production deployment runbook for this repository. It assumes:

| Component | Technology | Recommended platform |
| --- | --- | --- |
| Database | PostgreSQL 15+ | **Neon** (already supported by `app/core/config.py`) |
| API | FastAPI + Uvicorn + async SQLAlchemy | **Render** web service (Docker/Railway/Fly alternatives in Appendix A) |
| Web console | React + Vite (static build) | **Vercel** (`frontend/vercel.json` already configured) |

Everything below is copy-pasteable. Replace every `example.com` / `CHANGE_ME` value with your own.

---

## 0. Before you deploy (5 minutes)

Run the same checks locally. A deployment that fails these will fail in production.

```bash
# From the repository root
cd backend
python -m pytest -q
python -m ruff check app alembic tests seed.py
python -m alembic heads          # must print exactly one head: 0003_query_indexes

cd ../frontend
npm ci
npm run typecheck
npm run build
```

You need:

- A GitHub repository containing this project (both `backend/` and `frontend/`).
- A Neon account and a Render account.
- A Vercel account.
- A domain you control (**strongly recommended**, see §5 — cookies depend on it).

Generate the JWT secret now and keep it somewhere safe:

```bash
python -c "import secrets; print(secrets.token_urlsafe(64))"
```

---

## 1. Create the PostgreSQL database (Neon)

1. In the Neon console choose **Create project**.
2. Pick the region closest to your backend region (for example `us-east-2` if Render runs in Ohio). Network distance to the database dominates API latency.
3. After creation, open **Connect** and copy **two** connection strings:
   - **Pooled** — the host contains `-pooler`. This is the app runtime URL.
   - **Direct** — no `-pooler` in the host. Use this only for migrations and seeding.
4. Keep the default database name (`neondb`) or create `avarice`; the URL path must match.
5. Confirm TLS is required (`sslmode=require` is in the Neon URL). The backend automatically rewrites `sslmode` → `ssl` for `asyncpg` and appends `ssl=require` in production if it is missing.

Example values:

```text
# Runtime (pooled)
postgresql://avarice_user:CHANGE_ME@ep-cool-name-123456-pooler.us-east-2.aws.neon.tech/avarice?sslmode=require

# Migrations only (direct)
postgresql://avarice_user:CHANGE_ME@ep-cool-name-123456.us-east-2.aws.neon.tech/avarice?sslmode=require
```

Notes:

- Do **not** add `channel_binding` or `pgbouncer=true`; the app strips them, but cleaner URLs avoid confusion.
- Neon free-tier projects suspend when idle. The first request after suspension is slow (cold start). `pool_pre_ping=True` is already configured, so the app reconnects cleanly. For a production banking console use a paid Neon plan with autoscaling/PITR.
- Every Render instance opens its own asyncpg pool. With `DB_POOL_SIZE=5` and `DB_MAX_OVERFLOW=10`, one instance can open **15** connections, two instances **30**. Keep the total below your Neon connection limit.

---

## 2. Deploy the API (Render)

### 2.1 Create the web service

1. Render dashboard → **New +** → **Web Service**.
2. Connect the GitHub repository.
3. Set:

| Setting | Value |
| --- | --- |
| **Name** | `avarice-api` |
| **Region** | same region as Neon |
| **Root Directory** | `backend` |
| **Runtime** | `Python 3` |
| **Build Command** | `pip install --upgrade pip && pip install -r requirements.txt` |
| **Start Command** | `uvicorn app.main:app --host 0.0.0.0 --port $PORT --proxy-headers --forwarded-allow-ips="*"` |
| **Health Check Path** | `/health` |
| **Auto-Deploy** | On commit (recommended) |

4. Add the environment variable `PYTHON_VERSION` = `3.11.9` (any 3.11+ patch release works; the code requires `>=3.11`). Put it in the **Environment** tab, not in `.env`.

> Use an **always-on plan** for a banking app. Render's free web services spin down after inactivity, which adds ~30–60 s to the first request and breaks uptime expectations.

### 2.2 Environment variables

Set these in Render → your service → **Environment**. Values are read from real environment variables first; there is no `.env` file in production.

| Variable | Required | Production value / notes |
| --- | --- | --- |
| `APP_ENV` | yes | `production` — enables the security validators |
| `DEBUG` | yes | `false` |
| `API_V1_PREFIX` | no | `/api/v1` (default) |
| `DATABASE_URL` | yes | Neon **pooled** URL with `sslmode=require` |
| `DB_POOL_SIZE` | yes | `5` (raise only with a matching Neon plan) |
| `DB_MAX_OVERFLOW` | yes | `10` |
| `DB_POOL_RECYCLE_SECONDS` | yes | `300` |
| `DB_STATEMENT_CACHE_SIZE` | yes | `0` — required for Neon/PgBouncer transaction pooling |
| `JWT_SECRET_KEY` | yes | the 64-byte random string from §0; **at least 32 chars** in production |
| `JWT_ALGORITHM` | no | `HS256` |
| `JWT_ISSUER` | no | `avarice` |
| `JWT_AUDIENCE` | no | `avarice-api` |
| `ACCESS_TOKEN_EXPIRE_MINUTES` | no | `15` |
| `REFRESH_TOKEN_EXPIRE_DAYS` | no | `7` |
| `REFRESH_COOKIE_NAME` | no | `avarice_refresh_token` |
| `REFRESH_COOKIE_PATH` | no | `/api/v1/auth` — do not change; the SPA depends on it |
| `COOKIE_SECURE` | yes | `true` — production startup **fails** if this is false |
| `COOKIE_SAMESITE` | yes | `strict` when the frontend and API share a registrable domain (see §5) |
| `CORS_ORIGINS` | yes | JSON array, exactly the frontend origin(s), e.g. `["https://app.example.com"]` |
| `INITIAL_ADMIN_EMAIL` | no | used only by `seed.py`, e.g. `admin@example.com` |
| `INITIAL_ADMIN_PASSWORD` | no | omit and let `seed.py` generate one |
| `INITIAL_ADMIN_FULL_NAME` | no | `System Administrator` |
| `INITIAL_ADMIN_PHONE` | no | optional |

`CORS_ORIGINS` is parsed as JSON by `pydantic-settings`. Use double quotes and no trailing comma:

```text
["https://app.example.com"]
```

Add the Vercel **preview** origin only if you actually need preview deployments to call production:

```text
["https://app.example.com","https://avarice-git-main-yourteam.vercel.app"]
```

Do not use `*`— credentials are enabled and the browser rejects wildcard origins with cookies.

### 2.3 First deploy

Click **Create Web Service** / **Deploy**. The build only installs dependencies; the app does not touch the database until it serves a request, so the first deploy succeeds before migrations run.

Verify liveness immediately (this endpoint does not touch the database):

```bash
curl -fsS https://avarice-api.onrender.com/health
# {"status":"ok","environment":"production"}
```

The database readiness probe will fail until §3 is complete:

```bash
curl -i https://avarice-api.onrender.com/health/db
```

---

## 3. Migrate and seed the database (one time)

Run this once per environment, from any machine that can reach Neon, using the **direct** (non-pooler) URL. A Render **Shell** works; a local shell does too.

### 3.1 Apply migrations

```bash
cd backend
export DATABASE_URL="postgresql://...@ep-...us-east-2.aws.neon.tech/avarice?sslmode=require"
export JWT_SECRET_KEY="$(python -c 'import secrets; print(secrets.token_urlsafe(64))')"
export APP_ENV=production
export COOKIE_SECURE=true

python -m alembic upgrade head
python -m alembic current      # 0003_query_indexes (head)
```

This creates all tables, enums, constraints, and the composite indexes from migration `0003_query_indexes`. Use the direct URL here so DDL does not run through PgBouncer.

### 3.2 Create the first ADMIN

There is **no public registration**. The only way to get the first account is `seed.py`:

```bash
python seed.py \
  --email admin@example.com \
  --full-name "System Administrator"
```

- With no `--password`, a cryptographically random temporary password is printed **once**. Save it before closing the terminal.
- The account is created with `must_change_password=True`; the first login is forced through `POST /api/v1/auth/change-password`.
- Re-running the script is safe: it reports the existing account and exits. To rotate the credential later:

```bash
python seed.py --email admin@example.com --reset-password
```

### 3.3 Verify

```bash
curl -fsS https://avarice-api.onrender.com/health/db
# {"status":"ok","database":"reachable"}

curl -s -X POST https://avarice-api.onrender.com/api/v1/auth/login \
  -H "Content-Type: application/json" \
  -d '{"email":"admin@example.com","password":"THE_TEMPORARY_PASSWORD"}' | head -c 400
```

The login response contains `access_token` and sets the refresh cookie. If login returns `PASSWORD_CHANGE_REQUIRED` on other endpoints, that is the forced-rotation gate working as designed.

---

## 4. Deploy the web console (Vercel)

1. Vercel → **Add New… → Project** → import the same repository.
2. Configure:

| Setting | Value |
| --- | --- |
| **Root Directory** | `frontend` |
| **Framework Preset** | Vite (auto-detected) |
| **Build Command** | `npm run build` (from `frontend/vercel.json`) |
| **Output Directory** | `dist` (from `frontend/vercel.json`) |
| **Install Command** | `npm ci` (or leave the default) |
| **Node.js Version** | 20 LTS or newer |

3. Add the environment variable for **Production** (and Preview if needed):

| Variable | Value |
| --- | --- |
| `VITE_API_BASE_URL` | `https://api.example.com` — the API **origin only**, no `/api/v1`, no trailing slash |
| `VITE_APP_NAME` | `Avarice 2.O` |

4. Click **Deploy**.

`src/lib/api.ts` appends `/api/v1` to `VITE_API_BASE_URL`, so a value ending in `/api/v1` would produce `/api/v1/api/v1/...`.

Vite inlines `VITE_*` variables at **build time**. After changing `VITE_API_BASE_URL`, redeploy the frontend; restarting is not enough.

`frontend/vercel.json` already provides the SPA rewrite (deep links like `/accounts/<uuid>` return `index.html`), immutable caching for `/assets/*`, and baseline security headers. Do not remove the catch-all rewrite.

---

## 5. Domains, CORS, and cookies (the part that usually breaks)

The SPA keeps the access token in memory and authenticates refreshes with an **HttpOnly cookie** scoped to `Path=/api/v1/auth`, `SameSite` per `COOKIE_SAMESITE`, `Secure` per `COOKIE_SECURE`. Choose one of the three layouts below.

### Option A — Same registrable domain (recommended)

```text
app.example.com   -> Vercel (frontend)
api.example.com   -> Render (backend)
```

Both are same-site (`example.com`), so `COOKIE_SAMESITE=strict` works and the refresh cookie is sent on `api.example.com` requests.

DNS:

| Type | Name | Value |
| --- | --- | --- |
| `CNAME` | `app` | target shown by Vercel for the domain |
| `CNAME` | `api` | `avarice-api.onrender.com` |

Configuration:

- Render → Settings → Custom Domains → add `api.example.com` (Render issues the TLS certificate).
- Vercel → Project → Settings → Domains → add `app.example.com`.
- Render env: `CORS_ORIGINS=["https://app.example.com"]`, `COOKIE_SECURE=true`, `COOKIE_SAMESITE=strict`.
- Vercel env: `VITE_API_BASE_URL=https://api.example.com` (redeploy).

### Option B — Vercel rewrite proxy (single public origin)

Keep everything on `app.example.com`; Vercel proxies `/api/*` to Render. No third-party cookie, no CORS, no extra DNS record.

1. Set the frontend variable `VITE_API_BASE_URL` to an **empty string** so requests go to the relative path `/api/v1/...`.
2. In `frontend/vercel.json`, add the API rewrite **before** the SPA catch-all:

```json
"rewrites": [
  {
    "source": "/api/:path*",
    "destination": "https://avarice-api.onrender.com/api/:path*"
  },
  {
    "source": "/(.*)",
    "destination": "/index.html"
  }
]
```

3. Render env: `CORS_ORIGINS=["https://app.example.com"]` still (harmless; requests are same-origin from the browser's perspective).
4. After deploying, open DevTools → Application → Cookies and confirm `avarice_refresh_token` is stored for `app.example.com` with `Path=/api/v1/auth`, `HttpOnly`, `Secure`.

If the cookie is not set, the proxy is not forwarding `Set-Cookie`; in that case use Option A.

### Option C — Truly cross-site (not recommended)

e.g. `avarice.vercel.app` calling `avarice-api.onrender.com`. This requires:

```text
COOKIE_SAMESITE=none
COOKIE_SECURE=true
CORS_ORIGINS=["https://avarice.vercel.app"]
```

`SameSite=None` cookies are third-party cookies: Safari's ITP and Chrome's third-party cookie restrictions can block or partition them, so silent refresh may fail intermittently. Only use this for a short-lived demo. Custom domains (Option A) avoid the whole class of problem.

### Quick CORS sanity check

```bash
curl -i -X OPTIONS https://api.example.com/api/v1/auth/login \
  -H "Origin: https://app.example.com" \
  -H "Access-Control-Request-Method: POST" \
  -H "Access-Control-Request-Headers: content-type"
```

Expect `access-control-allow-origin: https://app.example.com` and `access-control-allow-credentials: true`. A missing header means `CORS_ORIGINS` does not exactly match the browser origin (scheme + host + port).

---

## 6. Production smoke test

Run in this order. Each line should pass before moving on.

```bash
# 1. Liveness / readiness
curl -fsS https://api.example.com/health
curl -fsS https://api.example.com/health/db

# 2. OpenAPI is served
curl -fsS -o /dev/null -w "%{http_code}\n" https://api.example.com/docs

# 3. Unauthenticated access is denied
curl -s -o /dev/null -w "%{http_code}\n" https://api.example.com/api/v1/accounts   # 401

# 4. Frontend is served
curl -fsS -o /dev/null -w "%{http_code}\n" https://app.example.com
```

Then in a browser (use a private window):

1. Sign in as the seeded admin with the temporary password → you are forced to `/change-password`.
2. Set a strong new password → land on `/dashboard`.
3. DevTools → Application → Cookies: one `avarice_refresh_token`, `HttpOnly`, `Secure`, `Path=/api/v1/auth`, `SameSite=Strict` (Option A).
4. Hard-reload: the access token is gone from memory but `POST /auth/refresh` restores the session (you stay signed in).
5. Provision a STAFF and a CONSUMER user; verify KYC, open accounts for the consumer, and sign in as the consumer in another private window.
6. Consumer submits a deposit request → it stays `PENDING`; staff approves it on `/approvals` → balance increases.
7. Consumer submits a withdrawal, staff rejects it with a reason → status `FAILED`, no balance change.
8. `/audit` as admin shows the login, provisioning, account, and approval entries.
9. Sign out → refresh cookie is cleared; protected routes redirect to `/login`.

If step 5–6 are performed on the live database, remember that this is real financial data. Use a staging environment for destructive testing.

---

## 7. Security hardening checklist

- [ ] `APP_ENV=production`, `DEBUG=false`.
- [ ] `JWT_SECRET_KEY` is at least 32 random characters and stored only in the platform secret store (never in git, never in the frontend).
- [ ] `COOKIE_SECURE=true`; HTTPS enforced on both domains (Render/Vercel do this automatically).
- [ ] `CORS_ORIGINS` lists exact origins, no wildcards.
- [ ] Seeded admin password rotated on first login; no shared admin credentials.
- [ ] Only `VITE_*` values reach the browser. Never expose `DATABASE_URL`, `JWT_SECRET_KEY`, or `INITIAL_ADMIN_PASSWORD` to Vercel.
- [ ] Enable Neon **point-in-time restore** / backups and test a restore once.
- [ ] Set up uptime monitoring against `/health` (liveness) and `/health/db` (readiness).
- [ ] Add edge rate limiting (Cloudflare, Vercel WAF, or Render-level) on `/api/v1/auth/*`. The app has no built-in rate limiter.
- [ ] Restrict `/docs` and `/openapi.json` at the edge if exposing the API schema is undesirable.
- [ ] Keep `pytest`, `ruff`, `npm run typecheck`, and `npm run build` green in CI before deploy.
- [ ] Review the audit log retention policy with your compliance requirements; `audit_logs` is append-only by design.

---

## 8. Day-2 operations

### Deploying a change

1. Merge to the deploy branch.
2. If the change includes a migration: run `alembic upgrade head` against the **direct** URL **before** the new code starts serving (or in a release step). The API is backward compatible within this repo, but migrations are never applied automatically on boot.
3. Render auto-deploys the API; Vercel auto-deploys the frontend.
4. Re-run the `curl` checks in §6.
5. `alembic current` should equal `alembic heads`; `alembic check` reports schema drift.

### Rolling back

- **Code:** Render → Deploys → *Rollback*; Vercel → Deployments → *Promote* the previous build.
- **Indexes only:** `alembic downgrade 0002_auth_banking` drops the performance indexes added by `0003_query_indexes`; it is data-safe.
- **Never** downgrade below `0001_initial_schema` on a database with real data — that drops tables.

### Scaling

- The API is stateless; sessions are DB-backed (`refresh_tokens`, `users.token_version`), so multiple instances need no sticky sessions.
- Connection budget: `instances × (DB_POOL_SIZE + DB_MAX_OVERFLOW)` must stay under the Neon limit. Two instances with the defaults = 30 connections.
- Keep `DB_STATEMENT_CACHE_SIZE=0` with the pooled endpoint. Raise `DB_POOL_SIZE` before adding workers; `uvicorn` workers each get their own pool.
- Dashboard and list endpoints use pagination (`page_size` max 100). Keep it that way; do not add unbounded `all()` queries.

---

## 9. Troubleshooting

| Symptom | Cause | Fix |
| --- | --- | --- |
| Startup fails: `JWT_SECRET_KEY must be at least 32 characters` | `APP_ENV=production` validator | Use a longer secret |
| Startup fails: `COOKIE_SECURE must be true` | production validator | Set `COOKIE_SECURE=true` |
| `InvalidCatalogName` / `database "..." does not exist` | URL path wrong | Copy the full Neon URL; do not edit the database name |
| `prepared statement "__asyncpg_stmt_..." already exists` | statement cache against PgBouncer | `DB_STATEMENT_CACHE_SIZE=0` |
| Login succeeds but reload signs you out | cookie not stored / not sent | Check `Secure`, `SameSite`, and the §5 layout; confirm `Path=/api/v1/auth` |
| Browser console CORS error on login | origin mismatch or wildcard | Set `CORS_ORIGINS` to the exact `https://` origin and redeploy |
| `NETWORK_ERROR` in the UI | wrong `VITE_API_BASE_URL` or backend asleep | Use origin only, no `/api/v1`; use an always-on plan |
| 403 `PASSWORD_CHANGE_REQUIRED` | forced first-login rotation | Call `POST /api/v1/auth/change-password`; seed with `--no-force-change` only for non-production |
| 502/503 immediately after deploy | app still booting / health check failing | Check Render logs; `/health` must return 200 |
| Migrations fail through the pooled host | PgBouncer transaction pooling and DDL | Run Alembic with the direct Neon URL |
| Empty tables after deploy | migrations applied to a different database/branch | Check `alembic current` against the same `DATABASE_URL` the API uses |

---

## Appendix A — Docker / other hosts

If you deploy to Fly.io, Railway, Google Cloud Run, Azure Container Apps, or a VPS, use this `backend/Dockerfile` as the build unit (it honors `$PORT`):

```dockerfile
FROM python:3.11-slim

ENV PYTHONDONTWRITEBYTECODE=1 \
    PYTHONUNBUFFERED=1 \
    PORT=8000

WORKDIR /app

COPY requirements.txt .
RUN pip install --no-cache-dir -r requirements.txt

COPY app ./app
COPY alembic ./alembic
COPY alembic.ini seed.py ./

EXPOSE 8000

CMD ["sh", "-c", "uvicorn app.main:app --host 0.0.0.0 --port ${PORT} --proxy-headers --forwarded-allow-ips=*"]
```

Build and run locally to validate:

```bash
cd backend
docker build -t avarice-api .
docker run --rm -p 8000:8000 --env-file .env avarice-api
```

Container hosts must still set every variable from §2.2 and run `alembic upgrade head` once with the direct Neon URL.

## Appendix B — Complete environment reference

Backend (`APP_ENV=production` minimum):

```text
APP_ENV=production
DEBUG=false
DATABASE_URL=postgresql://USER:PASSWORD@ep-xxxx-pooler.REGION.aws.neon.tech/avarice?sslmode=require
DB_POOL_SIZE=5
DB_MAX_OVERFLOW=10
DB_POOL_RECYCLE_SECONDS=300
DB_STATEMENT_CACHE_SIZE=0
JWT_SECRET_KEY=CHANGE_ME_64_RANDOM_CHARS
JWT_ALGORITHM=HS256
JWT_ISSUER=avarice
JWT_AUDIENCE=avarice-api
ACCESS_TOKEN_EXPIRE_MINUTES=15
REFRESH_TOKEN_EXPIRE_DAYS=7
REFRESH_COOKIE_NAME=avarice_refresh_token
REFRESH_COOKIE_PATH=/api/v1/auth
COOKIE_SECURE=true
COOKIE_SAMESITE=strict
CORS_ORIGINS=["https://app.example.com"]
INITIAL_ADMIN_EMAIL=admin@example.com
INITIAL_ADMIN_FULL_NAME=System Administrator
```

Frontend (Vercel, build-time):

```text
VITE_API_BASE_URL=https://api.example.com
VITE_APP_NAME=Avarice 2.O
```
