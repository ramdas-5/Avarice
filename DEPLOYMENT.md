# Deployment Guide — Avarice 2.O (100% free tier)

This is the complete, copy-pasteable runbook for putting Avarice 2.O online **without paying for anything**:
Neon Free (PostgreSQL), Render Free (FastAPI), Vercel Hobby (React console), and GitHub Actions (free
migrations — this replaces the paid Render shell).

Every command and setting below is exact. Replace `<...>` placeholders with your own values.

---

## 0. The stack, and what "free" actually means

| Layer | Service | Free plan | Important limits |
| --- | --- | --- | --- |
| Database | **Neon** (PostgreSQL 15+) | Free | ~0.5 GB storage; compute scales to zero when idle; pooled + direct endpoints |
| API | **Render** Web Service | Free | 750 instance hours/month; **sleeps after 15 min idle**; 512 MB RAM / 0.1 CPU; **no shell**, **no pre-deploy command**, ephemeral disk |
| Web console | **Vercel** Hobby | Free | Static Vite build; Hobby is licensed for personal/non-commercial projects |
| Migrations | **GitHub Actions** | Free | 2,000 min/month on private repos, unlimited on public |
| Keep-alive (optional) | UptimeRobot / cron-job.org | Free | 5–10 min HTTP pings keep the API warm |

**Why the old runbook did not work for free:** Render's *Shell* and *Pre-Deploy Command* are paid features.
On the free plan you cannot open a terminal in the container, so `alembic upgrade head` and `seed.py`
must run somewhere else. This guide runs them from GitHub Actions (§4, Path A) or from your own laptop
(§4, Path B).

**Architecture**

```text
Browser
  │  https://<project>.vercel.app        (static SPA, Vercel Hobby)
  │  fetch https://<service>.onrender.com/api/v1/...
  ▼
Render free web service (Uvicorn + FastAPI)
  │  asyncpg (TLS, statement cache off)
  ▼
Neon free PostgreSQL  (pooled endpoint for the app, direct endpoint for migrations)

GitHub Actions ── alembic upgrade head ──► Neon (direct endpoint)
              └──► curl Render deploy hook ──► new API release
```

Because the SPA and the API live on two different free hostnames (`*.vercel.app` and `*.onrender.com`),
the refresh cookie is **cross-site** and must be `SameSite=None; Secure`. §6 covers this in detail —
it is the single most common reason a free deployment "logs in but logs out on reload".

---

## 1. Prerequisites (10 minutes)

1. A **GitHub repository** containing this project (both `backend/` and `frontend/`). If it is not pushed yet:

   ```bash
   git init
   git add .
   git commit -m "Avarice 2.O"
   git branch -M main
   git remote add origin https://github.com/<you>/<repo>.git
   git push -u origin main
   ```

2. Free accounts: [neon.tech](https://neon.tech), [render.com](https://render.com), [vercel.com](https://vercel.com).
   Sign in to Render and Vercel **with GitHub** so the repositories are visible.
3. Python 3.11+ and Node 20+ locally (only needed for the local verification and the local-migration path).
4. Generate the JWT secret now — you will paste the same value into Render and GitHub:

   ```bash
   python -c "import secrets; print(secrets.token_urlsafe(64))"
   ```

5. Verify the repository builds before deploying (a failing build burns free minutes and is hard to debug
   on a platform with no shell):

   ```bash
   cd backend
   pip install -r requirements.txt
   python -m ruff check app alembic tests seed.py
   python -m alembic heads            # prints exactly one head: 0004_loans
   cd ../frontend
   npm ci
   npm run build
   ```

   `npm ci` works because `frontend/package-lock.json` is committed — Vercel uses the same lockfile, so
   the deployed bundle matches what you tested.

---

## 2. Create the free PostgreSQL database (Neon)

1. Neon Console → **New Project**.
   - **Name:** `avarice`
   - **Postgres version:** the current default (15 or newer; the schema needs `pgcrypto`/`JSONB`, both built in).
   - **Region:** pick the closest to your Render region. This guide uses **AWS us-east-2 (Ohio)** for both —
     database latency dominates API latency, so match them.
2. After provisioning, open **Connect** (or *Dashboard → Connection string*) and copy **two** strings:

   | Purpose | Host looks like | Used by |
   | --- | --- | --- |
   | **Pooled** | `ep-xxxx-pooler.us-east-2.aws.neon.tech` | the API on Render (`DATABASE_URL`) |
   | **Direct** | `ep-xxxx.us-east-2.aws.neon.tech` (no `-pooler`) | `alembic` + `seed.py` (`DATABASE_URL_DIRECT`) |

3. Keep `?sslmode=require` in both URLs. The backend rewrites `sslmode` → asyncpg's `ssl` automatically
   (see `backend/app/core/config.py`), and forces TLS in production even if the query string is missing.
4. Choose the database name (default `neondb`) and keep it identical in both URLs.
5. Do **not** append `channel_binding=...` or `pgbouncer=true`; the app strips them, but cleaner URLs avoid
   confusion.

Example (yours will differ — never commit these):

```text
Pooled : postgresql://neondb_owner:<pw>@ep-cool-name-123456-pooler.us-east-2.aws.neon.tech/neondb?sslmode=require
Direct : postgresql://neondb_owner:<pw>@ep-cool-name-123456.us-east-2.aws.neon.tech/neondb?sslmode=require
```

**Free-plan note:** Neon suspends compute after a few idle minutes. The first query after suspension takes a
second or two; the engine already uses `pool_pre_ping=True`, so it reconnects cleanly. This is also why the
API's cold start can look slow — two cold services waking at once.

---

## 3. Deploy the API (Render free web service)

Two equivalent routes. **A** is faster and reproducible; **B** is the manual dashboard route.

### Route A — Blueprint (recommended)

`render.yaml` in the repository root already defines the whole free service.

1. Render Dashboard → **New +** → **Blueprint**.
2. Select the repository. Render finds `render.yaml`, shows one service: `avarice-api`, plan **Free**,
   root dir `backend`, health check `/health`.
3. Fill the prompted values that are marked `sync: false`:

   | Prompt | Value |
   | --- | --- |
   | `DATABASE_URL` | the **pooled** Neon URL from §2 |
   | `JWT_SECRET_KEY` | the 64-char secret from §1.4 |
   | `CORS_ORIGINS` | `["http://localhost:5173"]` for now — updated in §6 once the Vercel domain exists |

   `INITIAL_ADMIN_EMAIL` is created with a placeholder (`admin@avaricebank.com`) so it never blocks the
   blueprint. Edit it in **Environment** after creation; the seeding step in §4 passes the real address
   from a GitHub secret anyway.

4. Click **Apply**. Render builds with `pip install -r requirements.txt` and starts
   `uvicorn app.main:app --host 0.0.0.0 --port $PORT --proxy-headers --forwarded-allow-ips="*"`.
5. Note the service URL: `https://<service-name>.onrender.com`. Service names are globally unique — if
   `avarice-api` is taken, Render shows an error and you pick e.g. `avarice-api-<initials>`; the URL follows.

### Route B — Manual web service

Render → **New +** → **Web Service** → connect the repo → set exactly:

| Setting | Value |
| --- | --- |
| Name | `avarice-api` (or any unique name) |
| Language / Runtime | **Python 3** |
| Region | **Ohio (us-east-2)** — same as Neon |
| Branch | `main` |
| Root Directory | `backend` |
| Build Command | `pip install --upgrade pip && pip install -r requirements.txt` |
| Start Command | `uvicorn app.main:app --host 0.0.0.0 --port $PORT --proxy-headers --forwarded-allow-ips="*"` |
| Instance Type | **Free** |
| Health Check Path | `/health` |
| Auto-Deploy | **No** (deploys are triggered by §3.3) |

Then add the environment variables from the table below (Render → your service → **Environment**).

### 3.1 Environment variables

`APP_ENV=production` turns on startup validation: the service **refuses to boot** if `JWT_SECRET_KEY` is
shorter than 32 characters or `COOKIE_SECURE` is not `true`.

| Variable | Value |
| --- | --- |
| `PYTHON_VERSION` | `3.12.8` |
| `APP_ENV` | `production` |
| `DEBUG` | `false` |
| `DATABASE_URL` | pooled Neon URL, keep `?sslmode=require` |
| `DB_POOL_SIZE` | `5` |
| `DB_MAX_OVERFLOW` | `5` |
| `DB_POOL_RECYCLE_SECONDS` | `300` |
| `DB_STATEMENT_CACHE_SIZE` | `0` |
| `JWT_SECRET_KEY` | the 64-char secret (≥32 chars required) |
| `COOKIE_SECURE` | `true` |
| `COOKIE_SAMESITE` | `none` |
| `CORS_ORIGINS` | `["https://<project>.vercel.app"]` (filled in §6) |
| `INITIAL_ADMIN_EMAIL` | your admin email (seed only) |
| `INITIAL_ADMIN_FULL_NAME` | `System Administrator` |

`CORS_ORIGINS` accepts any of these shapes (scheme required, no trailing slash, no quotes needed):

```text
["https://<project>.vercel.app"]                  # JSON array
https://<project>.vercel.app                    # single origin, plain text
https://a.vercel.app,https://b.vercel.app       # comma separated (also: a preview origin)
```

An empty value no longer crashes the boot: the API logs a warning and falls back to the localhost
defaults, so `/health` stays reachable until you add the real origin. Origins must match the browser
origin **exactly** (scheme + host, no trailing slash), and `*` is refused at startup because the browser
rejects `Access-Control-Allow-Origin: *` on credentialed requests.

### 3.2 First boot check

The build only installs dependencies, so the first deploy succeeds even before the schema exists. Verify
liveness (this endpoint does not touch the database):

```bash
curl -fsS https://<service>.onrender.com/health
# {"status":"ok","environment":"production"}
```

Then check database connectivity:

```bash
curl -fsS https://<service>.onrender.com/health/db
# {"status":"ok","database":"reachable"}
```

`/health/db` runs `SELECT 1`, so it passes on a completely empty database — it proves network + credentials,
not the schema. The schema is only correct once §4 has applied migrations (`alembic current` → `0004_loans`).

> A free instance that has been idle may take **30–60 seconds** to answer the first request. If the very
> first `curl` times out, run it again — the instance is thawing, not broken.

### 3.3 Configure the deploy hook (free replacement for auto-deploy)

Render → your service → **Settings** → **Deploy Hook** → *Create Deploy Hook* → copy the URL
(`https://api.render.com/deploy/srv-...?key=...`).

The hook is a plain `POST` and is available on the free plan. It is used by the GitHub Actions workflow in
§4 so that **migrations always run before new code goes live**. You can also trigger it from the dashboard
with **Manual Deploy → Deploy latest commit** whenever you prefer.

---

## 4. Migrations and the first ADMIN — without the paid shell

Pick one path. Both are free; use **Path A** for automatic deploys.

### Path A — GitHub Actions (recommended)

The workflow `.github/workflows/deploy-backend.yml` runs `alembic upgrade head` against Neon, optionally
seeds the admin, then calls the Render deploy hook.

1. Add repository secrets — GitHub → **Settings → Secrets and variables → Actions → New repository secret**:

   | Secret | Value |
   | --- | --- |
   | `DATABASE_URL_DIRECT` | the **direct** (no `-pooler`) Neon URL |
   | `JWT_SECRET_KEY` | the same 64-char secret set on Render |
   | `RENDER_DEPLOY_HOOK_URL` | the hook from §3.3 |
   | `INITIAL_ADMIN_EMAIL` | your admin email (needed only for seeding) |
   | `INITIAL_ADMIN_PASSWORD` | optional; omit and the seed generates a strong one. Minimum 12 chars if set |
   | `INITIAL_ADMIN_FULL_NAME` | optional, defaults to `System Administrator` |

   Optional repository **variable** (same screen, **Variables** tab): `API_BASE_URL` —
   the public API origin used by the post-deploy commit check. It defaults to
   `https://avarice-api.onrender.com`; set it if your Render URL differs.

2. Run it: GitHub → **Actions** → **Backend — migrate & deploy** → **Run workflow** → branch `main`:
   - `seed_admin`: **true** (first run only)
   - `deploy`: **true**

3. Watch the log. Success looks like:

   ```text
   INFO  [alembic.runtime.migration] Running upgrade  -> 0001_initial_schema
   INFO  [alembic.runtime.migration] Running upgrade 0001_initial_schema -> 0002_auth_banking
   INFO  [alembic.runtime.migration] Running upgrade 0002_auth_banking -> 0003_query_indexes
   INFO  [alembic.runtime.migration] Running upgrade 0003_query_indexes -> 0004_loans
   ...
   0004_loans (head)
   ADMIN created successfully (id=...)
   Render deploy triggered.
   ```

**If the job fails within ~20 seconds**, the log will not show Alembic at all — that is almost always a
missing repository secret, not a code problem. The workflow starts with a *Preflight — verify secrets* step
that names the exact secret to add:

```text
::error::DATABASE_URL_DIRECT is empty. Add the Neon DIRECT (non-pooler) connection string as a
repository secret: Settings -> Secrets and variables -> Actions -> New repository secret.
```

Secrets are never available to workflows triggered from a fork, and a secret that was created under
**Environments** instead of **repository secrets** is invisible here. After adding the missing value,
re-run with **Re-run all jobs** (input values are remembered).

The step after it, *Check database connectivity*, prints `Connected: PostgreSQL ...` on success and, on
failure, an `::error::Cannot reach Neon: ...` line that separates bad credentials from an unreachable or
suspended database.

4. **If the seed step generated the password**, copy it from the job log immediately (Actions logs are
   visible to anyone with repository access; for a private repo that is fine, but store the password in a
   manager and consider rotating it after first login). To avoid printing a password in logs, set the
   `INITIAL_ADMIN_PASSWORD` secret and seed with that value instead.

After this, every push to `main` that touches `backend/**` re-runs migrations and deploys automatically.
`alembic upgrade head` is idempotent, so an unchanged schema is a no-op.

### Path B — From your laptop (no GitHub Actions)

Use the **direct** Neon URL; DDL through PgBouncer can fail.

macOS / Linux:

```bash
cd backend
export DATABASE_URL="postgresql://...@ep-xxxx.us-east-2.aws.neon.tech/neondb?sslmode=require"
export JWT_SECRET_KEY="<your 64-char secret>"
export APP_ENV=production
export COOKIE_SECURE=true
python -m alembic upgrade head
python -m alembic current        # 0004_loans (head)
```

Windows (Git Bash — same commands, or PowerShell with `$env:DATABASE_URL="..."`):

```bash
cd backend
DATABASE_URL="postgresql://...@ep-xxxx.us-east-2.aws.neon.tech/neondb?sslmode=require" \
JWT_SECRET_KEY="<your secret>" \
APP_ENV=production \
COOKIE_SECURE=true \
python -m alembic upgrade head
```

Then create the administrator (the API has **no public registration**):

```bash
python seed.py --email admin@yourdomain.com --full-name "System Administrator"
```

- No `--password` → a random temporary password is printed **once**. Save it.
- The account is created with `must_change_password=true`; the first login is forced through
  `POST /api/v1/auth/change-password`.
- Re-running is safe (it reports the existing account). Rotate later with
  `python seed.py --email admin@yourdomain.com --reset-password`.

Finally trigger the deploy: Render dashboard → **Manual Deploy → Deploy latest commit** (free), or
`curl -X POST https://api.render.com/deploy/srv-...?key=...`.

### Path C — Render Shell

**Not available on the free plan** (paid feature). This is exactly why Path A/B exist.

### ### Verify

```bash
curl -fsS https://<service>.onrender.com/health/db
# {"status":"ok","database":"reachable"}
```
These endpoints do not require the schema; confirm the schema itself from the Actions log (`alembic current`)
or locally with the **pooled** URL:

```bash
DATABASE_URL="<pooled url>" python -m alembic current   # 0004_loans (head)
```

---

## 5. Deploy the web console (Vercel Hobby)

1. Vercel → **Add New… → Project** → import the same repository.
2. Configure:

   | Setting | Value |
   | --- | --- |
   | Framework Preset | **Vite** (auto-detected) |
   | Root Directory | `frontend` |
   | Build Command | `npm run build` (from `frontend/vercel.json`) |
   | Output Directory | `dist` (from `frontend/vercel.json`) |
   | Install Command | leave default — the committed `package-lock.json` makes Vercel use `npm ci` |
   | Node.js Version | 20 LTS or newer (Project → Settings → General) |

3. Environment variables (Production **and** Preview):

   | Variable | Value |
   | --- | --- |
   | `VITE_API_BASE_URL` | `https://<service>.onrender.com` — **origin only**, no `/api/v1`, no trailing slash |
   | `VITE_APP_NAME` | `Avarice 2.O` |

4. **Deploy**. Note the production domain: `https://<project>.vercel.app`.
5. `frontend/vercel.json` already ships the SPA rewrite (deep links like `/accounts/<uuid>` return
   `index.html`), immutable caching for hashed assets, and baseline security headers.

Two rules that break deployments if ignored:

- `src/lib/api.ts` appends `/api/v1` itself. A value ending in `/api/v1` produces `/api/v1/api/v1/...`.
- Vite inlines `VITE_*` values at **build time**. Changing `VITE_API_BASE_URL` requires a **redeploy**
  (Vercel → Deployments → ⋯ → Redeploy), not just a restart.

Preview deployments get their own random hostname. Either add that preview origin to `CORS_ORIGINS`
temporarily, or always test against the production domain.

---

## 6. Connect the two: CORS and the cross-site cookie

Free hostnames `*.vercel.app` and `*.onrender.com` are **different sites**, so the refresh cookie is a
third-party cookie. Two settings make it work:

```text
COOKIE_SECURE=true
COOKIE_SAMESITE=none
CORS_ORIGINS=["https://<project>.vercel.app"]
```

Steps:

1. Render → your service → **Environment**:
   - `CORS_ORIGINS` = `https://<project>.vercel.app` (exact origin, no trailing slash — a JSON array
     `["https://<project>.vercel.app"]` works too)
   - `COOKIE_SECURE` = `true`
   - `COOKIE_SAMESITE` = `none`
2. Save — Render redeploys automatically when env vars change (or press **Manual Deploy**).
3. In the browser DevTools → **Application → Cookies → `https://<service>.onrender.com`** after logging in,
   confirm `avarice_refresh_token` exists with `HttpOnly`, `Secure`, `SameSite=None`, `Path=/api/v1/auth`.

**Browser support:** `SameSite=None` works in Chrome, Edge and Firefox. Safari (and iOS in-app browsers)
blocks third-party cookies by default, so there the silent refresh can fail and a hard reload may return
you to `/login`. If you need Safari to work, use the single-origin proxy below — still free.

### Optional: single-origin proxy (no third-party cookies at all)

Everything is served from `https://<project>.vercel.app`; Vercel proxies `/api/*` to Render, so the cookie
is first-party in every browser.

1. Vercel → Project → Settings → Environment Variables: set `VITE_API_BASE_URL` to an **empty string**, then
   redeploy (requests become relative `/api/v1/...`).
2. Replace `rewrites` in `frontend/vercel.json` — the API rule **must precede** the SPA catch-all:

   ```json
   "rewrites": [
     { "source": "/api/:path*", "destination": "https://<service>.onrender.com/api/:path*" },
     { "source": "/(.*)", "destination": "/index.html" }
   ]
   ```

3. Render env: `COOKIE_SAMESITE=strict` (or `lax`) and `CORS_ORIGINS=["https://<project>.vercel.app"]`.
4. Caveat: the proxy waits on the API. While the free instance is cold (~30–60 s) the first proxied
   request can time out — reload once. Keeping the API warm (§8) removes this.

### CORS sanity check

```bash
curl -i -X OPTIONS https://<service>.onrender.com/api/v1/auth/login \
  -H "Origin: https://<project>.vercel.app" \
  -H "Access-Control-Request-Method: POST" \
  -H "Access-Control-Request-Headers: content-type"
```

Expect `access-control-allow-origin: https://<project>.vercel.app` and
`access-control-allow-credentials: true`. If either header is missing, `CORS_ORIGINS` does not match the
browser origin exactly (scheme + host, no trailing slash) or the service has not restarted yet.

---

## 7. Smoke test the free deployment

```bash
export API=https://<service>.onrender.com
export APP=https://<project>.vercel.app

curl -fsS $API/health                                  # {"status":"ok",...}
curl -fsS $API/health/db                               # database reachable
curl -s -o /dev/null -w "%{http_code}\n" $API/docs     # 200
curl -s -o /dev/null -w "%{http_code}\n" $API/api/v1/accounts   # 401 (auth is enforced)
curl -fsS -o /dev/null -w "%{http_code}\n" $APP        # 200
```

Then in a private/incognito window:

1. Sign in with the seeded admin. With `must_change_password=true` you land on `/change-password`.
2. Set a strong password → you arrive at `/dashboard`.
3. DevTools → Application → Cookies: one `avarice_refresh_token`, `HttpOnly`, `Secure`,
   `SameSite=None`, `Path=/api/v1/auth`.
4. Hard reload — the access token is memory-only, so the app must call `POST /auth/refresh` and keep you
   signed in. If it kicks you to `/login`, revisit §6.
5. As admin, provision a STAFF user and a CONSUMER user, verify the consumer's KYC, open an account.
6. Consumer requests a deposit → stays `PENDING`; staff approves on `/approvals` → balance increases.
7. Consumer requests a withdrawal → staff rejects with a reason → `FAILED`, balance unchanged.
8. `/audit` shows the login, provisioning, account and approval entries (ADMIN only).
9. Sign out → the refresh cookie is cleared and protected routes redirect to `/login`.

---

## 8. Cold starts and keeping it up (free)

| Reality | Mitigation |
| --- | --- |
| Render sleeps after 15 min idle; wake costs ~30–60 s | Accept it for a demo, or ping every 5–10 min (§below) |
| Free plan = 750 instance-hours/month | One service awake 24/7 uses ~744 h — it fits, with no room for a second free service |
| Neon scales to zero when idle | First query after wake is slower; `pool_pre_ping` handles reconnects |
| Free instance has 512 MB / 0.1 CPU | Keep `uvicorn` at a **single** worker; do not raise `DB_POOL_SIZE` |

**Free keep-alive:** create a monitor at UptimeRobot (free, 5-minute interval) or cron-job.org pointing at
`https://<service>.onrender.com/health`. That endpoint is cheap and does not touch the database — ideal for
keeping the instance awake without burning Neon compute hours. Note that this consumes most of the 750-hour
monthly allowance, so use it only while you need the demo to be instantly responsive.

---

## 9. Day-2 operations (free plan)

**Deploy a change**

1. Push to `main`. Backend changes → GitHub Actions runs migrations, then triggers the Render deploy hook.
   Frontend changes → Vercel builds and promotes automatically.
2. Re-run the §7 `curl` checks.
3. If you use the manual path: run `alembic upgrade head` **before** clicking *Manual Deploy* in Render, so
   new code never meets an old schema.

**Roll back**

- API: Render → **Deploys** → ⋯ → **Rollback** to the previous build (free), then
  `alembic downgrade <previous_revision>` from GitHub Actions/local if the release included a migration.
- Web: Vercel → **Deployments** → **Promote to Production** on the previous build.
- Migrations: `alembic downgrade 0003_query_indexes` drops only the `loans` table added by `0004_loans`
  (data-safe). `alembic downgrade 0002_auth_banking` then drops only the indexes added by `0003_query_indexes`. Never downgrade below `0001_initial_schema` on a database with real data — it drops tables.

**Logs without a shell**

- Render → your service → **Logs** (live tail and search, free).
- Vercel → Project → **Deployments → Functions/Build logs**.
- GitHub Actions run logs for migration output.

**Useful one-offs from your laptop** (all free, all against the **direct** Neon URL):

```bash
alembic current                # deployed revision
alembic heads                  # should match: 0004_loans
python seed.py --email admin@yourdomain.com --reset-password
```

---

## 10. Troubleshooting (free-tier specific)

| Symptom | Cause | Fix |
| --- | --- | --- |
| Service fails to boot: `JWT_SECRET_KEY must be at least 32 characters` | production validator | Use the 64-char secret from §1.4 |
| Service fails to boot: `COOKIE_SECURE must be true` | production validator | Set `COOKIE_SECURE=true` |
| Boot fails: `error parsing value for field "cors_origins"` / `JSONDecodeError: Expecting value: line 1 column 1` | an older build required strict JSON and the env var was empty or unquoted | Pull the latest `main` (the parser now accepts bare origins, comma lists and empty values), or re-enter the value as `["https://<project>.vercel.app"]` |
| Boots, but the browser logs CORS errors | `CORS_ORIGINS` still on the localhost fallback (warning in the Render log) | Set it to the exact Vercel origin, save, wait for the restart |
| Build fails: `No module named ...` | `rootDir` not set to `backend` | Route A handles it; on Route B set Root Directory = `backend` |
| `prepared statement "__asyncpg_stmt_..." already exists` | statement cache against PgBouncer | `DB_STATEMENT_CACHE_SIZE=0` |
| Login works, reload signs you out | Strict cookie on a cross-site request | `COOKIE_SAMESITE=none` + `COOKIE_SECURE=true` (§6), or use the proxy |
| Browser console: CORS origin mismatch | `CORS_ORIGINS` ≠ exact `https://` origin | Fix the value (see §3.1 for accepted shapes), save, wait for restart |
| `NETWORK_ERROR` in the UI | wrong `VITE_API_BASE_URL` (e.g. includes `/api/v1`) or instance asleep | Use origin only; wait for the cold start; redeploy after changing the variable |
| First request after idle times out | free instance waking | Retry; optionally add a keep-alive ping (§8) |
| `alembic` hangs or fails with DDL errors | pooled (PgBouncer) endpoint used for migrations | Use the direct URL (`DATABASE_URL_DIRECT`) |
| Actions job fails in ~20 s, exit code 1, no Alembic output | a required secret is missing/empty | Read the *Preflight — verify secrets* step — it names the missing secret (§4) |
| Actions: `::error::Cannot reach Neon: ...` | bad direct URL, suspended Neon project, or blocked runner IP | Copy the direct URL from Neon again; open the Neon console to confirm the project is awake |
| Actions: `RENDER_DEPLOY_HOOK_URL is not set, so Render was not triggered` | the hook secret was never added — the job now **fails** instead of silently leaving the old API live | Create the hook (§3.3) and store it as a repository secret |
| Deploy succeeded but the UI still gets 404 for a new endpoint | Render never picked up the commit (missing hook, failed build, or the hook belongs to another service) | Open Render → your service → **Events**; use **Manual Deploy → Deploy latest commit**. The Actions job now fails unless `/health` reports the pushed commit |
| `/health` returns no `commit` field | the live service is running code from before the commit-verification change | Redeploy the latest commit; the field is added at boot |
| `relation "users" does not exist` on first login | migrations never ran | Run the Actions workflow (§4) or `alembic upgrade head` locally |
| Login returns 401 right after seeding | seed failed, or different database | Check the Actions log; `alembic current` against the pooled URL |
| 403 `PASSWORD_CHANGE_REQUIRED` | forced first-login rotation | Call `POST /api/v1/auth/change-password` |
| Render says service name unavailable | `onrender.com` names are global | Pick another name and update `VITE_API_BASE_URL` + `CORS_ORIGINS` |

---

## 11. Security checklist for this deployment

- [ ] `APP_ENV=production`, `DEBUG=false`.
- [ ] `JWT_SECRET_KEY` ≥ 32 random chars, stored only in Render + GitHub secrets (never in git).
- [ ] `COOKIE_SECURE=true`; `COOKIE_SAMESITE=none` only because the free hostnames differ.
- [ ] `CORS_ORIGINS` lists exact origins — no `*` (invalid together with credentials).
- [ ] Seeded admin password rotated on first login; no shared admin credentials.
- [ ] Only `VITE_*` values reach Vercel. `DATABASE_URL`, `JWT_SECRET_KEY` and `INITIAL_ADMIN_PASSWORD`
      never belong in the frontend project.
- [ ] `DATABASE_URL_DIRECT` is a GitHub **secret**, not a variable, and Actions logs show no secrets
      (the seed only prints a generated password).
- [ ] Add edge rate limiting on `/api/v1/auth/*` — the app has none built in. Cloudflare's free tier or
      Vercel WAF rules both work.
- [ ] Restrict `/docs` and `/openapi.json` at the edge if the schema should not be public.
- [ ] Neon free has limited backup retention — export a `pg_dump` before risky operations.
- [ ] Treat the free deployment as a demo, not a production banking system (no SLA, single instance,
      sleeping compute, shared-tenancy limits).

---

## 12. When the free tier stops being enough

| Need | Upgrade |
| --- | --- |
| No cold starts | Render paid always-on instance, or a free-alternative VPS (Oracle Cloud Always Free) |
| Safari-safe cookies without a proxy | a ~$10/yr domain → `app.example.com` + `api.example.com`, then `COOKIE_SAMESITE=strict` |
| Real backups / PITR | Neon paid plan |
| Commercial Vercel use | Vercel Pro |
| Multiple API instances | raise Neon connections first, then add instances (`instances × (DB_POOL_SIZE + DB_MAX_OVERFLOW)`) |

---

## Appendix A — Environment reference

**Render (backend)**

```text
PYTHON_VERSION=3.12.8
APP_ENV=production
DEBUG=false
API_V1_PREFIX=/api/v1
DATABASE_URL=postgresql://USER:PASSWORD@ep-xxxx-pooler.REGION.aws.neon.tech/neondb?sslmode=require
DB_POOL_SIZE=5
DB_MAX_OVERFLOW=5
DB_POOL_RECYCLE_SECONDS=300
DB_STATEMENT_CACHE_SIZE=0
JWT_SECRET_KEY=<64 random chars>
JWT_ALGORITHM=HS256
JWT_ISSUER=avarice
JWT_AUDIENCE=avarice-api
ACCESS_TOKEN_EXPIRE_MINUTES=15
REFRESH_TOKEN_EXPIRE_DAYS=7
REFRESH_COOKIE_NAME=avarice_refresh_token
REFRESH_COOKIE_PATH=/api/v1/auth
COOKIE_SECURE=true
COOKIE_SAMESITE=none
CORS_ORIGINS=["https://<project>.vercel.app"]
INITIAL_ADMIN_EMAIL=admin@yourdomain.com
INITIAL_ADMIN_FULL_NAME=System Administrator
```

**Vercel (frontend, build-time)**

```text
VITE_API_BASE_URL=https://<service>.onrender.com
VITE_APP_NAME=Avarice 2.O
```

**GitHub Actions secrets**

```text
DATABASE_URL_DIRECT      # Neon direct endpoint, no -pooler
JWT_SECRET_KEY           # same as Render
RENDER_DEPLOY_HOOK_URL   # https://api.render.com/deploy/srv-...?key=...
INITIAL_ADMIN_EMAIL      # optional, seed step
INITIAL_ADMIN_PASSWORD   # optional, seed step
INITIAL_ADMIN_FULL_NAME  # optional, seed step
```

---

## Appendix B — Deployment files in this repository

```text
render.yaml                              Render Blueprint (free plan, env vars, health check)
.github/workflows/deploy-backend.yml     alembic upgrade head -> optional seed -> Render deploy hook
frontend/vercel.json                     Vite build, SPA rewrite, asset caching, security headers
frontend/package-lock.json               reproducible frontend installs (npm ci)
backend/alembic/                         migrations 0001 -> 0002 -> 0003 (single head)
backend/seed.py                          one-shot ADMIN bootstrap (no public signup)
```

## Appendix C — Container / other hosts

If you outgrow Render, the API also runs from a container. Any host that injects `$PORT` works:

```dockerfile
FROM python:3.12-slim
ENV PYTHONDONTWRITEBYTECODE=1 PYTHONUNBUFFERED=1 PORT=8000
WORKDIR /app
COPY backend/requirements.txt .
RUN pip install --no-cache-dir -r requirements.txt
COPY backend/app ./app
COPY backend/alembic ./alembic
COPY backend/alembic.ini backend/seed.py ./
EXPOSE 8000
CMD ["sh", "-c", "uvicorn app.main:app --host 0.0.0.0 --port ${PORT} --proxy-headers --forwarded-allow-ips=*"]
```

Every host still needs the Appendix A variables and one `alembic upgrade head` against the direct Neon URL.
