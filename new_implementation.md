# AVARICE – Complete Bank Management System
**Full Project Implementation Specification**

---

## 1. Project Overview
Build **AVARICE**, a complete web-based Bank Management System with four distinct user roles:
1. **Admin**
2. **Manager**
3. **Staff**
4. **Consumer**

The system should provide banking services such as deposits, withdrawals, fund transfers, loans, fixed deposits, recurring deposits, card management, and other financial services.

The application must have a proper Role-Based Access Control system (RBAC), request approval workflows, financial transaction management, separate dashboards, and complete database integration.

> **Note:** All financial operations will be simulated. Do not connect to real banking networks.

---

## 2. User Roles and Responsibilities

### A. ADMIN – Highest Authority
Admin has complete control over the entire banking system.

* **User Management**
  * Create, update, and deactivate Managers.
  * Create, update, and deactivate Staff.
  * Create, update, and deactivate Consumers.
  * Manage user roles and permissions.
  * View all registered users.
  * Reset user passwords securely.
* **Banking Management**
  * Create and manage bank accounts.
  * View all bank accounts and balances.
  * Approve or reject all financial requests.
  * Manage all transactions.
  * Freeze and unfreeze accounts.
  * Approve account closure requests.
* **Management and Configuration**
  * Manage branches.
  * Configure banking policies.
  * Configure interest rates.
  * Set approval limits for Managers and Staff.
  * Monitor Manager and Staff activities.
  * Access all financial reports.
  * Access complete audit logs.
  * Manage system-wide settings.

### B. MANAGER – Management Authority
Manager supervises banking operations and assigned Staff.

* View assigned branch information.
* View assigned Consumers.
* Create and manage Staff accounts within assigned authority.
* Approve or reject deposit requests.
* Approve or reject withdrawal requests.
* Approve or reject fund transfer requests.
* Review and process loan applications within assigned limits.
* Review KYC verification requests.
* Manage account-related requests.
* Monitor Staff activities.
* Generate branch-level financial reports.
* Review escalated requests.
* Approve requests within Admin-configured limits.

> *Restriction:* Managers cannot modify global system settings or exceed their assigned authority.

### C. STAFF – Operational Authority
Staff handles everyday banking operations.

* View assigned Consumers.
* View assigned bank accounts.
* Review deposit requests.
* Review withdrawal requests.
* Review fund transfer requests.
* Approve or reject requests within assigned limits.
* Verify Consumer KYC documents.
* Review loan applications.
* Process account-related service requests.
* Assist Consumers with banking services.
* View assigned transaction records.
* Escalate requests exceeding their authority.

> *Restriction:* Staff cannot create Admin or Manager accounts or modify banking policies.

### D. CONSUMER – Customer Access
Consumers can access banking services through their personal dashboard.

* **Account Services**
  * View account details.
  * Check available balance.
  * View account status.
  * Update personal profile.
  * Change password.
  * Manage beneficiaries.
* **Banking Services**
  * Request deposits.
  * Request withdrawals.
  * Request fund transfers.
  * View transaction history.
  * Download bank statements.
  * View pending and completed requests.
* **Financial Services**
  * Apply for loans.
  * Calculate loan EMI.
  * View active loans.
  * Track loan applications.
  * Repay loan installments.
  * Apply for Fixed Deposits.
  * Apply for Recurring Deposits.
* **Additional Services**
  * Request debit cards.
  * Request credit cards.
  * Block or request unblocking of cards.
  * Submit KYC documents.
  * Request account freezing or unfreezing.
  * Request account closure.
  * Submit banking service requests.
  * Receive notifications.

> *Restriction:* Consumers cannot directly execute financial operations that require employee approval.

---

## 3. Core Banking Services

### 3.1 Deposit
* Consumer submits a deposit request.
* Consumer enters the amount and required details.
* System creates a request with `PENDING` status.
* Request appears in the authorized employee dashboard.
* Admin, Manager, or authorized Staff can review it.
* Approver can approve or reject the request.
* On approval, update the account balance.
* Generate a unique transaction reference.
* Record transaction details.
* Notify Consumer about the result.

### 3.2 Withdrawal
* Consumer submits a withdrawal request.
* Consumer enters the withdrawal amount.
* System validates the available balance.
* System creates a `PENDING` request.
* Authorized employee reviews the request.
* Approver can approve or reject it.
* On approval, deduct the amount from the account.
* Record transaction details.
* Notify Consumer.

> **Rule:** A withdrawal must never result in a negative balance.

### 3.3 Fund Transfer
* Consumer selects a saved beneficiary or enters recipient details.
* Consumer enters the transfer amount.
* Validate sender and receiver accounts.
* Check available balance.
* Create a `PENDING` transfer request.
* Authorized employee reviews the request.
* On approval, debit the sender and credit the receiver.
* Maintain records for both accounts.
* Generate a unique transfer reference.
* Notify both Consumers.

> **Rule:** Both balance updates must happen atomically.

### 3.4 Balance Enquiry
* View current balance.
* View available balance.
* View account details.
* View account status.

### 3.5 Transaction History
* View deposits.
* View withdrawals.
* View transfers.
* View loan repayments.
* Filter by transaction type.
* Filter by date range.
* Search using transaction reference.

### 3.6 Bank Statement
* Generate account statements.
* Select date range.
* Download statements in PDF format.
* Include transaction details and opening/closing balances.

---

## 4. Financial Services

### 4.1 Loan Management
**Supported Loan Types:**
* Personal Loan
* Education Loan
* Home Loan
* Business Loan

**Features:**
* Loan application form.
* Loan amount selection.
* Interest rate configuration.
* Repayment duration selection.
* Document submission.
* Loan application tracking.
* Loan approval and rejection (with rejection reason).
* Loan repayment schedule.
* Outstanding loan tracking.

### 4.2 Loan Approval
* Authorized employees review applications.
* Verify Consumer information and documents.
* Approve or reject applications.
* Configure approved loan amount.
* Configure interest rate and duration within permitted policy.
* Generate EMI repayment schedule.
* Record the approver.

### 4.3 EMI Calculator
* Enter principal amount.
* Enter annual interest rate.
* Enter loan duration.
* Calculate monthly EMI.
* Display total interest.
* Display total payable amount.
* Show repayment schedule.

### 4.4 Loan Repayment
* View active loans.
* View upcoming installments.
* View pending installments.
* Make simulated EMI payments.
* View repayment history.
* Track outstanding principal.
* Generate repayment receipts.

### 4.5 Fixed Deposit (FD)
* Apply for Fixed Deposit.
* Enter deposit amount.
* Select duration.
* Display applicable interest rate.
* Calculate maturity amount.
* Submit FD request.
* Track FD status.
* View maturity date.

### 4.6 Recurring Deposit (RD)
* Apply for Recurring Deposit.
* Enter monthly installment.
* Select duration.
* Display applicable interest rate.
* Calculate maturity amount.
* Track installment payments.
* View RD status.

---

## 5. Advanced Banking Services
Implement the following additional services (all services requiring authorization must follow the appropriate approval workflow):
1. Debit Card Requests
2. Credit Card Requests
3. Card Blocking
4. Card Unblocking
5. Card Transaction History
6. KYC Verification
7. Beneficiary Management
8. Scheduled Transfers
9. Bill Payments
10. Account Freeze Requests
11. Account Unfreeze Requests
12. Account Closure Requests
13. Profile Management
14. Password Management
15. Notifications
16. Service Request Management

---

## 6. Request Approval System
Every Consumer request must be stored and tracked independently.

### Request Statuses
* `PENDING`
* `UNDER_REVIEW`
* `APPROVED`
* `REJECTED`
* `CANCELLED`
* `PROCESSING`
* `COMPLETED`
* `FAILED`

### Approval Workflow
1. Consumer submits a request.
2. System generates a unique request ID.
3. Request receives `PENDING` status.
4. Request appears in authorized employee dashboards.
5. Admin, Manager, or authorized Staff reviews it.
6. Approver checks request details and permissions.
7. Approver approves or rejects the request.
8. If approved, the system validates the transaction.
9. The financial operation is executed.
10. Account balances are updated where applicable.
11. Transaction records are created.
12. Request status is updated.
13. Consumer receives a notification.

### Approval Rules
* No user can approve their own financial request.
* Every request must be processed only once.
* Only authorized users can approve requests.
* Requests exceeding Staff limits must be escalated.
* Requests exceeding Manager limits must be escalated to Admin.
* Admin has final authority.
* Approval and rejection reasons must be recorded.
* Pending requests must not change account balances.
* Failed transactions must not partially update balances.
* Consumers can cancel eligible pending requests.

### Approval Authority and Limits
* Admin can approve or reject all requests.
* Manager can approve requests within Admin-configured limits.
* Staff can approve requests within assigned limits.
* Manager can supervise Staff decisions.
* Admin can configure and modify approval limits.
* Approval limits should be configurable separately for **deposits**, **withdrawals**, **transfers**, and **loans**.

---

## 7. Role-Based Permission Matrix

| Feature | Admin | Manager | Staff | Consumer |
| :--- | :---: | :---: | :---: | :---: |
| **Create Users** | All | Limited | No | No |
| **Manage Admin** | Yes | No | No | No |
| **Manage Managers** | Yes | No | No | No |
| **Manage Staff** | Yes | Yes* | No | No |
| **Manage Consumers** | Yes | Yes | Limited | No |
| **Deposit** | Approve | Approve | Limited | Request |
| **Withdrawal** | Approve | Approve | Limited | Request |
| **Fund Transfer** | Approve | Approve | Limited | Request |
| **Loan Application** | All | Review | Review | Apply |
| **Loan Approval** | All | Limited | Limited | No |
| **Loan Repayment** | Manage | Manage | Limited | Request |
| **Manage Accounts** | All | Branch | Limited | Own |
| **View Transactions** | All | Branch | Assigned | Own |
| **Manage Cards** | All | Branch | Limited | Request |
| **KYC Verification** | All | Yes | Yes | Submit |
| **Manage FD/RD** | All | Branch | Limited | Request |
| **View Reports** | All | Branch | Limited | Own |
| **Audit Logs** | All | Limited | Own Actions | No |
| **System Settings** | Yes | No | No | No |

*\*Note: All permissions marked **Limited** or **Yes\*** must follow configured role permissions, branch assignments, and approval limits.*

---

## 8. Admin Dashboard

### Overall System Statistics
* Total Consumers
* Total Managers
* Total Staff
* Total Bank Accounts
* Total Bank Balance
* Total Deposits
* Total Withdrawals
* Total Transfers
* Total Active Loans
* Total Pending Requests
* Total Approved Requests
* Total Rejected Requests

### Dashboard Analytics
* Monthly deposit graph
* Monthly withdrawal graph
* Transaction overview
* Loan distribution
* Consumer growth
* Request approval statistics
* Branch performance

### Admin Management Panels
* User Management
* Account Management
* Request Management
* Loan Management
* Staff Management
* Branch Management
* Financial Reports
* Audit Logs
* Approval Limit Configuration
* System Settings

---

## 9. Manager Dashboard

### Metrics & Displays
* Total Assigned Staff
* Total Assigned Consumers
* Total Branch Accounts
* Pending Requests
* Approved Requests
* Rejected Requests
* Deposit Statistics
* Withdrawal Statistics
* Loan Applications
* Staff Activity
* Branch Financial Reports

### Panels & Modules
* Request Approval Panel
* Staff Management
* Consumer Management
* KYC Review
* Loan Review
* Escalated Requests

---

## 10. Staff Dashboard

### Metrics & Displays
* Assigned Consumers
* Assigned Accounts
* Pending Requests
* Processed Requests
* Deposit Requests
* Withdrawal Requests
* Transfer Requests
* KYC Verification Requests
* Consumer Service Requests
* Personal Activity History

### Panels & Modules
* Request Review Panel
* Approval and Rejection Actions
* Consumer Assistance
* Request Escalation
* Transaction History

---

## 11. Consumer Dashboard

### Metrics & Displays
* Available Balance
* Account Number
* Account Type
* Recent Transactions
* Total Deposits
* Total Withdrawals
* Active Loans
* Pending Loan Applications
* Pending Service Requests

### Quick Actions
* Deposit
* Withdraw
* Transfer
* Apply for Loan
* Apply for FD
* Apply for RD
* Request Debit Card
* Download Statement

### Panels & Modules
* My Accounts
* My Transactions
* My Loans
* My Cards
* My Beneficiaries
* My Requests
* Notifications
* Profile Settings

---

## 12. Database Requirements
Create properly normalized database tables with suitable relationships, constraints, and indexes. Add any additional tables required by the existing architecture and business logic.

### Required Tables & Schemas

1. **`users`**
   * `id`, `full_name`, `email`, `password_hash`, `phone`, `role_id`, `branch_id`, `status`, `created_at`
2. **`roles`**
   * `id`, `role_name`, `description`
3. **`permissions`**
   * `id`, `permission_name`, `description`
4. **`role_permissions`**
   * `id`, `role_id`, `permission_id`
5. **`user_permissions`**
   * `id`, `user_id`, `permission_id`
6. **`branches`**
   * `id`, `branch_name`, `branch_code`, `address`, `status`
7. **`accounts`**
   * `id`, `user_id`, `account_number`, `account_type`, `balance`, `available_balance`, `status`, `created_at`
8. **`service_requests`**
   * `id`, `consumer_id`, `request_type`, `amount`, `description`, `status`, `assigned_to`, `reviewed_by`, `reviewed_at`, `rejection_reason`, `created_at`
9. **`transactions`**
   * `id`, `transaction_reference`, `account_id`, `transaction_type`, `amount`, `balance_before`, `balance_after`, `status`, `created_at`
10. **`transfer_records`**
    * `id`, `request_id`, `sender_account_id`, `receiver_account_id`, `amount`, `status`, `created_at`
11. **`loans`**
    * `id`, `consumer_id`, `loan_type`, `principal_amount`, `interest_rate`, `duration`, `emi_amount`, `outstanding_amount`, `status`, `approved_by`, `created_at`
12. **`loan_repayments`**
    * `id`, `loan_id`, `amount`, `installment_number`, `payment_date`, `status`
13. **`cards`**
    * `id`, `consumer_id`, `card_type`, `masked_card_number`, `expiry_date`, `status`
14. **`beneficiaries`**
    * `id`, `consumer_id`, `beneficiary_name`, `account_number`, `bank_name`, `status`
15. **`kyc_documents`**
    * `id`, `consumer_id`, `document_type`, `document_reference`, `verification_status`, `verified_by`, `verified_at`
16. **`fixed_deposits`**
    * `id`, `consumer_id`, `principal_amount`, `interest_rate`, `duration`, `maturity_amount`, `status`
17. **`recurring_deposits`**
    * `id`, `consumer_id`, `monthly_amount`, `interest_rate`, `duration`, `maturity_amount`, `status`
18. **`notifications`**
    * `id`, `user_id`, `title`, `message`, `is_read`, `created_at`
19. **`audit_logs`**
    * `id`, `user_id`, `action`, `entity_type`, `entity_id`, `old_value`, `new_value`, `ip_address`, `created_at`
20. **`approval_limits`**
    * `id`, `user_id`, `role_id`, `request_type`, `minimum_amount`, `maximum_amount`, `branch_id`, `is_active`, `created_at`
21. **`card_requests`**
    * `id`, `consumer_id`, `card_type`, `request_type`, `status`, `reviewed_by`, `created_at`
22. **`bill_payments`**
    * `id`, `consumer_id`, `account_id`, `bill_type`, `amount`, `status`, `transaction_id`, `created_at`
23. **`scheduled_transfers`**
    * `id`, `consumer_id`, `sender_account_id`, `receiver_account_id`, `amount`, `scheduled_at`, `frequency`, `status`
24. **`service_request_history`**
    * `id`, `request_id`, `action`, `performed_by`, `remarks`, `created_at`

---

## 13. Security and Business Rules
Implement the following requirements:
1. Proper Role-Based Access Control (RBAC).
2. Enforce permissions on the backend, not just frontend.
3. Secure password hashing.
4. Secure authentication and session management.
5. Input validation on frontend and backend.
6. Prevent negative account balances.
7. Prevent duplicate request processing.
8. Use database transactions for financial operations.
9. Use atomic balance updates and appropriate row locking.
10. Maintain complete transaction history.
11. Maintain immutable audit logs.
12. Record every approval and rejection.
13. Prevent unauthorized balance modifications.
14. Use decimal-based monetary calculations.
15. Protect sensitive Consumer information.
16. Validate beneficiary accounts before transfers.
17. Generate unique transaction references.
18. Implement configurable approval limits.
19. Record failed financial transactions.
20. Never expose passwords, PINs, or sensitive card details.
21. Implement proper error handling.
22. Protect against SQL injection and common web vulnerabilities.
23. Implement idempotency for financial request processing.
24. Use database constraints to preserve financial integrity.
25. Ensure branch-level data isolation.

---

## 14. Complete Implementation Instructions

> **CRITICAL:** IMPLEMENT THE ENTIRE SYSTEM AT ONCE. Do not divide the development into phases or partial implementations. The coding agent must implement every feature described in this document as part of one complete development task.

### Frontend
* Implement all four role-specific dashboards.
* Create all required pages.
* Build all forms, tables, charts, and navigation.
* Implement responsive layouts.
* Connect every button and form to actual functionality.
* Use consistent design and reusable components.

### Backend
* Implement all required APIs.
* Implement authentication and authorization.
* Implement RBAC and permission validation.
* Implement all banking business logic.
* Implement request approval workflows.
* Implement financial calculations.
* Implement notifications.
* Implement reporting and analytics.

### Database
* Create all required tables.
* Establish foreign keys and relationships.
* Add indexes and constraints.
* Implement migrations.
* Implement database transaction handling.
* Ensure data consistency.

### Integration
* Connect all frontend pages to backend APIs.
* Connect all backend operations to the database.
* Ensure all dashboards display actual database data.
* Ensure all role permissions work correctly.
* Ensure request statuses update correctly.
* Ensure notifications are delivered within the application.

### Testing
* Test all four user roles.
* Test every major banking service.
* Test deposit and withdrawal approvals.
* Test fund transfers.
* Test loan applications and approvals.
* Test permission restrictions.
* Test approval limits.
* Test failed and duplicate transactions.
* Test concurrent financial operations.
* Test database consistency.

### Strict Requirements
* Do not remove existing working functionality.
* Follow the existing project structure and technology stack.
* Do not unnecessarily rewrite unrelated code.
* Do not create dummy buttons.
* Do not leave placeholder pages.
* Do not use hardcoded dashboard statistics.
* Do not bypass backend authorization.
* Do not mark incomplete features as completed.
* Do not stop after implementing frontend UI.
* Do not leave TODOs for the specified features.

### Final Expected Deliverable
Deliver a completely integrated and functional **AVARICE Bank Management System** with:
* Four fully functional user roles.
* Complete banking services.
* Complete approval management.
* Complete financial transaction processing.
* Separate role-based dashboards.
* Complete database integration.
* Secure backend APIs.
* Proper frontend and backend integration.
* Financial reports and analytics.
* Audit logging.
* Comprehensive validation and testing.

The final result must be a working banking management application, not merely a UI prototype or demonstration. Implement the complete specification in one development task, while preserving the existing project architecture and ensuring all financial operations are simulated and secure.