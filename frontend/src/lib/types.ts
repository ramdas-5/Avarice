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
