# First Month Progress Report — August 2026

**Project:** Avarice 2.O — Banking Management System
**Team:** Rapid Neuron, Brainware University
**Report month:** August 2026 (Month 1 of 3)
**Reporting date:** 31 August 2026
**Prepared by:** Ramdas Hembram (Team Lead)
**Repository:** https://github.com/ramdas-5/Avarice

---

## 1. Summary

Month 1 was the foundation month. The team did not build customer features yet. The team built the base that every later month depends on: the database design, the login system, the role control, and the frontend shell.

**Status: on schedule. All Month 1 goals are complete.**

The main result is simple. An administrator can sign in, must change the first password, and reaches the console. A consumer account is blocked from admin screens. Nothing about money was built yet, and that is correct for this stage.

---

## 2. Team details

| Name | Registration Number | Roll Number | Difficulty | Work in August |
| --- | --- | --- | --- | --- |
| Ramdas Hembram | 26113000446 | 26113070103 | Hard | Requirements, schema, security, login API, code review |
| Mohammad Minaz | 26113000366 | 26113070053 | Medium | User management API, role guards, test data |
| Sultan Ahamed | 26113000364 | 26113070048 | Medium | React shell, login screen, protected routes, theme tokens |
| Aditto Rudra | 25103003141 | 25103070016 | Easy | Environment setup guide, test checklist, README draft |

---

## 3. Work done, week by week

### Week 1 — 1 to 7 August: Requirements and design

- Studied what a banking console must do. Wrote the four role matrix: ADMIN, MANAGER, STAFF, CONSUMER.
- Wrote down the money rules before writing code:
  - money is stored as `NUMERIC(18,4)`, never as a float;
  - the ledger is append only;
  - a wrong entry is fixed by a reversal entry, not by an edit;
  - every high value item needs an officer approval;
  - every privileged action writes an audit row.
- Designed the first tables: `users`, `refresh_tokens`, `bank_accounts`, `transactions`, `audit_logs`, `system_settings`.
- Created the GitHub repository with `backend/` and `frontend/` folders.
- Chose the tools: FastAPI, SQLAlchemy async, PostgreSQL, Alembic, React, TypeScript, Vite, Tailwind.

### Week 2 — 8 to 14 August: Backend skeleton

- Created the FastAPI application with a versioned router at `/api/v1`.
- Added settings loading from environment variables with `pydantic-settings`. Secrets stay out of the code.
- Added the async database engine and session factory. Pooled connection settings are ready for the free hosted database.
- Added Alembic and the first migration.
- Added a health endpoint `/health` and a database check `/health/db`. The free host uses these to know the app is alive.
- Added one error format for the whole API: `{ "error": { "code", "message", "details" } }`. The frontend can then show a clean message for any failure.
- Added `seed.py`, a small command that creates the first ADMIN account. There is no public signup in this bank. Accounts are created by officers only.

### Week 3 — 15 to 21 August: Login, tokens and role control

- Password hashing with Argon2id through `pwdlib`. Plain passwords are never stored.
- **Access token:** JWT, HS256, valid 15 minutes, kept only in browser memory. A page reload does not keep it, which is safer.
- **Refresh token:** random value in an HttpOnly cookie, valid 7 days, path limited to `/api/v1/auth`. The browser sends it, JavaScript cannot read it.
- **Rotation:** every refresh gives a new refresh token and kills the old one. If an old token comes back, the system treats it as theft, kills the whole session family and raises `TOKEN_REUSE_DETECTED`.
- **Revocation:** each user has `token_version`. A password reset, a role change, a deactivation or a forced logout increases the number, and all old tokens stop working at once.
- **Forced first rotation:** a new user must set a new password before using anything else.
- Role guards on every protected route with `Depends()`. The check lives on the server. The frontend hides buttons only for comfort, not for security.
- Requests from the browser are allowed only from the listed frontend origins (CORS), with credentials on.

### Week 4 — 22 to 31 August: Users API and frontend shell

- Users API: list with paging and filters, create, view, edit, reset password, set KYC status, force logout.
- Manager and staff can create staff and consumer accounts. Only ADMIN can change a role. A manager cannot touch an admin account.
- Frontend shell: Vite + React 19 + TypeScript, Tailwind with design tokens, a light theme, a shared header and sidebar.
- Login page, change password page, protected route wrapper, session restore from the refresh cookie after a hard reload.
- Shared UI pieces prepared: button, input, card, dialog, table, badge, alert, toast.
- The design system was set in one place: white surfaces, ink text colours, one orange accent, 6 px container radius, 50 px pill radius, 200 ms motion, a visible keyboard focus ring, and support for reduced motion.

---

## 4. Deliverables completed

| # | Deliverable | State |
| --- | --- | --- |
| 1 | Repository with backend and frontend folders | Done |
| 2 | Role matrix and money rules document | Done |
| 3 | Database schema and first migration | Done |
| 4 | Async database connection and settings | Done |
| 5 | Health and database check endpoints | Done |
| 6 | Argon2id password hashing | Done |
| 7 | Access token, refresh cookie, rotation, reuse detection | Done |
| 8 | Token revocation with `token_version` | Done |
| 9 | Forced first login password change | Done |
| 10 | Server side role guards | Done |
| 11 | Users API with paging, create, edit, reset, KYC status | Done |
| 12 | Admin seed command | Done |
| 13 | React shell, login, change password, protected routes | Done |
| 14 | Design tokens and shared UI components | Done |
| 15 | Environment setup guide | Done |

---

## 5. Testing done in August

| Test | Result |
| --- | --- |
| Sign in with correct password | Pass. Access token issued, dashboard opens. |
| Sign in with wrong password | Pass. Rejected with a clear error, no hint about which field is wrong. |
| Hard reload of the page | Pass. The session comes back from the refresh cookie. |
| Reuse an old refresh token | Pass. Session family killed, warning raised. |
| New user first login | Pass. Redirected to `/change-password` and cannot skip it. |
| Consumer opens `/users` | Pass. Blocked by the server guard, the route is closed. |
| Manager tries to change a role | Pass. Rejected. Only ADMIN may change roles. |
| Password reset | Pass. All old tokens stop working immediately. |
| Database check endpoint | Pass. Returns healthy with a live database. |

Tools used: `ruff` for style and errors, `pytest` for the schema checks, `npm run typecheck` and `npm run build` for the frontend.

---

## 6. Problems found and fixed

| Problem | Cause | Fix |
| --- | --- | --- |
| Session lost after every reload | Access token only in memory | Added the refresh cookie flow and a silent refresh on app start |
| A logged out user still had a valid token for 15 minutes | Token was not revocable | Added `token_version` and a check on every request |
| Refresh cookie was sent to all paths | Cookie path too wide | Limited it to `/api/v1/auth` |
| Two frontend builds used different colours | Colours written by hand in components | Moved all colour to tokens in `index.css` and `tailwind.config.ts` |
| Same error shown as raw JSON in some places | No single error shape | One error envelope for all failures, one parser on the frontend |

---

## 7. What is not done yet (planned for later months)

- Accounts, deposits, withdrawals, transfers.
- Approvals, rejections, reversals.
- KYC document upload with two step review.
- Cards, bills, term deposits, loans.
- Analytics, reports, audit screen.
- Deployment to the internet.

This is expected. Month 1 was the base only.

---

## 8. Time spent

| Member | Hours (approx.) |
| --- | --- |
| Ramdas Hembram | 62 |
| Mohammad Minaz | 48 |
| Sultan Ahamed | 46 |
| Aditto Rudra | 30 |
| **Total** | **186** |

---

## 9. Plan for September 2026

| Priority | Work |
| --- | --- |
| 1 | Accounts: open, freeze, close, generated account numbers, daily limits |
| 2 | Ledger: deposit, withdraw, transfer with row locking and idempotency |
| 3 | Approvals: pending queue, approve, reject, reversal with link to the original entry |
| 4 | KYC submission with documents and two step review |
| 5 | Consumer service requests and the notification inbox |

---

## 10. Conclusion

Month 1 met every goal. The team has a safe base. No money feature exists yet, but the security, the role control and the database rules are ready to carry them. The project is on schedule for the October release.

**Team Lead:** Ramdas Hembram
**Team:** Rapid Neuron, Brainware University
