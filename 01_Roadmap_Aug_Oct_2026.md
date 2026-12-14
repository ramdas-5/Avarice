# Avarice 2.O — Three Month Roadmap (August 2026 – October 2026)

**Project:** Avarice 2.O — Banking Management System
**Team:** Rapid Neuron
**University:** Brainware University
**Period:** 1 August 2026 to 31 October 2026 (three months)
**Repository:** https://github.com/ramdas-5/Avarice
**Live application:** https://avarice-six.vercel.app

---

## 1. Team details

| Name | Role in the team | Difficulty level assigned | Registration Number (2026–2027) | Roll Number |
| --- | --- | --- | --- | --- |
| Ramdas Hembram | Team lead, backend and database | Hard | 26113000446 | 26113070103 |
| Mohammad Minaz | Backend services and approvals | Medium | 26113000366 | 26113070053 |
| Sultan Ahamed | Frontend console and analytics | Medium | 26113000364 | 26113070048 |
| Aditto Rudra | Documentation, testing and deployment | Easy | 25103003141 | 25103070016 |

**Team size:** 4 members.
**Difficulty split:** 1 Hard, 2 Medium, 1 Easy.

---

## 2. Project in one page

Avarice 2.O is a web based banking console. It has two parts:

1. **A backend API** built with Python, FastAPI and PostgreSQL. It holds the data: users, accounts, money movements, loans, cards, deposits, audit records.
2. **A frontend web app** built with React and TypeScript. It is the screen that people use in a browser.

The system has four kinds of users:

- **ADMIN** — full control. Manages settings, branches, approval limits, audit log.
- **MANAGER** — approves high value items, verifies KYC, sees branch data.
- **STAFF** — serves customers: opens accounts, takes deposits, handles requests.
- **CONSUMER** — the bank customer. Sees own accounts, asks for money movements, pays bills, applies for loans.

The main idea of the project is **safe money**. Every rupee movement is written in a ledger that can never be edited. A wrong entry is corrected by a new opposite entry, called a reversal. Every approval is recorded. Every important action goes into an audit trail.

---

## 3. Goal of the three months

By 31 October 2026 the team must have:

| # | Goal | How we measure it |
| --- | --- | --- |
| 1 | Working login and role control | Four roles sign in and see only their own screens |
| 2 | Safe money movement | Deposit, withdraw, transfer work with correct balance |
| 3 | Approval flow | High value items stay PENDING until an officer approves |
| 4 | No double posting | The same request sent twice makes only one entry |
| 5 | Full audit trail | Every approval, rejection and setting change has a record |
| 6 | Customer self service | KYC, cards, bills, deposits, loans, statements work from the browser |
| 7 | Live deployment | The app runs on the internet at no cost |
| 8 | Documents | Roadmap, three monthly reports and the final report are ready |

---

## 4. Month 1 — August 2026: Foundation

**Theme:** Build the base. Nothing works without it.
**Main owner:** Ramdas Hembram (Hard), with support from all members.

### 4.1 Work planned

| Week | Dates | Work |
| --- | --- | --- |
| 1 | 1–7 Aug | Requirement study, role matrix, database design, repository setup, tool choice |
| 2 | 8–14 Aug | Backend project skeleton, settings, database connection, first tables |
| 3 | 15–21 Aug | Login system (JWT access token, refresh cookie), password hashing, RBAC guards |
| 4 | 22–31 Aug | User management API, frontend shell, login screen, protected routes |

### 4.2 Deliverables

- Repository with `backend/` and `frontend/` folders and one README.
- Database schema for users, refresh tokens, accounts, transactions.
- Working login, logout, refresh, forced first login password change.
- React app with routing, login page and an empty dashboard.
- Role matrix document.

### 4.3 Exit test for August

A seeded ADMIN can sign in at `/login`, is forced to change the password, and reaches an empty dashboard. A wrong password is rejected. A consumer cannot open `/users`.

---

## 5. Month 2 — September 2026: Core banking

**Theme:** Money must move, and it must move safely.
**Main owners:** Ramdas (ledger), Minaz (approvals and requests), Sultan (screens).

### 5.1 Work planned

| Week | Dates | Work |
| --- | --- | --- |
| 5 | 1–7 Sep | Account lifecycle: open, freeze, close, generated account numbers, daily limits |
| 6 | 8–14 Sep | Ledger service: deposit, withdraw, transfer, row locking, idempotency, reference IDs |
| 7 | 15–21 Sep | Approval engine, reject, reversal, high value threshold from settings |
| 8 | 22–30 Sep | Consumer self service requests, KYC documents with two step review, notifications |

### 5.2 Deliverables

- Accounts API and screens with balances and status.
- Transaction ledger that is append only.
- Deposit, withdrawal and transfer with limit checks and lock protection.
- Pending approvals queue for STAFF, MANAGER and ADMIN.
- Reversal flow that links the new entry to the old one.
- KYC submission, document upload, staff check and manager final approval.
- Notification inbox.

### 5.3 Exit test for September

Run this sequence on the live app: open an account, deposit cash, withdraw cash, transfer to a second account, push a large transfer into PENDING, approve it as a manager, reverse a completed entry, and confirm the audit trail holds all of it.

---

## 6. Month 3 — October 2026: Extended services, hardening, release

**Theme:** Finish the product, make it fast and safe, then publish it.
**Main owners:** Minaz (deposits, loans), Sultan (analytics, reports), Aditto (testing, deployment, documents).

### 6.1 Work planned

| Week | Dates | Work |
| --- | --- | --- |
| 9 | 1–7 Oct | Cards, bill payments, scheduled and recurring transfers |
| 10 | 8–14 Oct | Fixed and recurring deposits, maturity settlement, loan EMI schedule and repayment |
| 11 | 15–21 Oct | Branches, approval limits per role, role scoped reports, analytics charts, audit CSV export |
| 12 | 22–31 Oct | Security hardening, bug fixing, deployment to Neon + Render + Vercel, final documents |

### 6.2 Deliverables

- Card issuance with masked numbers, block and unblock requests.
- Bill payment requests settled only after approval.
- Scheduled one-off and recurring transfers with an officer run.
- Fixed and recurring deposits with interest projection and maturity credit.
- Loan application, two stage approval, disbursement, EMI schedule, repayment.
- Branch isolation and configurable approval ceilings.
- Dashboard charts, financial reports, audit CSV export.
- Live URLs, seed data, and all project documents.

### 6.3 Exit test for October

All four roles log in on the live site with the shared password `Avarice@12345`, each role sees only its own menu, and a full customer journey from KYC to loan repayment completes with the balance correct at each step.

---

## 7. Test accounts (live site)

| Role | Email | Password |
| --- | --- | --- |
| Admin | admin@avarice.com | Avarice@12345 |
| Manager | paban@avarice.com | Avarice@12345 |
| Staff | minaz@avaricec.com | Avarice@12345 |
| Consumer | sultan@avarice.com | Avarice@12345 |

> Note: check the spelling of the staff email at the login screen. The list above is copied exactly as provided.

---

## 8. Technology chosen and why

| Layer | Tool | Reason |
| --- | --- | --- |
| API | FastAPI (Python 3.11) | Fast to write, gives free API docs at `/docs`, strong typing |
| ORM | SQLAlchemy 2.0 async | Async database calls, row locking support, clear models |
| Database | PostgreSQL 15 (Neon free) | Real money type `NUMERIC(18,4)`, transactions, row locks |
| Migrations | Alembic | Changes the database with version files, no manual edits |
| Passwords | Argon2id (`pwdlib`) | Strong hashing, resists brute force |
| Tokens | JWT HS256 + HttpOnly refresh cookie | Short access token in memory, refresh token not readable by scripts |
| Frontend | React 19 + TypeScript + Vite | Fast build, typed code, easy deploy to Vercel |
| Styling | Tailwind CSS with design tokens | One colour system, no raw hex in components |
| Data fetching | TanStack Query | Caching, retries, clean loading and error states |
| Tables, charts | TanStack Table, Recharts | Sorting, paging, readable analytics charts |
| Hosting | Render (API), Vercel (web), GitHub Actions | Free tier for a student project |

---

## 9. Work split by difficulty

| Member | Level | Main area | Extra duty |
| --- | --- | --- | --- |
| Ramdas Hembram | Hard | Database design, ledger, concurrency, security, deployment | Team lead, code review, final integration |
| Mohammad Minaz | Medium | Approvals, service requests, deposits, loans, cards | Test data and seed accounts |
| Sultan Ahamed | Medium | React console, dashboard charts, reports, forms | UI fixes and accessibility pass |
| Aditto Rudra | Easy | Testing checklists, bug reports, README and reports, Vercel setup | Screenshots and demo script |

---

## 10. Risks and how we handled them

| Risk | Effect | Action taken |
| --- | --- | --- |
| Money rounding errors | Wrong balances | Store money as `NUMERIC(18,4)` and Python `Decimal`. Never use float. |
| Two clicks send the same payment twice | Double posting | Unique `idempotency_key` on each transaction. Repeat calls return the first result. |
| Two officers edit one balance at the same time | Lost update | Lock the account row with `SELECT ... FOR UPDATE` before any balance change. |
| Free hosting sleeps | First load slow | Keep alive ping and a health endpoint `/health`. |
| Free hostnames are cross-site | Cookie blocked | `COOKIE_SAMESITE=none` plus `COOKIE_SECURE=true`. |
| Big feature list, short time | Nothing finishes | Freeze the feature list on 21 October. Only bug fixes after that. |

---

## 11. Milestone calendar

| Date | Milestone |
| --- | --- |
| 07 Aug 2026 | Requirements and schema signed off |
| 21 Aug 2026 | Login and role control working |
| 31 Aug 2026 | Month 1 demo, report 1 submitted |
| 14 Sep 2026 | Money movement working end to end |
| 30 Sep 2026 | Month 2 demo, report 2 submitted |
| 14 Oct 2026 | Loans, deposits and cards working |
| 21 Oct 2026 | Feature freeze |
| 28 Oct 2026 | Live deployment verified on all four roles |
| 31 Oct 2026 | Final report and presentation |

---

## 12. Definition of done for the whole project

A task is complete only when all six points are true:

1. The API returns the right data and the right error for a wrong role.
2. The screen shows the result without a page reload.
3. The money in the database matches the money on the screen.
4. The audit trail has a row for the action.
5. The typecheck and build pass.
6. Another team member tested it and signed the checklist.

---

**Prepared by:** Ramdas Hembram (Team Lead), on behalf of team Rapid Neuron.
**Institution:** Brainware University.
