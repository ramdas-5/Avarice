# Avarice 2.O — Three Month Project Report

**Project title:** Avarice 2.O — Banking Management System
**Team name:** Rapid Neuron
**Institution:** Brainware University
**Project period:** August 2026 to October 2026
**Report date:** 31 October 2026
**Repository:** https://github.com/ramdas-5/Avarice
**Live application:** https://avarice-six.vercel.app

---

## 1. Team members

| Name | Registration Number (2026–2027) | Roll Number | Difficulty | Main work |
| --- | --- | --- | --- | --- |
| Ramdas Hembram | 26113000446 | 26113070103 | Hard | Team lead, database, ledger, security, loans, deployment |
| Mohammad Minaz | 26113000366 | 26113070053 | Medium | Approvals, requests, cards, bills, deposits |
| Sultan Ahamed | 26113000364 | 26113070048 | Medium | React console, charts, reports, forms |
| Aditto Rudra | 25103003141 | 25103070016 | Easy | Testing, bug reports, documents, Vercel setup |

---

## 2. Abstract

Avarice 2.O is a web based banking management system for a small bank. It has four roles: administrator, manager, staff and consumer. The system covers the daily work of a bank branch: opening accounts, taking deposits, paying out cash, transferring money, verifying identity (KYC), issuing cards, paying bills, opening fixed and recurring deposits, giving loans with an EMI schedule, and reporting to management.

The report explains the problem, the design, the technology, the money rules, the testing and the results. The main design idea is simple: **money entries are never edited or deleted.** A mistake is fixed by writing a new opposite entry that points to the old one. Every important action is also written to an audit trail. This makes the system easy to check and hard to cheat.

The system is live on the internet and runs on free hosting, so any student can open it in a browser and try all four roles.

---

## 3. The problem

A small bank branch does much of its work by hand or in separate spreadsheets. This causes four common problems.

1. **Two records of the same money.** The cash book and the computer do not match.
2. **No clear permission.** Any person with the computer can change any record.
3. **Slow approvals.** A large transfer waits for a phone call, and nobody knows who allowed it.
4. **No history.** When a figure is wrong, nobody can say when it changed or who changed it.

The project solves these four points with one console and one set of rules.

---

## 4. Objectives

| # | Objective | Result |
| --- | --- | --- |
| 1 | One place for all branch work | Done. Web console with role based menus |
| 2 | Every money movement recorded once and only once | Done. Append only ledger with idempotency keys |
| 3 | Correct permissions on the server | Done. Role guards and ownership checks on every endpoint |
| 4 | Approval for large amounts | Done. Configurable threshold, pending queue, decision rights |
| 5 | A full history of important actions | Done. Audit trail with actor, action, time, IP and details |
| 6 | Customer self service | Done. KYC, cards, bills, deposits, loans, statements |
| 7 | No cost to run | Done. Free database, free API host, free web host |
| 8 | Easy to continue by another team | Done. README, architecture document, this report, full guide |

---

## 5. Scope

### 5.1 Inside the scope

- Login, sessions, password rules, role control.
- Users and KYC.
- Accounts and the ledger.
- Approvals, rejections and reversals.
- Cards, bill payments, scheduled transfers.
- Fixed and recurring deposits.
- Loans with EMI schedule and repayment.
- Branches and approval limits.
- Analytics, reports, audit, settings, statements.

### 5.2 Outside the scope

- Real money and any connection to a payment network.
- Cheque clearing, ATM hardware, card network integration.
- Mobile apps.
- SMS and email delivery.
- Tax and regulatory filing.

---

## 6. Users and what they can do

| Capability | ADMIN | MANAGER | STAFF | CONSUMER |
| --- | :-: | :-: | :-: | :-: |
| Sign in and manage own profile | Yes | Yes | Yes | Yes |
| See all users | Yes | Non admin users | Consumers only | Self only |
| Create users | Manager, staff, consumer | Staff, consumer | — | — |
| Change a role | Yes | — | — | — |
| Verify or reject KYC | Yes | Staff and consumer | — | — |
| Open an account | Yes | Yes | For consumers | — |
| Freeze, close, change limit | Yes | Yes | — | — |
| Deposit or withdraw cash | Yes | Yes | Yes | By request only |
| Transfer money | Yes | Yes | Yes | Own accounts |
| Approve large items | Yes | Yes, not own | — | — |
| Reverse a completed entry | Yes | Yes | — | — |
| See global analytics | Yes | Yes | Consumer scope | — |
| Audit log | Yes | — | — | — |
| Bank settings | Yes | — | — | — |

The rule "the server decides" is important. The web app hides a button, but the server also refuses the call. A hidden button is comfort; a server check is security.

---

## 7. System design

### 7.1 Two parts

```text
 Browser (React app)  ---HTTPS/JSON--->  API (FastAPI)  ---SQL--->  PostgreSQL
   Vercel free host                     Render free host            Neon free
```

The browser never talks to the database. It only calls the API. The API checks who is asking, what that role may do, and whether the data belongs to them.

### 7.2 Folder layout

```text
Avarice/
├── backend/
│   ├── app/
│   │   ├── api/v1/     one file per area: auth, users, accounts, transactions,
│   │   │               loans, branches, services, extras, kyc, analytics, audit, settings
│   │   ├── core/       settings, security, errors, middleware
│   │   ├── db/         async engine and session
│   │   ├── models/     database tables as Python classes
│   │   ├── schemas/    what the API accepts and returns
│   │   └── services/   the real logic: ledger, loans, requests, deposits, cards,
│   │                   limits, notifications, statements, reports, analytics, audit
│   ├── alembic/        database version files
│   ├── tests/          schema and rule checks
│   └── seed.py         creates the first admin
└── frontend/
    └── src/
        ├── pages/      24 screens
        ├── components/ shared UI pieces
        ├── lib/        API client, types, helpers
        └── contexts/   auth and toast
```

### 7.3 Database tables (20 model files)

| Group | Tables |
| --- | --- |
| People | `users`, `refresh_tokens` |
| Money | `bank_accounts`, `transactions`, `system_settings` |
| Identity | `kyc_applications`, `kyc_documents` |
| Credit | `loans`, `loan_repayments` |
| Products | `cards`, `term_deposits`, `bill_payments`, `scheduled_transfer` |
| Service | `service_requests`, `notifications`, `beneficiary` |
| Governance | `branches`, `approval_limits`, `audit_logs` |

---

## 8. Money rules (the heart of the project)

These rules are the reason the system can be trusted. Each one is enforced in the code.

1. **Precise money.** Stored as `NUMERIC(18,4)` in the database and `Decimal` in Python. Floats are never used, because a float turns 0.10 into 0.0999999.
2. **Append only ledger.** A transaction row is written once. There is no update and no delete on the money columns.
3. **Reversal, not edit.** A correction is a new row with `reversal_of_id` pointing to the original, and the original is marked REVERSED. The history keeps both.
4. **One request, one entry.** Every money request carries a unique `idempotency_key`. A repeated call returns the first result instead of posting again.
5. **Lock before change.** The account row is locked with `SELECT ... FOR UPDATE` before a balance changes, so two people cannot overwrite each other.
6. **Approval before money.** A pending item never moves money. The money moves, and the status changes, in one database transaction. If the money step fails, the status change is rolled back too.
7. **Decision rights.** ADMIN > MANAGER > STAFF > CONSUMER. Staff decide consumer cash requests; managers decide staff and consumer items; only an admin can approve their own entry.
8. **Daily limits.** Withdrawals and transfers use a rolling 24 hour limit on the source account. Pending items reserve their part.
9. **KYC gate.** A consumer must be VERIFIED before an account is opened or money is sent.
10. **System freeze.** An admin switch blocks new deposits, withdrawals, transfers and loans. Approvals and reversals still work, so the bank can repair data during a freeze.
11. **Branch isolation.** A manager or staff member only sees customers of their own branch.
12. **Audit everything important.** Approvals, rejections, reversals, KYC decisions, credential events and settings changes all write an audit row with actor, time, IP and JSON details.

---

## 9. Technology

| Layer | Tool | Why |
| --- | --- | --- |
| API | FastAPI, Python 3.11 | Fast to build, automatic API docs, good validation |
| Database access | SQLAlchemy 2.0 async, asyncpg | Async queries, row locking, clear models |
| Database | PostgreSQL 15 on Neon | Real decimal type, transactions, row locks |
| Migrations | Alembic (5 versions) | Repeatable database changes |
| Password hashing | Argon2id through `pwdlib` | Strong against brute force |
| Tokens | PyJWT, HS256 | Stateless 15 minute access token |
| Web app | React 19, TypeScript, Vite 6 | Fast build, typed code, easy hosting |
| Styling | Tailwind CSS 3 with tokens | One colour system, no raw hex in components |
| Server state | TanStack Query 5, TanStack Table 8 | Caching, paging, clean loading states |
| Charts | Recharts 3 | Simple analytics charts |
| Forms and checks | React Hook Form, Zod | Validation on the screen |
| Icons | Lucide React | Consistent icon set |

---

## 10. What the system can do (features)

### 10.1 Identity and access
- Accounts are created by officers only. There is no public signup.
- Argon2id password hashes.
- Forced password change at first sign in.
- 15 minute access token in memory; 7 day refresh cookie that rotates.
- Refresh token reuse kills the whole session family.
- `token_version` makes old tokens die at once after a reset, role change, deactivation or forced logout.
- KYC status on the user record: PENDING, VERIFIED, REJECTED.

### 10.2 Accounts
- Savings and checking accounts with numbers starting `AV`.
- Balance, currency, per-account daily transfer limit.
- States: ACTIVE, FROZEN, CLOSED.

### 10.3 Ledger
- Deposit, withdrawal, transfer.
- Reference ID on every entry.
- Insufficient funds and limit checks.
- Statuses: COMPLETED, PENDING, REJECTED, FAILED, REVERSED.

### 10.4 Approvals and reversals
- High value threshold from settings.
- Pending queue with filters.
- Approve, reject with reason, reverse.
- Approval limits per role, request type and branch, with escalation.

### 10.5 Service requests
- Account freeze, unfreeze, close.
- Card issue, block, unblock.
- Bill payment.
- Fixed and recurring deposit.
- General request.
- Each one has a reference, a PENDING state and an append only history.

### 10.6 Products
- Cards: debit and credit, masked number only, block and unblock, card activity.
- Bills: settled only after approval.
- Scheduled transfers: one-off or recurring, executed by an officer run, cancellable.
- Fixed deposits: term based rate premium, maturity projection, officer settlement.
- Recurring deposits: monthly installment through the ledger.
- Loans: apply, two stage approval, disbursement, EMI schedule, repayment, EMI calculator.

### 10.7 Insight and control
- Dashboard: totals, 7/14/30 day trend, product mix, recent activity, pending approvals.
- Reports: summary and branch customer counts, scoped by role and branch.
- Audit: admin only, filters, CSV export.
- Settings: threshold, default limit, annual rate, system freeze.
- Statements: account statement as PDF or CSV for a date range.
- Notifications: in-app inbox with unread count.

---

## 11. Screens (24 pages)

| Area | Screens |
| --- | --- |
| Public | Landing page, login |
| Common | Change password, dashboard, profile, notifications, not found |
| Money | Accounts, account detail, transactions, scheduled transfers, beneficiaries |
| Products | Loans, deposits, cards, KYC, requests |
| Officer | Approvals, users |
| Admin | Reports, branches, approval limits, audit, settings |

### 11.1 Screenshots (ten figures)

Ten figures are enough for this report. Fewer looks thin, more looks like a picture book. Put the image files in a folder named `screenshots/` in the repository root and use the exact names below, so the report and the folder always match.

| Fig. | File name | Screen | Role shown | The reader must see |
| --- | --- | --- | --- | --- |
| 11.1 | `screenshots/01-landing.png` | Landing page | Not signed in | One entry point and no public sign up form. |
| 11.2 | `screenshots/02-login.png` | Sign in | Not signed in | Email and password only, plus the note that accounts are made by officers. |
| 11.3 | `screenshots/03-dashboard-admin.png` | Dashboard | ADMIN | Totals, the 7 day trend and the pending approvals count. |
| 11.4 | `screenshots/04-dashboard-mobile.png` | Dashboard on a phone | CONSUMER | The same screen at 390 px wide: no sideways scroll, the menu in a drawer. |
| 11.5 | `screenshots/05-accounts.png` | Accounts | CONSUMER | Only the customer's own accounts; the balance and the daily limit. |
| 11.6 | `screenshots/06-transactions.png` | Transactions | STAFF | The ledger with filters, reference IDs and statuses. |
| 11.7 | `screenshots/07-approvals.png` | Approvals | MANAGER | A pending item and the Approve and Reject buttons. |
| 11.8 | `screenshots/08-kyc.png` | KYC | CONSUMER | The three required documents and the two step review. |
| 11.9 | `screenshots/09-loans.png` | Loans | CONSUMER | One application, its stage, and the EMI schedule. |
| 11.10 | `screenshots/10-audit.png` | Audit log | ADMIN | Who, what, time, IP and the CSV export button. |

Rules for the ten figures:

1. Use the live site and the test accounts only. Never show a real customer name or a real account number.
2. Crop to the window. Do not paste a whole desktop with other windows in it.
3. Take the desktop figures at about 1440 x 900 and the phone figure at about 390 x 844.
4. Print one figure for each area: public, dashboard, money, approvals, identity, credit, control. Do not add a picture of every one of the 24 screens.
5. Give every figure a caption under the image, for example: *Figure 11.7 — Approvals queue as MANAGER. The item is PENDING, so no money has moved yet.*

If one image is missing on the day you print, keep the row and add the file later. Do not remove the row, because the text refers to it.

---

## 12. How the three months were spent

| Month | Theme | Result |
| --- | --- | --- |
| August 2026 | Foundation | Schema, login, tokens, role guards, users API, React shell |
| September 2026 | Core banking | Accounts, ledger, approvals, reversals, KYC, requests, notifications |
| October 2026 | Products and release | Cards, bills, deposits, loans, governance, analytics, audit, deployment, documents |

Details are in the three monthly reports (`02_`, `03_`, `04_` files). The plan is in `01_Roadmap_Aug_Oct_2026.md`.

Total effort: about **674 hours** across four members.

---

## 13. Testing

### 13.1 Money tests
- Deposit increases the balance by the exact amount, including paise.
- Withdrawal over the balance is refused and writes nothing.
- Withdrawal over the daily limit is refused.
- A duplicated request with one key produces one transaction.
- A failed transfer leaves both balances unchanged.
- A large staff transfer stays PENDING until approval.
- An already approved item cannot be approved again.
- A reversed entry restores the balance and keeps both rows.

### 13.2 Access tests
- A consumer calling an admin endpoint gets 403 from the server.
- A manager cannot approve their own entry.
- A manager cannot change a role.
- Staff cannot see another branch's customer.
- An admin cannot approve a loan.
- A loan cannot skip the staff stage.

### 13.3 Product tests
- Card number stays masked after issue and after block.
- A bill moves money only at approval.
- A cancelled scheduled transfer never runs.
- Fixed deposit is funded only at approval and credited at settlement.
- EMI repayment reduces outstanding principal by the principal part only.
- KYC cannot be submitted without the three required documents.
- KYC becomes VERIFIED only after the manager step.

### 13.4 Screen tests
- Every route opens at 360, 768, 1024 and 1440 px wide with no sideways page scroll.
- The mobile menu opens, closes with Escape, and closes after a tap on a link.
- A long table scrolls inside its own box, not the whole page.
- A dialog fits on a phone and its buttons stack full width.

### 13.5 System tests
- `ruff` style check passes.
- `pytest` schema checks pass.
- `alembic check` shows the models and migrations agree.
- `npm run typecheck` passes.
- `npm run build` passes.
- Full walk through on the live site with all four roles.
- The ten figures in section 11.1 match the screens in the live site.
- A width sweep at 360, 768 and 1024 px: no page scrolls sideways, and the menu works at 360 px.

---

## 14. Security summary

| Topic | What the system does |
| --- | --- |
| Passwords | Argon2id, temporary password generated with `secrets`, forced rotation |
| Access token | JWT HS256, 15 minutes, memory only |
| Refresh token | HttpOnly, SameSite cookie, path limited, rotated, hashed in the database |
| Reuse | Detected, whole session family revoked, error `TOKEN_REUSE_DETECTED` |
| Revocation | `users.token_version` |
| Permissions | Server side dependency guards plus ownership checks |
| CORS | Only the listed frontend origins, credentials on |
| Errors | One envelope, no internal details leaked |
| Production cookies | `COOKIE_SECURE=true`, `COOKIE_SAMESITE=none` for the free cross-site hostnames |
| Secrets | Only in environment variables, never in the repository |

---

## 15. Deployment

| Layer | Service | Notes |
| --- | --- | --- |
| Database | Neon free PostgreSQL | Pooled URL for the app, direct URL for migrations |
| API | Render free web service | Health check `/health`, one sleeping instance |
| Web app | Vercel Hobby | Root `frontend`, SPA rewrite, security headers, pinned lock file |
| Migrations and seed | GitHub Actions | The free API host has no shell |

### Test accounts (live site)

| Role | Email | Password |
| --- | --- | --- |
| Admin | admin@avarice.com | Avarice@12345 |
| Manager | paban@avarice.com | Avarice@12345 |
| Staff | minaz@avaricec.com | Avarice@12345 |
| Consumer | sultan@avarice.com | Avarice@12345 |

> The staff email is copied exactly as provided. Check the spelling at the login screen if sign in fails.

---

## 16. Results

| Objective | Measure | Result |
| --- | --- | --- |
| One console for all branch work | 24 screens, 4 roles | Met |
| Money correct | Every money test passes, balance matches the ledger | Met |
| No double posting | Idempotency key on every money request | Met |
| Clear permissions | Server guards on every protected route | Met |
| Large amounts need approval | Threshold, queue, decision rights, escalation | Met |
| Full history | Audit trail with CSV export | Met |
| Customer self service | KYC, cards, bills, deposits, loans, statements | Met |
| No running cost | All three hosts on free tiers | Met |
| Live demo | Public URL for all four roles | Met |

---

## 17. Problems faced and lessons

| Problem | Lesson |
| --- | --- |
| Session lost on reload | Keep the access token short and put the long token in a secure cookie. |
| Double posting from a slow click | A client cannot be trusted for this. The database needs a unique key. |
| Balance mismatch after a partial failure | Two money steps must be in one transaction. |
| Two officers at once | Lock the row before you read the balance to change it. |
| Free host cookie refused | Cross-site cookies need `SameSite=none` and HTTPS. |
| Free host has no shell | Use a CI workflow for migrations. |
| Big feature list | Freeze the list early, then only fix bugs. |
| Wrong branch data in a report | Put the scope in one helper and use it everywhere. |

---

## 18. Future work

1. Email or SMS for temporary passwords and approval notices.
2. Scheduled interest accrual on savings using the stored annual rate.
3. Automated browser tests in the pipeline.
4. A background worker for scheduled transfers, so no officer click is needed.
5. Two factor sign in for officers.
6. Full audit retention and export policy.

---

## 19. Conclusion

Avarice 2.O is a complete banking console for a small branch. It covers identity, accounts, money movement, approvals, products, governance and reporting. Its strength is not the number of screens; it is that the money rules are written in the code. Entries cannot be edited, duplicates cannot post, balances cannot be overwritten, and every important action leaves a record.

The team Rapid Neuron finished the three month plan on schedule, with a Hard, two Medium and one Easy work package, a live site, and full documentation. A new team can continue the work from the repository and the guide file `06_Full_Project_Guide.md`.

---


