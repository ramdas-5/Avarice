# Avarice 2.O — Full Project Guide (from zero to end)

**For:** Ramdas Hembram and team Rapid Neuron, Brainware University
**Purpose:** This file explains the whole project in easy words. It tells you how the system works, what you must do to run it, how to demo it, and what to say when a teacher asks a question.
**Repository:** https://github.com/ramdas-5/Avarice
**Live site:** https://avarice-six.vercel.app
**Password for all test accounts:** `Avarice@12345`

---

## Part 0 — First, the 20 second answer

If someone asks **"What is your project?"**, say this:

> "Avarice 2.O is a banking website. A bank has four kinds of people: admin, manager, staff and customer. Each one gets a different menu. A customer can do KYC, open accounts, ask for money movements, get a card, pay bills, open a deposit and take a loan. Every money entry is written once and never edited. A mistake is fixed by a new opposite entry called a reversal. Every big action needs approval, and every important action is saved in an audit log. It is live on the internet at avarice-six.vercel.app."

That is the whole project in one breath. The rest of this file explains each part.

---

## Part 1 — What problem does it solve?

A small bank branch uses registers, Excel sheets and different software. This creates four problems:

1. **Two numbers for the same money.** The book says one thing, the computer says another.
2. **No permission control.** Anyone at the computer can change anything.
3. **Slow approvals.** A big transfer waits for a phone call, and nobody knows who allowed it.
4. **No history.** When a number is wrong, no one can say when it changed or who changed it.

Avarice 2.O puts everything in one place and adds rules:
- one record of every rupee;
- one menu per role;
- a waiting list for big amounts;
- a permanent history.

---

## Part 2 — The four users

| Role | Think of them as | What they do |
| --- | --- | --- |
| **ADMIN** | The owner of the system | Everything. Sets the rules, the limits, the branches. Reads the audit log. |
| **MANAGER** | The branch manager | Approves big items, final KYC approval, sees reports for the branch. |
| **STAFF** | The counter person | Opens accounts, takes cash, serves customers, first KYC check. |
| **CONSUMER** | The customer | Own accounts only. Requests money movements. Uses KYC, cards, bills, deposits, loans. |

**Important:** a role is not a menu hidden in the browser. The server checks the role on every call. If a customer calls an admin endpoint directly, the server answers 403 "not allowed". This is a favourite exam question — see Part 14.

---

## Part 3 — How the system is built (picture)

```text
  You (browser)
      |
      |  HTTPS, JSON
      v
  React web app  ---- runs on Vercel (free)
      |
      |  HTTPS, JSON, with a login cookie
      v
  FastAPI backend ---- runs on Render (free)
      |
      |  SQL over TLS
      v
  PostgreSQL database ---- runs on Neon (free)
```

Three simple rules of this picture:

1. The browser **never** touches the database. It only asks the API.
2. The API checks **who** is asking, **what** their role may do, and **whether the data is theirs**.
3. The database holds the money and the history.

### The two folders

```text
Avarice/
├── backend/     Python. The brain. All rules live here.
└── frontend/    React. The face. All screens live here.
```

Inside `backend/app/`:

| Folder | What is inside |
| --- | --- |
| `api/v1/` | One file for each area: `auth.py`, `users.py`, `accounts.py`, `transactions.py`, `loans.py`, `kyc.py`, `services.py`, `extras.py`, `analytics.py`, `audit.py`, `settings.py`, `branches.py` |
| `models/` | The database tables as Python classes (about 20 files) |
| `schemas/` | What the API accepts and what it returns |
| `services/` | The real logic: ledger, loans, requests, deposits, cards, limits, statements, reports |
| `core/` | Settings, password and token code, error format |
| `db/` | Database connection |

Inside `frontend/src/pages/` there are 24 screens. Each screen is one page in the browser.

---

## Part 4 — The money rules (learn these nine)

These nine rules are the reason the project is worth marks. Learn one line for each.

1. **Money is not a float.**
   It is stored as `NUMERIC(18,4)` in the database and `Decimal` in Python.
   *Why:* 0.10 + 0.20 in a float gives 0.30000000000004. In a bank that is a bug.

2. **The ledger is append only.**
   A transaction row is never edited or deleted.
   *Why:* history must not change.

3. **A mistake is fixed by a reversal, not an edit.**
   A new row points to the old one with `reversal_of_id`. The old row becomes `REVERSED`.
   *Why:* both the mistake and the fix stay visible. An auditor can see what happened.

4. **One request makes one entry.**
   Every money request has a unique `idempotency_key`. If the same key arrives again, the API returns the first result.
   *Why:* stops double posting from a double click or a network retry.

5. **Lock the row before you change the balance.**
   The account row is locked with `SELECT ... FOR UPDATE`.
   *Why:* if two officers work at the same moment, they wait in a queue instead of overwriting each other.

6. **Pending never moves money.**
   A pending item moves money only when an officer approves it. The money step and the status change happen in one database transaction.
   *Why:* no half-finished state.

7. **Decision rights go down the line.**
   ADMIN > MANAGER > STAFF > CONSUMER.
   Staff decide customer cash requests. Managers decide staff and customer items. Only an admin can approve their own entry.

8. **Daily limits.**
   Withdrawals and transfers count against a rolling 24 hour limit. A pending item already reserves its part.
   *Why:* a customer cannot queue five transfers that each pass the check.

9. **Everything important is audited.**
   Approvals, rejections, reversals, KYC decisions, password events and settings changes write an audit row: who, what, when, from which IP, and extra details.

Two more rules that are easy to forget:

- **KYC gate:** a customer must be VERIFIED before an account is opened or money is sent.
- **System freeze:** an admin switch stops new money movements. Approvals and reversals still work, so the bank can repair data during a freeze.

---

## Part 5 — Login and session, step by step

This is the part teachers like to ask about, so read it twice.

1. **You type email and password.** The browser sends them to `POST /api/v1/auth/login`.
2. **The server looks up the user** and checks the password against the stored **Argon2id hash**. The real password is never stored.
3. **Wrong password?** The server says "invalid credentials" and does not say which field was wrong.
4. **Right password?** The server sends back two things:
   - an **access token** (JWT, valid 15 minutes) — the browser keeps it **in memory only**;
   - a **refresh token** in an **HttpOnly cookie** (valid 7 days). The browser sends it automatically, but JavaScript cannot read it.
5. **Every API call** carries the access token. The server checks the signature, the expiry and `token_version`.
6. **After 15 minutes** the token dies. The browser calls `POST /auth/refresh`. The cookie proves the session. The server sends a **new** access token and a **new** refresh token, and the old refresh token is destroyed. This is called **rotation**.
7. **If an old refresh token comes back,** the server thinks someone stole it. It kills the whole session family and raises `TOKEN_REUSE_DETECTED`.
8. **First login of a new user** is forced to `/change-password`. Nothing else opens until the password is changed.
9. **Reset, role change, deactivation or "sign out all"** increases `users.token_version`. Every old token stops working at once.

**One-line answer for the teacher:** *"Short lived access token in memory, long lived refresh token in a cookie that rotates, and a version number in the user row to kill every old token at once."*

---

## Part 6 — Follow one deposit through the whole system

This is the best way to understand the project. Follow the money.

### Case A: staff takes cash from a customer

1. Staff opens **Transactions**, chooses **Deposit**, enters the account and the amount, and clicks once.
2. The browser sends `POST /api/v1/transactions/deposit` with a new `idempotency_key`.
3. The server checks the login, the role (staff may deposit) and the account status (ACTIVE, not FROZEN).
4. The server checks the key. Already used? Then it returns the first transaction and stops. This kills double posting.
5. The server locks the account row with `SELECT ... FOR UPDATE`.
6. The server adds the amount to the balance using `Decimal`.
7. The server writes one transaction row: reference ID, type DEPOSIT, amount, status COMPLETED, actor, time.
8. The server writes an audit row.
9. Both are saved in one database transaction. If anything fails, nothing is saved.
10. The screen shows the new balance and the new row in the ledger.

### Case B: a customer asks for a withdrawal

1. The customer clicks **Requests** and asks for the cash.
2. A `service_request` or a transaction row is created with status **PENDING**. No money moves.
3. Staff sees it on the **Approvals** page.
4. Staff clicks **Approve** and gives a reason if needed.
5. The server locks the account, checks the balance and the daily limit, writes the ledger row, and sets the request to APPROVED — all in one transaction.
6. The customer gets a notification.

### Case C: a big transfer by staff

1. The amount is above the **high value threshold** from Settings.
2. The transaction is created as **PENDING**. Money does not move.
3. Only a **manager or admin** can decide it.
4. On approval, money moves once, the status becomes COMPLETED, and an audit row is written.

### Case D: someone makes a mistake

1. A completed transfer was wrong.
2. A manager opens the transaction and clicks **Reverse** and writes the reason.
3. The server locks the account, writes a **new** transaction with the opposite direction and `reversal_of_id`, and marks the original `REVERSED`.
4. Both rows stay in the history forever. The audit log holds the reversal too.

**One-line answer:** *"Pending never moves money. Money moves once, under a lock, with a key that blocks duplicates. A mistake is fixed by a reversal entry that points to the original."*

---

## Part 7 — The other products, in one line each

| Product | How it works |
| --- | --- |
| **KYC** | Customer fills details, uploads Aadhaar + PAN + residential certificate, accepts the agreement and signs with a name. Staff checks it, manager gives the final approval. Only then is the customer VERIFIED. |
| **Cards** | A card is issued against an account. Only a masked number is stored and shown (`**** **** **** 4821`). Block and unblock are requests that need approval. |
| **Bill payment** | A bill is a request. It is paid only when an officer approves it. |
| **Scheduled transfer** | One-off future date, or recurring daily / weekly / monthly. An officer run executes the due ones. Any item can be cancelled before it runs. |
| **Fixed deposit** | Money is taken only at approval. The rate is higher for a longer term. The maturity amount is projected at the start and credited back by an officer-run settlement. |
| **Recurring deposit** | A fixed installment each month. Each installment is a ledger withdrawal plus an installment row. |
| **Loan** | Customer applies. Staff approves the request, then the manager's final approval **disburses** the money through the ledger. The EMI schedule is created at that moment. Each repayment is a ledger withdrawal plus a repayment row. An admin can see and decline, but **cannot approve**. |
| **Statements** | A date range statement as PDF or CSV, with the closing balance and every entry. |
| **Analytics** | Totals, a 7/14/30 day trend, product mix, recent activity and pending approvals. |
| **Audit** | Admin only. Filter by person, action and date. Export CSV. |
| **Settings** | High value threshold, default daily limit, annual interest rate, system freeze. |
| **Branches and limits** | Each branch has a code and a city. Staff and managers see only their branch. An admin sets an approval ceiling per role, request type and branch. Anything above the ceiling goes up a level. |

---

## Part 8 — What you (Ramdas) actually did

Use this in your own file and your viva. Say it in the first person.

### As team lead
- Broke the work into three months and wrote the roadmap.
- Set the money rules **before** any code was written.
- Reviewed the other members' code and ran the final integration.
- Ran the end to end test on every release.

### As the Hard level member, the backend and the database
1. **Database design.** About 20 tables: users, refresh tokens, accounts, transactions, KYC applications and documents, loans, repayments, cards, term deposits, bills, scheduled transfers, requests, notifications, beneficiaries, branches, approval limits, audit logs, settings.
2. **Migrations with Alembic.** Five versions, so the database is always in step with the code.
3. **Security.** Argon2id hashing, JWT access token, rotating refresh cookie, reuse detection, `token_version` revocation.
4. **The ledger service.** This was the hardest part. Deposit, withdrawal and transfer, with row locking, idempotency keys, reference IDs and limit checks. Both legs of a transfer in one transaction.
5. **Approvals and reversals.** The pending queue, the decision rights order, reject with a reason, and the reversal that links to the original.
6. **Loans.** Application, two stage approval, disbursement, EMI schedule, repayment, outstanding principal, EMI calculator.
7. **Deposits.** Fixed and recurring, term rate premium, maturity projection and settlement.
8. **Governance.** Branches, branch isolation, approval limits with lookup order and escalation, role scoped reports.
9. **Deployment.** Neon database, Render API, Vercel web app, GitHub Actions for migrations and the admin seed, cookie and CORS settings for the free cross-site hostnames.
10. **Documentation.** This file and the five report files.

### What the other three did (say this too, it shows teamwork)
- **Minaz (Medium):** approvals, service requests, cards, bills, scheduled transfers, deposit settlement. Also made the test data.
- **Sultan (Medium):** the React console: accounts, transactions, approvals, KYC, deposits, loans, cards, reports screens, and the dashboard charts.
- **Aditto (Easy):** testing checklists, bug reports, the README, Vercel setup, screenshots and the demo script.

### The one sentence that shows you did the hard part
> "The hard part was not the screens. It was making the money correct: a lock before every balance change, a unique key to stop double posting, one transaction for both legs of a transfer, and a reversal instead of an edit."

---

## Part 9 — Run the project on your own laptop

You need: Python 3.11 or newer, Node.js 18 or newer, and a PostgreSQL database (a free Neon database is fine).

### Step 1 — Get the code
```bash
git clone https://github.com/ramdas-5/Avarice
cd Avarice
```

### Step 2 — Backend
```bash
cd backend
python -m venv .venv
```

Windows:
```bash
.venv\Scripts\activate
```
macOS or Linux:
```bash
source .venv/bin/activate
```

```bash
pip install -r requirements.txt
cp .env.example .env
```

Open `.env` and fill these:
```text
DATABASE_URL=postgresql+asyncpg://user:pass@host/dbname
JWT_SECRET_KEY=<run the command below>
APP_ENV=development
COOKIE_SECURE=false
CORS_ORIGINS=http://localhost:5173
```

Make a secret key:
```bash
python -c "import secrets; print(secrets.token_urlsafe(64))"
```

Create the tables and the first admin:
```bash
alembic upgrade head
python seed.py --email admin@yourbank.com --full-name "System Administrator" --password "a-strong-password"
```

Start the API:
```bash
uvicorn app.main:app --reload
```

Check it:
- `http://localhost:8000/health` → the app is alive
- `http://localhost:8000/health/db` → the database is reachable
- `http://localhost:8000/docs` → the full API list you can click

### Step 3 — Frontend
Open a **second** terminal:
```bash
cd frontend
npm install
cp .env.example .env.local
npm run dev
```

Open `http://localhost:5173` and sign in.

### Step 4 — Useful commands while you work
```bash
# backend checks
cd backend
ruff check app tests seed.py
pytest -q
alembic check

# frontend checks
cd frontend
npm run typecheck
npm run build
```

If both pass, your change is safe to push.

---

## Part 10 — Use the live site (demo time)

Open https://avarice-six.vercel.app

| Role | Email | Password |
| --- | --- | --- |
| Admin | admin@avarice.com | Avarice@12345 |
| Manager | paban@avarice.com | Avarice@12345 |
| Staff | minaz@avaricec.com | Avarice@12345 |
| Consumer | sultan@avarice.com | Avarice@12345 |

> The staff email is copied exactly as provided. If sign in fails, check the spelling first.

**First load may be slow.** The free API host sleeps when nobody uses it. Wait about 30 seconds and retry. Say this to the teacher before you start, so it is not a surprise.

### The 8 minute demo script

1. **Landing page** (10 s). Show the public page. "There is no sign up. Accounts are created by bank officers only."
2. **Admin sign in** (40 s). Show the admin menu. Open **Settings** and show the high value threshold and the system freeze. Do not change anything.
3. **Audit page** (40 s). Show a few rows. "Every approval, rejection and setting change is here, with the person, the time and the IP."
4. **Consumer sign in** (60 s). Show that the admin menu is gone. Open **Accounts**. "This customer sees only their own money."
5. **Deposit** (60 s). As staff, deposit a small amount. Show the balance change and the new ledger row.
6. **Double click test** (40 s). Explain the idempotency key. "The same request twice makes one entry."
7. **Approval** (90 s). As consumer, request a withdrawal. As staff, open **Approvals** and approve it. Show the customer notification.
8. **Reversal** (60 s). As manager, reverse a completed entry and write a reason. Show that the original is now REVERSED and a new linked row exists.
9. **KYC** (60 s). Show the three step form and the two step review.
10. **Loan** (60 s). Show an application, the stage, the EMI schedule.
11. **Close** (20 s). "Every rupee entry is written once and never edited. A mistake is a reversal. Big amounts need approval. Everything is in the audit log."

Practice this twice. Do not type long values on stage.

---

## Part 11 — How to keep the project healthy

| Habit | Why |
| --- | --- |
| Run `ruff`, `pytest`, `typecheck` and `build` before every push | A broken build on the live site is worse than a late feature. |
| Never run migrations on app start | The free host has one sleeping instance; two starts would race. |
| Keep secrets in environment variables | A secret in the repository is a leaked secret. |
| Change the password on any shared test account | Test accounts are public in this document. |
| Take a database backup before a demo | The demo must not fail because of a data problem. |

---

## Part 12 — Troubleshooting

| What you see | Cause | Fix |
| --- | --- | --- |
| First page is slow, then fine | Free API host sleeping | Wait 30 seconds, or open `/health` first |
| Sign in works but the session disappears on reload | Cookie blocked | Check `COOKIE_SECURE=true` and `COOKIE_SAMESITE=none` in the API environment |
| 403 on a page you should see | Wrong role for that route | Sign in with the right role |
| 401 after a while | 15 minute access token expired | The app refreshes itself; a hard reload fixes a stuck state |
| "Insufficient funds" on a correct amount | The daily limit is used up, or a pending item reserved it | Check the account limit and the pending list |
| Transfer stays PENDING | The amount is at or above the high value threshold | Approve it as a manager or admin |
| Migration error after a pull | Local database is behind | Run `alembic upgrade head` |
| Typecheck fails after a pull | Types changed | Run `npm install` then `npm run typecheck` |
| KYC cannot be submitted | A required document is missing | Upload Aadhaar, PAN and residential certificate |
| Loan approval refused | Stage order, or wrong role | Staff approves first, then the manager. Admin can only decline. |

---

## Part 13 — Files in this folder

| File | What it is |
| --- | --- |
| `01_Roadmap_Aug_Oct_2026.md` | The three month plan, week by week |
| `02_Progress_Report_August_2026.md` | First month report |
| `03_Progress_Report_September_2026.md` | Second month report |
| `04_Progress_Report_October_2026.md` | Third month report |
| `05_Three_Month_Project_Report.md` | Full project report, easy language |
| `06_Full_Project_Guide.md` | This file: everything from zero to end |
| `README.md` | Technical description of the project |
| `DEPLOYMENT.md` | Step by step hosting guide |

---

## Part 14 — Viva questions and short answers

**Q: What is your project?**
A: A banking management website with four roles, a safe ledger, approvals and an audit log. It is live on the internet.

**Q: Why four roles?**
A: A bank does not give one person all powers. The admin sets rules, the manager approves, the staff serves, the customer uses their own money.

**Q: Where is the permission check?**
A: On the server, on every protected route. Hiding a button in the browser is not security.

**Q: How do you stop double payment?**
A: A unique idempotency key on every money request. A repeat returns the first result.

**Q: Two officers act at the same time. What happens?**
A: The account row is locked with `SELECT ... FOR UPDATE`, so the second one waits and then sees the new balance.

**Q: Can you edit a wrong entry?**
A: No. The ledger is append only. We write a reversal that points to the original, and the original becomes REVERSED.

**Q: Why not a float for money?**
A: Floats lose precision. We use `NUMERIC(18,4)` and `Decimal`.

**Q: How is the session secure?**
A: A 15 minute access token in memory, a 7 day refresh token in an HttpOnly cookie that rotates, reuse detection, and a `token_version` to kill all old tokens.

**Q: How does a loan work?**
A: Customer applies. Staff approves the request. The manager's final approval disburses through the ledger. The EMI schedule is created at disbursement. Each repayment is a ledger withdrawal.

**Q: Why can the admin not approve a loan?**
A: Separation of duties. The admin sets policy and may decline, but one person must not both set policy and grant credit.

**Q: What if a pending approval fails?**
A: The money step and the status change are in one transaction. On failure the status becomes FAILED with the reason, and no money moved.

**Q: What is the system freeze for?**
A: To stop new money movements while the bank repairs data. Approvals and reversals still work.

**Q: How is the audit log protected?**
A: It is append only, admin only, and written by the server, not by the browser.

**Q: What did you do in the project?**
A: Answer from Part 8, in the first person, and finish with the hard part: the ledger.

**Q: What would you add next?**
A: Email and SMS notices, scheduled interest accrual, automated browser tests, and a background worker for scheduled transfers.

---

## Part 15 — Final checklist before you submit

- [ ] All six markdown files are in the root folder.
- [ ] Team names, registration numbers and roll numbers are correct on every file.
- [ ] The live link opens.
- [ ] All four test accounts sign in.
- [ ] The demo script was practised twice.
- [ ] You can explain three money rules without reading.
- [ ] You can explain the login and the reversal flows on a whiteboard.
- [ ] The GitHub repository is public and the README is up to date.
- [ ] You know which part each team member did.
- [ ] You have a screenshot of the dashboard and the audit page.

---

**Prepared by:** Ramdas Hembram (Team Lead), Rapid Neuron
**Institution:** Brainware University
**Date:** 31 October 2026
