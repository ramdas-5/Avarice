# Second Month Progress Report — September 2026

**Project:** Avarice 2.O — Banking Management System
**Team:** Rapid Neuron, Brainware University
**Report month:** September 2026 (Month 2 of 3)
**Reporting date:** 30 September 2026
**Prepared by:** Ramdas Hembram (Team Lead)
**Repository:** https://github.com/ramdas-5/Avarice
**Live application:** https://avarice-six.vercel.app

---

## 1. Summary

Month 2 was the money month. The team built the part of the product that must never be wrong: the ledger, the approvals and the reversal.

**Status: on schedule. All Month 2 goals are complete.**

The main result: money now moves safely. A deposit, a withdrawal and a transfer change the balance exactly once, even if the button is clicked twice. A large transfer waits in a pending queue until an officer approves it. A finished entry can never be edited; a reversal writes a new linked entry instead. Every decision leaves a mark in the audit trail.

---

## 2. Team details

| Name | Registration Number | Roll Number | Difficulty | Work in September |
| --- | --- | --- | --- | --- |
| Ramdas Hembram | 26113000446 | 26113070103 | Hard | Ledger service, row locking, idempotency, reversal, limits |
| Mohammad Minaz | 26113000366 | 26113070053 | Medium | Approval engine, service requests, KYC review, notifications |
| Sultan Ahamed | 26113000364 | 26113070048 | Medium | Accounts, transactions, approvals, KYC screens |
| Aditto Rudra | 25103003141 | 25103070016 | Easy | Test sequences, bug reports, README update, demo script |

---

## 3. Work done, week by week

### Week 5 — 1 to 7 September: Accounts

- Account model with a generated account number that starts with `AV`, an account type (savings or checking), a currency, a balance, and a per-account daily transfer limit.
- Three states: ACTIVE, FROZEN, CLOSED. FROZEN blocks all outgoing money. CLOSED is final.
- KYC rule enforced on the server: a consumer must be VERIFIED before an account is opened for them.
- Balance is never stored as a float. It is `NUMERIC(18,4)` in the database and `Decimal` in Python.
- Account lookup endpoint for the transfer form: search by account number, get the holder name only, not the whole profile.
- Screens: portfolio list, account detail with balance, holder, controls and the ledger for that account.

### Week 6 — 8 to 14 September: The ledger

This was the hardest week of the project. The ledger service is the single place where money moves.

- **Deposit** — cash in. Writes one transaction row, adds to the balance.
- **Withdrawal** — cash out. Checks the balance and the rolling 24 hour limit, then writes one row and subtracts.
- **Transfer** — two accounts, one transaction record, a debit leg on the source and a credit leg on the target. Both legs are written in one database transaction. If the credit fails, the debit is not saved either.
- **Row locking** — before any balance change, the account row is locked with `SELECT ... FOR UPDATE`. Two officers working at the same moment therefore queue up instead of overwriting each other.
- **Idempotency** — every money request carries a unique `idempotency_key`. If the same key arrives again, the API returns the first transaction instead of posting a second one. This kills the "double click" bug.
- **Reference ID** — every transaction gets a readable reference, so staff can talk about "TXN-…" on the phone with a customer.
- **Daily limits** — withdrawals and transfers count against the source account's rolling 24 hour limit. A pending item also reserves its part of the limit, so a customer cannot queue five transfers that each pass the check.
- **Statuses** — COMPLETED, PENDING, REJECTED, FAILED, REVERSED.

### Week 7 — 15 to 21 September: Approvals and reversals

- **Threshold rule.** ADMIN and MANAGER entries complete at once. A STAFF or CONSUMER entry at or above the configurable high value threshold becomes PENDING. A consumer cash request is always PENDING.
- **Approval queue** for STAFF, MANAGER and ADMIN, with filters by status and type.
- **Decision rights** follow the order ADMIN > MANAGER > STAFF > CONSUMER. Staff decide consumer cash requests. Managers decide staff and consumer items. Only an administrator can approve their own entry.
- **Reject with a reason.** The reason is stored and shown to the requester.
- **Reversal.** A completed entry is never changed. A reversal writes a new entry with `reversal_of_id` pointing to the original, moves the money back, and marks the original as REVERSED. The history therefore shows both the mistake and the correction.
- **System freeze.** An admin switch stops new deposits, withdrawals and transfers. Approvals and reversals still work, so the bank can clean up during a freeze.
- **Audit rows** written for every approval, rejection, reversal and settings change, with the client IP and a JSON details field.

### Week 8 — 22 to 30 September: Self service, KYC and notifications

- **Consumer service requests** in one flow: account freeze, unfreeze or close, a general request, and a cash request. Each request has its own reference, a PENDING status and an append only history.
- **KYC as a real process:**
  1. The customer fills personal details.
  2. The customer uploads Aadhaar card, PAN card and residential certificate (PDF or image, up to 5 MB per file). Passport, driving licence and utility bill are optional.
  3. The customer ticks the agreement and types a full name signature.
  4. STAFF checks the form and documents.
  5. A MANAGER gives the final approval and sets the KYC status to VERIFIED.
  - A rejected application can be corrected and sent again.
- **Notifications.** An in-app inbox with an unread count, mark one read, mark all read. Every approval or rejection creates a notice.
- **Beneficiaries.** Saved payees for quick transfers.
- **Frontend screens added:** accounts, account detail, transactions with filters and a detail drawer, approvals, KYC (three step customer form and officer review), requests, notifications, beneficiaries.
- **Money format on screen.** One helper formats money everywhere, so `1234.5` shows as `1,234.50`.

---

## 4. Deliverables completed

| # | Deliverable | State |
| --- | --- | --- |
| 1 | Account lifecycle with generated numbers and limits | Done |
| 2 | Deposit, withdraw, transfer with row locking | Done |
| 3 | Idempotency keys and reference IDs | Done |
| 4 | Rolling 24 hour limit with pending reservation | Done |
| 5 | Pending approval queue with decision rights | Done |
| 6 | Reject with reason | Done |
| 7 | Reversal with `reversal_of_id` link | Done |
| 8 | Configurable high value threshold | Done |
| 9 | System freeze switch | Done |
| 10 | Consumer service requests with history | Done |
| 11 | KYC three step form, documents, two step review | Done |
| 12 | Notifications inbox and unread count | Done |
| 13 | Beneficiaries | Done |
| 14 | Audit rows for every decision | Done |
| 15 | Nine frontend screens for the above | Done |

---

## 5. Testing done in September

| Test | Result |
| --- | --- |
| Deposit then check balance | Pass. Balance increases by the exact amount, including paise. |
| Withdraw more than the balance | Pass. Rejected with "insufficient funds", no row written. |
| Withdraw over the daily limit | Pass. Rejected, limit message shown. |
| Two withdrawals that together cross the limit | Pass. The second is refused. |
| Send the same transfer twice with one key | Pass. One transaction exists, not two. |
| Transfer where the target account is frozen | Pass. Both legs rolled back, source balance unchanged. |
| Large transfer by STAFF | Pass. Stays PENDING, no money moved until approval. |
| Manager approves the pending item | Pass. Money moves once, audit row written. |
| Manager rejects with a reason | Pass. Status REJECTED, reason stored, requester notified. |
| Approve an already approved item | Pass. Refused, no second posting. |
| Reverse a completed entry | Pass. New linked entry, original marked REVERSED, balance back to the start. |
| Freeze the bank then try a deposit | Pass. Blocked. Reversal still allowed. |
| KYC without all three documents | Pass. Cannot submit, missing documents listed. |
| KYC staff check then manager approval | Pass. Status changes to VERIFIED only after the second step. |
| Consumer calls an admin endpoint directly | Pass. Server returns 403, not just a hidden button. |

The team also walked the full sequence on the live site with the four test accounts.

---

## 6. Problems found and fixed

| Problem | Cause | Fix |
| --- | --- | --- |
| Double debit on a slow second click | Two requests posted two transactions | Unique `idempotency_key` and a result cache per key |
| Balance mismatch after a failed transfer | Debit saved before the credit failed | Both legs in one transaction, rollback on any error |
| Limit bypass by queueing pending transfers | Pending items did not count | Pending amounts now reserve limit headroom |
| Manager could approve their own entry | Only role was checked | Added an author check on the decision endpoint |
| Document upload blocked the request | Large file in memory | Size and type checked first, then stored and linked to the application |
| Owners saw an empty notification page | Query key not invalidated | Invalidate notifications after each decision |
| Reversal allowed twice | No status check on the original | Lock the row, accept only a COMPLETED original |
| Audit page slow with many rows | No index on time and actor | Added index and paging on the API |

---

## 7. What is not done yet

- Cards, bills and scheduled transfers.
- Fixed and recurring deposits.
- Loans and EMI.
- Branches, per-role approval limits, reports.
- Analytics charts, audit CSV export.
- Public deployment with the final domain settings.

---

## 8. Time spent

| Member | Hours (approx.) |
| --- | --- |
| Ramdas Hembram | 74 |
| Mohammad Minaz | 66 |
| Sultan Ahamed | 70 |
| Aditto Rudra | 34 |
| **Total** | **244** |

---

## 9. Plan for October 2026

| Priority | Work |
| --- | --- |
| 1 | Cards, bills, scheduled and recurring transfers |
| 2 | Fixed and recurring deposits with maturity credit |
| 3 | Loan application, two stage approval, disbursement, EMI repayment |
| 4 | Branches, approval limits, role scoped reports |
| 5 | Analytics charts, audit CSV export, security hardening |
| 6 | Deployment, final documents, presentation |

---

## 10. Conclusion

Month 2 finished the core of the bank. Money moves once, under a lock, with a key that blocks duplicates, and every change can be traced. The approval and reversal design means a mistake is visible and correctable, never hidden. Month 3 will add the remaining products and take the system live.

**Team Lead:** Ramdas Hembram
**Team:** Rapid Neuron, Brainware University
