# Third Month Progress Report — October 2026

**Project:** Avarice 2.O — Banking Management System
**Team:** Rapid Neuron, Brainware University
**Report month:** October 2026 (Month 3 of 3)
**Reporting date:** 31 October 2026
**Prepared by:** Ramdas Hembram (Team Lead)
**Repository:** https://github.com/ramdas-5/Avarice
**Live application:** https://avarice-six.vercel.app

---

## 1. Summary

Month 3 finished the product, made it safe, and put it on the internet.

**Status: complete. All three month goals are met.**

The live site is open. All four roles sign in, each one sees only its own screens, and a customer can go from KYC to a loan repayment without help. The team also wrote every document and prepared the demo.

---

## 2. Team details

| Name | Registration Number | Roll Number | Difficulty | Work in October |
| --- | --- | --- | --- | --- |
| Ramdas Hembram | 26113000446 | 26113070103 | Hard | Loans, deposits engine, branches, approval limits, deployment, code review |
| Mohammad Minaz | 26113000366 | 26113070053 | Medium | Cards, bills, scheduled transfers, maturity settlement |
| Sultan Ahamed | 26113000364 | 26113070048 | Medium | Cards, deposits, loans, reports screens, dashboard charts |
| Aditto Rudra | 25103003141 | 25103070016 | Easy | Full test pass, security checklist, Vercel setup, all documents |

---

## 3. Work done, week by week

### Week 9 — 1 to 7 October: Cards, bills, scheduled transfers

- **Cards.** Debit and credit card issuance against an account. Only a masked number is ever shown, for example `**** **** **** 4821`. A customer can request a block or an unblock; an officer approves it. Card activity lists the transactions of the linked account.
- **Bill payments.** A bill is a request, not a payment. It stays PENDING, and money leaves the account only when an officer approves it. This keeps the rule "pending requests never move money".
- **Scheduled transfers.** One-off future dated, or recurring daily, weekly, monthly. An officer run executes the due items through the ledger. Any single scheduled item can be cancelled before it runs.

### Week 10 — 8 to 14 October: Deposits and loans

- **Fixed deposit.** The customer chooses an amount and a term. The money is taken only at approval, as an immutable withdrawal. The rate has a premium for longer terms. The maturity amount is projected at the start and credited back by an officer-run settlement at the end.
- **Recurring deposit.** A fixed installment every month. Each installment is a ledger withdrawal plus an installment row, so the money and the record always agree.
- **Loans.** A consumer applies with an amount, a purpose and a term. Only one pending application at a time.
  - **Two stage review.** STAFF approves the request first. The MANAGER's final approval disburses the principal through the ledger.
  - **ADMIN is oversight only.** An admin sees every application and may decline at any stage, but cannot approve a loan. This prevents one person from both setting policy and granting credit.
  - **EMI schedule** is generated at disbursement. Each installment has a due date, principal part, interest part and a status.
  - **Repayment** is a ledger withdrawal plus a repayment row, so the outstanding principal and the money always match.
  - **EMI calculator** works without a loan, so a customer can plan before applying.

### Week 11 — 15 to 21 October: Governance, reports, analytics

- **Branches.** Each branch has a code, a name and a city. Managers and staff only see customers of their own branch. Requests, deposits, cards, bills and reports all use the same branch scope.
- **Approval limits.** An admin sets a ceiling per role, per request type, and optionally per branch. Lookup order:
  1. a limit set for that one user;
  2. role plus branch;
  3. role for the whole bank;
  4. the built-in default (STAFF 1,000, MANAGER 25,000).
  Admin is never limited. Anything above the ceiling is escalated to the next level.
- **Reports.** Summary totals and branch customer counts, cut to the role and branch of the caller.
- **Dashboard.** Totals, a 7, 14 or 30 day trend, product mix, recent activity and pending approvals, drawn with Recharts.
- **Audit screen.** Admin only. Filters by actor, action and date, and CSV export of the filtered rows.
- **Settings.** High value threshold, default daily limit, annual interest rate, and the bank-wide freeze. Only ADMIN can write. Every change writes an audit row.

### Week 12 — 22 to 31 October: Hardening, deployment, documents

- **Security pass:**
  - every protected route has a server side role guard;
  - every money endpoint checks ownership, not only role;
  - cookie settings for production: `COOKIE_SECURE=true` and `COOKIE_SAMESITE=none`, because the free hostnames are cross-site;
  - errors never leak a stack trace or a database message;
  - temporary passwords are generated with `secrets` and must be changed at first login.
- **Bug fixing only after 21 October.** The feature list was frozen on schedule.
- **Deployment:**
  - database on Neon free PostgreSQL, with a pooled URL for the app and a direct URL for migrations;
  - API on Render free web service, health check `/health`;
  - web app on Vercel, root directory `frontend`;
  - migrations and the first admin seed run from GitHub Actions, because the free API host has no shell.
- **Documents:** roadmap, three monthly reports, final report, and the setup and demo guide.
- **Demo:** a fixed script that visits every role and ends with a reversal, so the safe money design is visible.

---

## 4. Deliverables completed

| # | Deliverable | State |
| --- | --- | --- |
| 1 | Card issuance with masked numbers, block and unblock | Done |
| 2 | Bill payment requests settled on approval | Done |
| 3 | One-off and recurring scheduled transfers with officer run | Done |
| 4 | Fixed deposits with term premium and maturity settlement | Done |
| 5 | Recurring deposits with installment collection | Done |
| 6 | Loan application, two stage approval, disbursement | Done |
| 7 | EMI schedule, repayment, outstanding principal tracking | Done |
| 8 | Stateless EMI calculator | Done |
| 9 | Branches with branch level isolation | Done |
| 10 | Configurable approval limits with escalation | Done |
| 11 | Role scoped financial reports | Done |
| 12 | Dashboard analytics with charts | Done |
| 13 | Audit screen with filters and CSV export | Done |
| 14 | Settings screen with system freeze | Done |
| 15 | Account statements as PDF and CSV | Done |
| 16 | Live deployment on free hosting | Done |
| 17 | All project documents | Done |

---

## 5. Testing done in October

| Test | Result |
| --- | --- |
| Issue a card then block it | Pass. Number stays masked, block request needs approval. |
| Pay a bill with a low balance | Pass. Request refused before it reaches the queue. |
| Approve a bill | Pass. Money leaves the account once, bill marked paid. |
| Run scheduled transfers | Pass. Only due items run; a future item is skipped. |
| Cancel a scheduled transfer | Pass. Cancelled item never runs. |
| Create a fixed deposit then settle at maturity | Pass. Withdrawal at approval, credit back at settlement, balance matches. |
| Pay a recurring deposit installment | Pass. One withdrawal, one installment row. |
| Apply for a loan as a consumer | Pass. Second pending application refused. |
| Manager tries to approve a loan before staff | Pass. Refused, stage order enforced. |
| Admin tries to approve a loan | Pass. Refused, admin may only decline. |
| Repay an EMI | Pass. Outstanding principal falls by the principal part only. |
| Staff sees another branch customer | Pass. Not visible. |
| Staff approves above the staff limit | Pass. Escalated, not approved. |
| Export audit CSV | Pass. Filtered rows only, admin only. |
| Sign in on the live site with all four roles | Pass. Each role sees only its own menu. |
| Hard reload on a deep link | Pass. Session restored, route kept. |
| Typecheck and production build | Pass. No TypeScript errors, build completes. |

---

## 6. Problems found and fixed

| Problem | Cause | Fix |
| --- | --- | --- |
| Login cookie not saved on the live site | Free hostnames are cross-site | `COOKIE_SAMESITE=none` with `COOKIE_SECURE=true` |
| API cold start looked like a failure | Free host sleeps after idle | Health check endpoint plus a keep-alive ping, and a clear "waking up" message |
| Migration could not run on the free host | No shell on the free plan | Migrations moved to a GitHub Actions workflow |
| Loan outstanding drifted from the ledger | Repayment updated the loan but not the ledger | One transaction writes both the withdrawal and the repayment row |
| Staff could see another branch in reports | Report query ignored branch | Branch scope added to every report query |
| Audit CSV export timed out with many rows | Whole table loaded in memory | Streamed rows with a hard limit and a clear message |
| Dashboard chart looked empty on a new database | No empty state | Added an empty state with a short hint |
| Long lists felt slow | No paging on the table screens | Server paging, 100 rows maximum per page |

---

## 7. Deployment details

| Layer | Service | Setting |
| --- | --- | --- |
| Database | Neon free PostgreSQL | Pooled URL for the app, direct URL for migrations |
| API | Render free web service | Python 3.11, start with uvicorn, health check `/health` |
| Web app | Vercel Hobby | Root directory `frontend`, `VITE_API_BASE_URL` set to the API origin only |
| Migrations and seed | GitHub Actions | Runs `alembic upgrade head` and the admin seed |

---

## 8. Time spent

| Member | Hours (approx.) |
| --- | --- |
| Ramdas Hembram | 78 |
| Mohammad Minaz | 62 |
| Sultan Ahamed | 64 |
| Aditto Rudra | 40 |
| **Total** | **244** |

Three month total: **674 hours**.

---

## 9. Final state of the project

| Area | State |
| --- | --- |
| Login and roles | Working on the live site for all four roles |
| Money movement | Working, with lock, idempotency and limit checks |
| Approvals and reversals | Working, with audit rows |
| Customer self service | KYC, cards, bills, deposits, loans, statements all working |
| Governance | Branches, approval limits, reports, audit, settings working |
| Deployment | Live on free hosting |
| Documents | Complete |

---

## 10. Remaining ideas (not in this release)

- Email or SMS delivery for temporary passwords and approval notices.
- Scheduled interest accrual using the stored annual rate.
- Automated end to end browser tests in the build pipeline.
- A queue outside the database for scheduled work, so the run does not need an officer click.

---

## 11. Conclusion

The three month plan is met. Avarice 2.O is a complete, role aware banking console. It is live, it is documented, and its money rules are written in the code, not only in a document. The team Rapid Neuron delivered a Hard, two Medium and one Easy work package and finished on schedule.

**Team Lead:** Ramdas Hembram
**Team:** Rapid Neuron, Brainware University
