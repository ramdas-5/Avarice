/** API contract types shared by queries, tables, and forms. */

export type Role = "ADMIN" | "MANAGER" | "STAFF" | "CONSUMER";
export type KycStatus = "PENDING" | "VERIFIED" | "REJECTED";
export type AccountType = "SAVINGS" | "CHECKING";
export type AccountStatus = "ACTIVE" | "FROZEN" | "CLOSED";
export type TransactionType = "DEPOSIT" | "WITHDRAWAL" | "TRANSFER";
export type TransactionStatus = "PENDING" | "COMPLETED" | "FAILED" | "REVERSED";
export type LoanStatus =
  | "SUBMITTED"
  | "STAFF_APPROVED"
  | "MANAGER_APPROVED"
  | "APPROVED"
  | "REJECTED"
  | "CANCELLED";

export interface UserSummary {
  id: string;
  email: string;
  full_name: string;
  role: Role;
  kyc_status: KycStatus;
}

export interface UserPublic extends UserSummary {
  phone: string | null;
  is_active: boolean;
  must_change_password: boolean;
  kyc_verified_at: string | null;
  branch_id: string | null;
  created_by_id: string | null;
  created_at: string;
}

export interface TokenResponse {
  access_token: string;
  token_type: "bearer";
  expires_in: number;
  user: UserPublic;
  must_change_password: boolean;
}

export interface Page<T> {
  items: T[];
  total: number;
  page: number;
  page_size: number;
  pages: number;
}

export interface AccountRef {
  id: string;
  account_number: string;
}

export interface UserRef {
  id: string;
  full_name: string;
  email: string;
  role: Role;
}

export interface Account {
  id: string;
  account_number: string;
  user_id: string;
  account_type: AccountType;
  balance: string;
  currency: string;
  status: AccountStatus;
  daily_transfer_limit: string;
  created_at: string;
  user: UserSummary | null;
}

export interface AccountLookup {
  id: string;
  account_number: string;
  owner_name: string;
  status: AccountStatus;
  currency: string;
}

export interface Transaction {
  id: string;
  reference_id: string;
  idempotency_key: string;
  amount: string;
  type: TransactionType;
  status: TransactionStatus;
  description: string | null;
  failure_reason: string | null;
  initiated_by_id: string;
  approved_by_id: string | null;
  approved_at: string | null;
  reversal_of_id: string | null;
  created_at: string;
  from_account: AccountRef | null;
  to_account: AccountRef | null;
  initiated_by: UserRef | null;
  approved_by: UserRef | null;
}

export interface LoanInstallment {
  id: string;
  loan_id: string;
  installment_number: number;
  amount: string;
  principal_portion: string;
  interest_portion: string;
  due_date: string;
  payment_date: string | null;
  status: "PENDING" | "PAID" | "FAILED";
  transaction_id: string | null;
}

export interface Loan {
  id: string;
  reference_id: string;
  user_id: string;
  account_id: string;
  amount: string;
  term_months: number;
  annual_interest_rate: string;
  monthly_payment: string;
  purpose: string;
  status: LoanStatus;
  created_at: string;
  updated_at: string;

  staff_approved_by_id: string | null;
  staff_decided_at: string | null;
  staff_note: string | null;
  manager_approved_by_id: string | null;
  manager_decided_at: string | null;
  manager_note: string | null;
  admin_approved_by_id: string | null;
  admin_decided_at: string | null;
  admin_note: string | null;

  rejected_by_id: string | null;
  rejected_at: string | null;
  rejection_reason: string | null;

  disbursed_at: string | null;
  disbursement_transaction_id: string | null;
  outstanding_amount: string;
  repayments: LoanInstallment[];

  user: UserRef | null;
  account: AccountRef | null;
  staff_approved_by: UserRef | null;
  manager_approved_by: UserRef | null;
  admin_approved_by: UserRef | null;
  rejected_by: UserRef | null;
}

export interface AccountTotals {
  total: number;
  active: number;
  frozen: number;
  closed: number;
  total_balance: string;
}

export interface TransactionTotals {
  today_count: number;
  today_volume: string;
  month_volume: string;
  pending_approvals: number;
}

export interface UserTotals {
  total: number;
  admins: number;
  managers: number;
  staff: number;
  consumers: number;
}

export interface TrendPoint {
  date: string;
  deposits: string;
  withdrawals: string;
  transfers: string;
}

export interface AccountTypePoint {
  type: AccountType;
  count: number;
}

export interface DashboardSummary {
  accounts: AccountTotals;
  transactions: TransactionTotals;
  users: UserTotals | null;
  trend: TrendPoint[];
  account_types: AccountTypePoint[];
  recent_transactions: Transaction[];
}

export interface AuditLog {
  id: string;
  actor_id: string | null;
  actor_email: string | null;
  actor_name: string | null;
  action: string;
  target_type: string | null;
  target_id: string | null;
  metadata_json: Record<string, unknown>;
  ip_address: string | null;
  created_at: string;
}

export interface BankSettings {
  high_value_threshold: string;
  default_daily_transfer_limit: string;
  default_daily_withdrawal_limit: string;
  default_daily_deposit_limit: string;
  interest_rate: string;
  system_frozen: boolean;
}

export interface UserProvisionResponse {
  user: UserPublic;
  temporary_password: string | null;
}

export interface PasswordResetResponse {
  user_id: string;
  temporary_password: string;
}

export interface MessageResponse {
  message: string;
}

// ---------------------------------------------------------------------------
// Service products
// ---------------------------------------------------------------------------
export type ServiceRequestType =
  | "ACCOUNT_FREEZE"
  | "ACCOUNT_UNFREEZE"
  | "ACCOUNT_CLOSURE"
  | "DEBIT_CARD"
  | "CREDIT_CARD"
  | "CARD_BLOCK"
  | "CARD_UNBLOCK"
  | "KYC_SUBMISSION"
  | "BILL_PAYMENT"
  | "FIXED_DEPOSIT"
  | "RECURRING_DEPOSIT"
  | "SERVICE_REQUEST";

export type ServiceRequestStatus =
  | "PENDING"
  | "UNDER_REVIEW"
  | "APPROVED"
  | "REJECTED"
  | "CANCELLED"
  | "PROCESSING"
  | "COMPLETED"
  | "FAILED";

export type CardType = "DEBIT" | "CREDIT";
export type CardStatus = "ACTIVE" | "BLOCKED" | "EXPIRED" | "CLOSED";
export type BillType =
  | "ELECTRICITY"
  | "WATER"
  | "INTERNET"
  | "PHONE"
  | "INSURANCE"
  | "OTHER";
export type BillStatus = "PENDING" | "COMPLETED" | "REJECTED" | "CANCELLED" | "FAILED";
export type TermDepositStatus =
  | "PENDING"
  | "ACTIVE"
  | "MATURED"
  | "CLOSED"
  | "REJECTED"
  | "CANCELLED";
export type ScheduleFrequency = "ONCE" | "DAILY" | "WEEKLY" | "MONTHLY";
export type ScheduledTransferStatus =
  | "SCHEDULED"
  | "COMPLETED"
  | "CANCELLED"
  | "FAILED";
export type KycDocumentType =
  | "AADHAAR_CARD"
  | "PAN_CARD"
  | "RESIDENTIAL_CERTIFICATE"
  | "PASSPORT"
  | "NATIONAL_ID"
  | "DRIVING_LICENSE"
  | "UTILITY_BILL"
  | "OTHER";
export type KycDocumentStatus = "PENDING" | "VERIFIED" | "REJECTED";
export type KycApplicationStatus =
  | "DRAFT"
  | "SUBMITTED"
  | "STAFF_APPROVED"
  | "VERIFIED"
  | "REJECTED";
export type KycGender = "MALE" | "FEMALE" | "OTHER";
export type KycSourceOfFunds = "SALARY" | "BUSINESS" | "INVESTMENT" | "FAMILY" | "OTHER";

export interface ServiceRequestHistoryEntry {
  id: string;
  action: string;
  remarks: string | null;
  performed_by_id: string | null;
  created_at: string;
}

export interface ServiceRequest {
  id: string;
  reference_id: string;
  consumer_id: string;
  account_id: string | null;
  request_type: ServiceRequestType;
  amount: string | null;
  description: string;
  payload: Record<string, unknown>;
  status: ServiceRequestStatus;
  escalated: boolean;
  reviewed_by_id: string | null;
  reviewed_at: string | null;
  officer_note: string | null;
  rejection_reason: string | null;
  created_at: string;
  updated_at: string;
  consumer: UserRef | null;
  account: AccountRef | null;
  reviewed_by: UserRef | null;
  history: ServiceRequestHistoryEntry[];
}

export interface Card {
  id: string;
  consumer_id: string;
  account_id: string;
  card_type: CardType;
  masked_card_number: string;
  expiry_date: string;
  status: CardStatus;
  issued_at: string;
  consumer: UserRef | null;
  account: AccountRef | null;
}

export interface FixedDeposit {
  id: string;
  reference_id: string;
  consumer_id: string;
  account_id: string;
  principal_amount: string;
  interest_rate: string;
  duration_months: number;
  maturity_amount: string;
  maturity_date: string;
  status: TermDepositStatus;
  request_id: string | null;
  funding_transaction_id: string | null;
  created_at: string;
  consumer: UserRef | null;
  account: AccountRef | null;
}

export interface RecurringDeposit {
  id: string;
  reference_id: string;
  consumer_id: string;
  account_id: string;
  monthly_amount: string;
  interest_rate: string;
  duration_months: number;
  maturity_amount: string;
  installments_paid: number;
  next_installment_date: string | null;
  status: TermDepositStatus;
  request_id: string | null;
  created_at: string;
  consumer: UserRef | null;
  account: AccountRef | null;
}

export interface BillPayment {
  id: string;
  reference_id: string;
  consumer_id: string;
  account_id: string;
  biller_name: string;
  bill_type: BillType;
  amount: string;
  status: BillStatus;
  request_id: string | null;
  transaction_id: string | null;
  created_at: string;
  consumer: UserRef | null;
  account: AccountRef | null;
}

export interface Beneficiary {
  id: string;
  consumer_id: string;
  beneficiary_name: string;
  account_number: string;
  bank_name: string;
  status: "ACTIVE" | "INACTIVE";
  created_at: string;
}

export interface AppNotification {
  id: string;
  user_id: string;
  title: string;
  message: string;
  category: string;
  is_read: boolean;
  created_at: string;
}

export interface KycDocument {
  id: string;
  consumer_id: string;
  application_id: string | null;
  document_type: KycDocumentType;
  document_reference: string;
  file_name: string | null;
  content_type: string | null;
  file_size: number | null;
  verification_status: KycDocumentStatus;
  reviewer_note: string | null;
  verified_by_id: string | null;
  verified_at: string | null;
  created_at: string;
  consumer: UserRef | null;
}

/** Step 1 of the KYC form. */
export interface KycApplicationDetails {
  full_name: string;
  date_of_birth: string;
  gender: KycGender;
  father_name: string;
  phone: string;
  address_line1: string;
  address_line2?: string | null;
  city: string;
  state: string;
  postal_code: string;
  country: string;
  occupation: string;
  annual_income: string;
  source_of_funds: KycSourceOfFunds;
  pan_number: string;
  aadhaar_number: string;
}

export interface KycApplication extends Partial<KycApplicationDetails> {
  id: string;
  consumer_id: string;
  status: KycApplicationStatus;
  declaration_accepted: boolean;
  declaration_name: string | null;
  declaration_accepted_at: string | null;
  submitted_at: string | null;
  staff_reviewed_by_id: string | null;
  staff_reviewed_at: string | null;
  staff_note: string | null;
  reviewed_by_id: string | null;
  reviewed_at: string | null;
  review_note: string | null;
  created_at: string;
  updated_at: string;
  consumer: UserRef | null;
  staff_reviewed_by: UserRef | null;
  reviewed_by: UserRef | null;
  documents: KycDocument[];
}

export interface KycRequirements {
  required_documents: KycDocumentType[];
  optional_documents: KycDocumentType[];
  max_file_size_mb: number;
  accepted_file_types: string[];
}

export interface ScheduledTransfer {
  id: string;
  reference_id: string;
  consumer_id: string;
  sender_account_id: string;
  receiver_account_id: string;
  amount: string;
  description: string | null;
  scheduled_at: string;
  frequency: ScheduleFrequency;
  status: ScheduledTransferStatus;
  last_run_at: string | null;
  last_transaction_id: string | null;
  created_at: string;
  sender_account: AccountRef | null;
  receiver_account: AccountRef | null;
}

export interface Branch {
  id: string;
  branch_name: string;
  branch_code: string;
  address: string | null;
  status: "ACTIVE" | "INACTIVE";
  created_at: string;
}

export interface ApprovalLimit {
  id: string;
  user_id: string | null;
  role: Role;
  request_type: ServiceRequestType;
  minimum_amount: string;
  maximum_amount: string;
  branch_id: string | null;
  is_active: boolean;
  created_at: string;
}

export interface ReportSummary {
  totals: {
    requests_total: number;
    requests_pending: number;
    requests_completed: number;
    requests_rejected: number;
    loans_total: number;
    loans_approved: number;
    loans_rejected: number;
    loans_disbursed: string;
    loans_outstanding: string;
    fixed_deposits_active: number;
    fixed_deposits_principal: string;
    recurring_deposits_active: number;
    recurring_deposits_monthly: string;
    cards_total: number;
    cards_active: number;
    decided_last_period: number;
    escalated_last_period: number;
  };
  request_types: Array<{ key: string; count: number }>;
  branches: Array<{
    branch_id: string;
    branch_name: string;
    branch_code: string;
    consumers: number;
    accounts: number;
    total_balance: string;
  }>;
}

export interface EmiResult {
  monthly_payment: string;
  total_payable: string;
  total_interest: string;
}
