# AGENTS.md — Banking Management System Architecture & Rules

## 1. Mandatory Context & File Hierarchy
Before writing, editing, or planning any code, you MUST read and strictly follow:
1. `./new_design.md` — Source of truth for UI tokens, color palettes, typography, spacing, and visual aesthetics.
2. `./new_skill.md` — Source of truth for coding standards, preferred libraries, workflows, and conventions.
3. `./agent.md` — This file (system architecture, RBAC security, and financial integrity rules).

If a conflict arises between default library styling and `new_design.md`, `new_design.md` wins.

---

## 2. Tech Stack & Deployment Targets
* **Frontend:** React (Vite + TypeScript), Tailwind CSS, `shadcn/ui` (Radix UI primitives), TanStack Query (React Query), React Hook Form + Zod, Lucide Icons, TanStack Table (for ledgers/audit logs), Recharts (for analytics).
  * **Deployment Target:** Vercel (must include `vercel.json` for SPA client-side routing fallback).
* **Backend:** Python 3.11+ with **FastAPI** (async), Pydantic v2, SQLAlchemy 2.0 (async) + `asyncpg`, Alembic (migrations).
* **Database:** PostgreSQL hosted on **Neon** (serverless Postgres; use connection pooling `?sslmode=require` and handle serverless cold-start connection recycling).

---

## 3. Role-Based Access Control (RBAC) & Zero Public Registration
**CRITICAL SECURITY RULE:** There is **NO** public registration (`/register` or `/signup` routes/endpoints must NOT exist). Users cannot create their own accounts.

### Roles Hierarchy
Strict seniority: `ADMIN` > `MANAGER` > `STAFF` > `CONSUMER`. An approver must be senior to the initiator; only `ADMIN` may decide their own entry.
1. `ADMIN` (Superuser / System Owner)
   * Can create, suspend, or deactivate `MANAGER`, `STAFF`, and `CONSUMER` accounts.
   * Can configure global bank parameters (interest rates, daily transfer limits, system freeze).
   * Full read access to every account, transaction, user, and audit entry across all roles, and full control of all operational actions.
   * Decides any pending request, including manager-initiated items.
2. `MANAGER` (Branch / Operations Lead)
   * Can create, verify (KYC), or freeze `STAFF` and `CONSUMER` accounts.
   * Cannot create or modify `ADMIN` accounts.
   * Approves high-value transactions, loan/overdraft requests, and account closures.
   * Decides `STAFF` and `CONSUMER` requests, including items staff escalated.
3. `STAFF` (Bank Teller / Operations)
   * Cannot create user accounts.
   * Can process over-the-counter cash deposits/withdrawals for `CONSUMER` accounts (subject to manager approval thresholds).
   * Decides consumer deposit and withdrawal requests; reviews consumer loan applications at the first stage.
   * Cannot decide transfers, staff items, or their own entries.
   * Can view `CONSUMER` profiles and transaction histories for support, but cannot alter system settings or delete audit trails.
4. `CONSUMER` (End Customer)
   * Self-service dashboard only.
   * Can view own accounts, balances, statements, and initiate peer-to-peer / external transfers within daily limits.
   * Can request cash deposits and withdrawals on own accounts; requests stay `PENDING` until staff or a manager approves them.
   * Zero access to admin/staff routes or other users' data.

---

## 4. Authentication & Session Security
* **Password Hashing:** `Argon2id` (via `passlib` or `pwdlib`). Never store plaintext or weak hashes.
* **Tokens:** Short-lived JWT Access Token (15 mins, kept in memory/Authorization header) + Long-lived Refresh Token (7 days, stored in `HttpOnly`, `Secure`, `SameSite=Strict` cookies) with token rotation and database-backed revocation blocklist.
* **Force Password Reset:** Since accounts are provisioned by `ADMIN` or `MANAGER`, newly created users must have `must_change_password = True` and be forced to update their temporary password on first login.
* **Backend Enforcement:** Every protected endpoint must verify both JWT validity and explicit role permissions via FastAPI `Depends()` guards. Never rely solely on frontend route hiding.

---

## 5. Financial Ledger & Database Integrity (Neon Postgres)
* **Data Types:** NEVER use `FLOAT` or `DOUBLE` for money. Always use `NUMERIC(18, 4)` in Postgres and `Decimal` in Python.
* **Double-Entry / Immutable Ledger:** Never mutate a user's `balance` column without simultaneously inserting an immutable record in the `transactions` / `ledger_