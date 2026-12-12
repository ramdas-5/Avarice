import type {
  Account,
  AccountLookup,
  AccountStatus,
  AccountType,
  ApprovalLimit,
  AppNotification,
  AuditLog,
  BankSettings,
  Beneficiary,
  BillPayment,
  BillType,
  Branch,
  Card,
  CardType,
  DashboardSummary,
  EmiResult,
  FixedDeposit,
  KycApplication,
  KycApplicationDetails,
  KycApplicationStatus,
  KycDocument,
  KycDocumentType,
  KycRequirements,
  KycStatus,
  Loan,
  LoanStatus,
  MessageResponse,
  Page,
  PasswordResetResponse,
  RecurringDeposit,
  ReportSummary,
  Role,
  ScheduleFrequency,
  ScheduledTransfer,
  ServiceRequest,
  ServiceRequestStatus,
  ServiceRequestType,
  TokenResponse,
  Transaction,
  TransactionStatus,
  TransactionType,
  UserProvisionResponse,
  UserPublic,
} from "@/lib/types";

/**
 * Vite inlines VITE_API_BASE_URL at build time, and host dashboards routinely
 * store shapes that `fetch` cannot treat as absolute: a bare host, stray
 * leading slashes (`/https://api.onrender.com`), a single-slash scheme
 * (`https:/api.onrender.com`), or trailing slashes. Any of those makes the URL
 * relative, so the request hits the SPA host and 404s instead of reaching the
 * API. Normalize them here so the deployed bundle is immune to paste damage.
 *
 * An explicitly empty value stays empty: that is the documented Vercel proxy
 * setup, where requests are relative and rewritten server-side.
 */
function resolveApiBaseUrl(raw: string | undefined): string {
  if (raw === undefined) return "http://localhost:8000";

  let value = raw.trim();
  if (!value) return "";

  // Dashboards often receive rich-text pastes rather than a bare value:
  // "[https://api.onrender.com](https://api.onrender.com)", "<https://api>",
  // or quoted/braced variants. Keep the first real URL and drop the wrapping.
  const absolute = value.match(/https?:\/\/[^\s)\]"'<>]+/i);
  if (absolute) {
    return absolute[0].replace(/\/+$/, "");
  }

  value = value.replace(/^\/+/, ""); // "/https://host" -> "https://host"
  value = value.replace(/^(https?):\/*/i, "$1://"); // "https:/host" -> "https://host"
  if (!/^https?:\/\//i.test(value)) {
    value = `https://${value}`; // bare host pasted without a scheme
  }
  return value.replace(/\/+$/, "");
}

const API_BASE_URL = resolveApiBaseUrl(import.meta.env.VITE_API_BASE_URL);
const API_PREFIX = "/api/v1";

/** In-memory access token. The refresh token stays in an HttpOnly cookie. */
let accessToken: string | null = null;
let unauthorizedHandler: (() => void) | null = null;
let refreshInFlight: Promise<TokenResponse | null> | null = null;

export class ApiError extends Error {
  readonly status: number;
  readonly code: string;
  readonly details: unknown;

  constructor(status: number, code: string, message: string, details?: unknown) {
    super(message);
    this.name = "ApiError";
    this.status = status;
    this.code = code;
    this.details = details;
  }
}

export function describeApiError(error: ApiError): string {
  if (Array.isArray(error.details)) {
    const messages = error.details
      .map((detail) => {
        if (detail && typeof detail === "object" && "message" in detail) {
          return String((detail as { message: unknown }).message).replace(
            /^value error,\s*/i,
            "",
          );
        }
        return null;
      })
      .filter((message): message is string => Boolean(message));
    if (messages.length > 0) return messages.join(" ");
  }
  return error.message;
}

export function setAccessToken(token: string | null): void {
  accessToken = token;
}

export function getAccessToken(): string | null {
  return accessToken;
}

export function setUnauthorizedHandler(handler: (() => void) | null): void {
  unauthorizedHandler = handler;
}

function buildQuery(params: object): string {
  const search = new URLSearchParams();
  for (const [key, value] of Object.entries(params as Record<string, unknown>)) {
    if (value === undefined || value === null || value === "") continue;
    search.set(key, String(value));
  }
  const query = search.toString();
  return query ? `?${query}` : "";
}

async function toApiError(response: Response): Promise<ApiError> {
  let code = `HTTP_${response.status}`;
  let message = response.statusText || "The request failed.";
  let details: unknown;

  try {
    const body = (await response.json()) as {
      error?: { code?: string; message?: string; details?: unknown };
      detail?: string | unknown;
    };
    if (body.error) {
      code = body.error.code ?? code;
      message = body.error.message ?? message;
      details = body.error.details;
    } else if (typeof body.detail === "string") {
      message = body.detail;
    } else if (body.detail) {
      message = "The request payload is invalid.";
      details = body.detail;
    }
  } catch {
    // Non-JSON response; keep status-derived defaults.
  }

  return new ApiError(response.status, code, message, details);
}

async function request<T>(
  path: string,
  init: RequestInit = {},
  options: { retry?: boolean } = {},
): Promise<T> {
  const { retry = true } = options;
  const headers = new Headers(init.headers);
  if (init.body && !(init.body instanceof FormData)) {
    headers.set("Content-Type", "application/json");
  }
  if (accessToken) {
    headers.set("Authorization", `Bearer ${accessToken}`);
  }

  let response: Response;
  try {
    response = await fetch(`${API_BASE_URL}${API_PREFIX}${path}`, {
      ...init,
      headers,
      credentials: "include",
    });
  } catch {
    throw new ApiError(
      0,
      "NETWORK_ERROR",
      "Cannot reach the API. Check that the backend is running and VITE_API_BASE_URL is correct.",
    );
  }

  if (
    response.status === 401 &&
    retry &&
    !path.startsWith("/auth/login") &&
    !path.startsWith("/auth/refresh")
  ) {
    const refreshed = await refreshSession();
    if (refreshed) {
      return request<T>(path, init, { retry: false });
    }
    accessToken = null;
    unauthorizedHandler?.();
  }

  if (!response.ok) {
    throw await toApiError(response);
  }

  if (response.status === 204) {
    return undefined as T;
  }

  const text = await response.text();
  return (text ? JSON.parse(text) : undefined) as T;
}

/** Fetch a binary response (uploaded file) with the same auth handling. */
async function requestBlob(path: string): Promise<Blob> {
  const send = () => {
    const headers = new Headers();
    if (accessToken) headers.set("Authorization", `Bearer ${accessToken}`);
    return fetch(`${API_BASE_URL}${API_PREFIX}${path}`, {
      headers,
      credentials: "include",
    });
  };

  let response = await send();
  if (response.status === 401) {
    const refreshed = await refreshSession();
    if (refreshed) response = await send();
  }
  if (!response.ok) throw await toApiError(response);
  return response.blob();
}

/** Rotate the refresh cookie and restore the in-memory access token. */
export async function refreshSession(): Promise<TokenResponse | null> {
  if (refreshInFlight) return refreshInFlight;

  refreshInFlight = (async () => {
    try {
      const response = await fetch(`${API_BASE_URL}${API_PREFIX}/auth/refresh`, {
        method: "POST",
        credentials: "include",
      });
      if (!response.ok) {
        accessToken = null;
        return null;
      }
      const data = (await response.json()) as TokenResponse;
      accessToken = data.access_token;
      return data;
    } catch {
      accessToken = null;
      return null;
    } finally {
      refreshInFlight = null;
    }
  })();

  return refreshInFlight;
}

// ---------------------------------------------------------------------------
// Auth
// ---------------------------------------------------------------------------
export const authApi = {
  async login(email: string, password: string): Promise<TokenResponse> {
    const data = await request<TokenResponse>(
      "/auth/login",
      { method: "POST", body: JSON.stringify({ email, password }) },
      { retry: false },
    );
    accessToken = data.access_token;
    return data;
  },

  async logout(allSessions = false): Promise<void> {
    try {
      await request<MessageResponse>(
        `/auth/logout${allSessions ? "?all_sessions=true" : ""}`,
        { method: "POST" },
        { retry: false },
      );
    } finally {
      accessToken = null;
    }
  },

  me(): Promise<UserPublic> {
    return request<UserPublic>("/auth/me");
  },

  changePassword(
    currentPassword: string,
    newPassword: string,
  ): Promise<TokenResponse> {
    return request<TokenResponse>("/auth/change-password", {
      method: "POST",
      body: JSON.stringify({
        current_password: currentPassword,
        new_password: newPassword,
      }),
    }).then((data) => {
      accessToken = data.access_token;
      return data;
    });
  },

  updateProfile(payload: {
    full_name?: string;
    phone?: string | null;
  }): Promise<UserPublic> {
    return request<UserPublic>("/auth/profile", {
      method: "PATCH",
      body: JSON.stringify(payload),
    });
  },
};

// ---------------------------------------------------------------------------
// Users
// ---------------------------------------------------------------------------
export interface UserListParams {
  page?: number;
  page_size?: number;
  role?: Role;
  is_active?: boolean;
  kyc_status?: KycStatus;
  q?: string;
}

export const usersApi = {
  list(params: UserListParams = {}): Promise<Page<UserPublic>> {
    return request<Page<UserPublic>>(`/users${buildQuery(params)}`);
  },

  get(id: string): Promise<UserPublic> {
    return request<UserPublic>(`/users/${id}`);
  },

  create(payload: {
    email: string;
    full_name: string;
    phone?: string | null;
    role: Role;
    branch_id?: string;
    temporary_password?: string;
  }): Promise<UserProvisionResponse> {
    return request<UserProvisionResponse>("/users", {
      method: "POST",
      body: JSON.stringify(payload),
    });
  },

  update(
    id: string,
    payload: {
      full_name?: string;
      phone?: string | null;
      role?: Role;
      is_active?: boolean;
      branch_id?: string | null;
    },
  ): Promise<UserPublic> {
    return request<UserPublic>(`/users/${id}`, {
      method: "PATCH",
      body: JSON.stringify(payload),
    });
  },

  resetPassword(id: string): Promise<PasswordResetResponse> {
    return request<PasswordResetResponse>(`/users/${id}/reset-password`, {
      method: "POST",
    });
  },

  updateKyc(
    id: string,
    status: KycStatus,
    note?: string,
  ): Promise<UserPublic> {
    return request<UserPublic>(`/users/${id}/kyc`, {
      method: "POST",
      body: JSON.stringify({ status, note }),
    });
  },

  forceLogout(id: string): Promise<MessageResponse> {
    return request<MessageResponse>(`/users/${id}/force-logout`, {
      method: "POST",
    });
  },
};

// ---------------------------------------------------------------------------
// Accounts
// ---------------------------------------------------------------------------
export interface AccountListParams {
  page?: number;
  page_size?: number;
  status?: AccountStatus;
  account_type?: AccountType;
  user_id?: string;
  q?: string;
}

export const accountsApi = {
  list(params: AccountListParams = {}): Promise<Page<Account>> {
    return request<Page<Account>>(`/accounts${buildQuery(params)}`);
  },

  get(id: string): Promise<Account> {
    return request<Account>(`/accounts/${id}`);
  },

  lookup(accountNumber: string): Promise<AccountLookup> {
    return request<AccountLookup>(
      `/accounts/lookup${buildQuery({ account_number: accountNumber })}`,
      {},
      { retry: false },
    );
  },

  create(payload: {
    user_id: string;
    account_type: AccountType;
    currency?: string;
    daily_transfer_limit?: string;
  }): Promise<Account> {
    return request<Account>("/accounts", {
      method: "POST",
      body: JSON.stringify(payload),
    });
  },

  update(
    id: string,
    payload: { status?: AccountStatus; daily_transfer_limit?: string },
  ): Promise<Account> {
    return request<Account>(`/accounts/${id}`, {
      method: "PATCH",
      body: JSON.stringify(payload),
    });
  },
};

// ---------------------------------------------------------------------------
// Transactions
// ---------------------------------------------------------------------------
export interface TransactionListParams {
  page?: number;
  page_size?: number;
  type?: TransactionType;
  status?: TransactionStatus;
  account_id?: string;
  q?: string;
}

export const transactionsApi = {
  list(params: TransactionListParams = {}): Promise<Page<Transaction>> {
    return request<Page<Transaction>>(`/transactions${buildQuery(params)}`);
  },

  get(id: string): Promise<Transaction> {
    return request<Transaction>(`/transactions/${id}`);
  },

  deposit(payload: {
    account_id: string;
    amount: string;
    description?: string;
    idempotency_key?: string;
  }): Promise<Transaction> {
    return request<Transaction>("/transactions/deposit", {
      method: "POST",
      body: JSON.stringify(payload),
    });
  },

  requestDeposit(payload: {
    account_id: string;
    amount: string;
    description?: string;
    idempotency_key?: string;
  }): Promise<Transaction> {
    return request<Transaction>("/transactions/requests/deposit", {
      method: "POST",
      body: JSON.stringify(payload),
    });
  },

  requestWithdrawal(payload: {
    account_id: string;
    amount: string;
    description?: string;
    idempotency_key?: string;
  }): Promise<Transaction> {
    return request<Transaction>("/transactions/requests/withdrawal", {
      method: "POST",
      body: JSON.stringify(payload),
    });
  },

  withdraw(payload: {
    account_id: string;
    amount: string;
    description?: string;
    idempotency_key?: string;
  }): Promise<Transaction> {
    return request<Transaction>("/transactions/withdraw", {
      method: "POST",
      body: JSON.stringify(payload),
    });
  },

  transfer(payload: {
    from_account_id: string;
    to_account_id: string;
    amount: string;
    description?: string;
    idempotency_key?: string;
  }): Promise<Transaction> {
    return request<Transaction>("/transactions/transfer", {
      method: "POST",
      body: JSON.stringify(payload),
    });
  },

  approve(id: string): Promise<Transaction> {
    return request<Transaction>(`/transactions/${id}/approve`, {
      method: "POST",
    });
  },

  reject(id: string, reason: string): Promise<Transaction> {
    return request<Transaction>(`/transactions/${id}/reject`, {
      method: "POST",
      body: JSON.stringify({ reason }),
    });
  },

  reverse(id: string, reason: string): Promise<Transaction> {
    return request<Transaction>(`/transactions/${id}/reverse`, {
      method: "POST",
      body: JSON.stringify({ reason }),
    });
  },
};

// ---------------------------------------------------------------------------
// Loans
// ---------------------------------------------------------------------------
export interface LoanListParams {
  page?: number;
  page_size?: number;
  status?: LoanStatus;
  user_id?: string;
  q?: string;
}

export const loansApi = {
  list(params: LoanListParams = {}): Promise<Page<Loan>> {
    return request<Page<Loan>>(`/loans${buildQuery(params)}`);
  },

  get(id: string): Promise<Loan> {
    return request<Loan>(`/loans/${id}`);
  },

  apply(payload: {
    account_id: string;
    amount: string;
    term_months: number;
    purpose: string;
  }): Promise<Loan> {
    return request<Loan>("/loans", {
      method: "POST",
      body: JSON.stringify(payload),
    });
  },

  decide(
    id: string,
    action: "APPROVE" | "REJECT",
    note?: string,
  ): Promise<Loan> {
    return request<Loan>(`/loans/${id}/decision`, {
      method: "POST",
      body: JSON.stringify({ action, note }),
    });
  },

  cancel(id: string): Promise<Loan> {
    return request<Loan>(`/loans/${id}/cancel`, { method: "POST" });
  },

  repay(loanId: string, installmentNumber: number): Promise<Loan> {
    return request<Loan>(
      `/loans/${loanId}/repayments/${installmentNumber}/pay`,
      { method: "POST" },
    );
  },

  emi(payload: {
    principal: string;
    annual_interest_rate: string;
    term_months: number;
  }): Promise<EmiResult> {
    return request<EmiResult>("/loans/emi-calculator", {
      method: "POST",
      body: JSON.stringify(payload),
    });
  },
};

// ---------------------------------------------------------------------------
// Analytics, audit, settings
// ---------------------------------------------------------------------------
export const analyticsApi = {
  dashboard(days = 14): Promise<DashboardSummary> {
    return request<DashboardSummary>(`/analytics/dashboard${buildQuery({ days })}`);
  },
};

export interface AuditListParams {
  page?: number;
  page_size?: number;
  action?: string;
  actor_id?: string;
  actor_role?: Role;
  target_type?: string;
  q?: string;
}

export const auditApi = {
  list(params: AuditListParams = {}): Promise<Page<AuditLog>> {
    return request<Page<AuditLog>>(`/audit-logs${buildQuery(params)}`);
  },
};

export const settingsApi = {
  get(): Promise<BankSettings> {
    return request<BankSettings>("/settings");
  },

  update(payload: Partial<BankSettings>): Promise<BankSettings> {
    return request<BankSettings>("/settings", {
      method: "PUT",
      body: JSON.stringify(payload),
    });
  },
};

// ---------------------------------------------------------------------------
// File downloads (statements)
// ---------------------------------------------------------------------------
async function downloadFile(path: string, filename: string): Promise<void> {
  const headers = new Headers();
  if (accessToken) headers.set("Authorization", `Bearer ${accessToken}`);

  const response = await fetch(`${API_BASE_URL}${API_PREFIX}${path}`, {
    headers,
    credentials: "include",
  });
  if (!response.ok) throw await toApiError(response);

  const blob = await response.blob();
  const url = URL.createObjectURL(blob);
  const link = document.createElement("a");
  link.href = url;
  link.download = filename;
  document.body.appendChild(link);
  link.click();
  link.remove();
  URL.revokeObjectURL(url);
}

// ---------------------------------------------------------------------------
// Service requests
// ---------------------------------------------------------------------------
export interface ServiceRequestListParams {
  page?: number;
  page_size?: number;
  status?: ServiceRequestStatus;
  request_type?: ServiceRequestType;
  escalated?: boolean;
  q?: string;
}

export const requestsApi = {
  list(params: ServiceRequestListParams = {}): Promise<Page<ServiceRequest>> {
    return request<Page<ServiceRequest>>(`/requests${buildQuery(params)}`);
  },

  get(id: string): Promise<ServiceRequest> {
    return request<ServiceRequest>(`/requests/${id}`);
  },

  accountAction(payload: {
    account_id: string;
    request_type: "ACCOUNT_FREEZE" | "ACCOUNT_UNFREEZE" | "ACCOUNT_CLOSURE";
    description?: string;
  }): Promise<ServiceRequest> {
    return request<ServiceRequest>("/requests/account-action", {
      method: "POST",
      body: JSON.stringify(payload),
    });
  },

  card(payload: { card_type: CardType; account_id: string }): Promise<ServiceRequest> {
    return request<ServiceRequest>("/requests/cards", {
      method: "POST",
      body: JSON.stringify(payload),
    });
  },

  cardState(cardId: string, block: boolean): Promise<ServiceRequest> {
    return request<ServiceRequest>(`/requests/cards/${cardId}/state`, {
      method: "POST",
      body: JSON.stringify({ block }),
    });
  },

  bill(payload: {
    account_id: string;
    biller_name: string;
    bill_type: BillType;
    amount: string;
  }): Promise<ServiceRequest> {
    return request<ServiceRequest>("/requests/bills", {
      method: "POST",
      body: JSON.stringify(payload),
    });
  },

  fixedDeposit(payload: {
    account_id: string;
    principal_amount: string;
    duration_months: number;
  }): Promise<ServiceRequest> {
    return request<ServiceRequest>("/requests/fixed-deposits", {
      method: "POST",
      body: JSON.stringify(payload),
    });
  },

  recurringDeposit(payload: {
    account_id: string;
    monthly_amount: string;
    duration_months: number;
  }): Promise<ServiceRequest> {
    return request<ServiceRequest>("/requests/recurring-deposits", {
      method: "POST",
      body: JSON.stringify(payload),
    });
  },

  general(payload: { description: string; account_id?: string }): Promise<ServiceRequest> {
    return request<ServiceRequest>("/requests/general", {
      method: "POST",
      body: JSON.stringify(payload),
    });
  },

  decide(
    id: string,
    action: "APPROVE" | "REJECT",
    note?: string,
  ): Promise<ServiceRequest> {
    return request<ServiceRequest>(`/requests/${id}/decision`, {
      method: "POST",
      body: JSON.stringify({ action, note }),
    });
  },

  escalate(id: string, note?: string): Promise<ServiceRequest> {
    return request<ServiceRequest>(`/requests/${id}/escalate`, {
      method: "POST",
      body: JSON.stringify({ note }),
    });
  },

  cancel(id: string): Promise<ServiceRequest> {
    return request<ServiceRequest>(`/requests/${id}/cancel`, { method: "POST" });
  },
};

export const cardsApi = {
  list(params: { page?: number; page_size?: number } = {}): Promise<Page<Card>> {
    return request<Page<Card>>(`/cards${buildQuery(params)}`);
  },

  activity(
    id: string,
    params: { page?: number; page_size?: number } = {},
  ): Promise<Page<Transaction>> {
    return request<Page<Transaction>>(`/cards/${id}/activity${buildQuery(params)}`);
  },
};

export const depositsApi = {
  fixed(params: { page?: number; page_size?: number } = {}): Promise<Page<FixedDeposit>> {
    return request<Page<FixedDeposit>>(`/deposits/fixed${buildQuery(params)}`);
  },

  recurring(
    params: { page?: number; page_size?: number } = {},
  ): Promise<Page<RecurringDeposit>> {
    return request<Page<RecurringDeposit>>(`/deposits/recurring${buildQuery(params)}`);
  },

  payInstallment(id: string): Promise<RecurringDeposit> {
    return request<RecurringDeposit>(`/deposits/recurring/${id}/installment`, {
      method: "POST",
    });
  },

  settle(): Promise<string[]> {
    return request<string[]>("/deposits/settle", { method: "POST" });
  },
};

export const billsApi = {
  list(params: { page?: number; page_size?: number } = {}): Promise<Page<BillPayment>> {
    return request<Page<BillPayment>>(`/bills${buildQuery(params)}`);
  },
};

export const beneficiariesApi = {
  list(params: { page?: number; page_size?: number } = {}): Promise<Page<Beneficiary>> {
    return request<Page<Beneficiary>>(`/beneficiaries${buildQuery(params)}`);
  },

  create(payload: {
    beneficiary_name: string;
    account_number: string;
    bank_name: string;
  }): Promise<Beneficiary> {
    return request<Beneficiary>("/beneficiaries", {
      method: "POST",
      body: JSON.stringify(payload),
    });
  },

  update(
    id: string,
    payload: { beneficiary_name?: string; bank_name?: string; status?: "ACTIVE" | "INACTIVE" },
  ): Promise<Beneficiary> {
    return request<Beneficiary>(`/beneficiaries/${id}`, {
      method: "PATCH",
      body: JSON.stringify(payload),
    });
  },

  remove(id: string): Promise<MessageResponse> {
    return request<MessageResponse>(`/beneficiaries/${id}`, { method: "DELETE" });
  },
};

export const notificationsApi = {
  list(
    params: { page?: number; page_size?: number; unread_only?: boolean } = {},
  ): Promise<Page<AppNotification>> {
    return request<Page<AppNotification>>(`/notifications${buildQuery(params)}`);
  },

  unreadCount(): Promise<{ unread: number }> {
    return request<{ unread: number }>("/notifications/unread-count");
  },

  markRead(id: string): Promise<AppNotification> {
    return request<AppNotification>(`/notifications/${id}/read`, { method: "POST" });
  },

  markAllRead(): Promise<MessageResponse> {
    return request<MessageResponse>("/notifications/read-all", { method: "POST" });
  },
};

export const kycApi = {
  requirements(): Promise<KycRequirements> {
    return request<KycRequirements>("/kyc/requirements");
  },

  myApplication(): Promise<KycApplication | null> {
    return request<KycApplication | null>("/kyc/application");
  },

  saveDetails(payload: KycApplicationDetails): Promise<KycApplication> {
    return request<KycApplication>("/kyc/application", {
      method: "PUT",
      body: JSON.stringify(payload),
    });
  },

  uploadDocument(payload: {
    document_type: KycDocumentType;
    document_number?: string;
    file: File;
  }): Promise<KycDocument> {
    const form = new FormData();
    form.set("document_type", payload.document_type);
    if (payload.document_number) form.set("document_number", payload.document_number);
    form.set("file", payload.file);
    return request<KycDocument>("/kyc/documents", { method: "POST", body: form });
  },

  deleteDocument(id: string): Promise<MessageResponse> {
    return request<MessageResponse>(`/kyc/documents/${id}`, { method: "DELETE" });
  },

  documentFile(id: string): Promise<Blob> {
    return requestBlob(`/kyc/documents/${id}/file`);
  },

  submitApplication(payload: {
    declaration_accepted: boolean;
    declaration_name: string;
  }): Promise<KycApplication> {
    return request<KycApplication>("/kyc/application/submit", {
      method: "POST",
      body: JSON.stringify(payload),
    });
  },

  applications(
    params: {
      page?: number;
      page_size?: number;
      status?: KycApplicationStatus;
      q?: string;
    } = {},
  ): Promise<Page<KycApplication>> {
    return request<Page<KycApplication>>(`/kyc/applications${buildQuery(params)}`);
  },

  decideApplication(
    id: string,
    status: "VERIFIED" | "REJECTED",
    note?: string,
  ): Promise<KycApplication> {
    return request<KycApplication>(`/kyc/applications/${id}/decision`, {
      method: "POST",
      body: JSON.stringify({ status, note }),
    });
  },
};

export const reportsApi = {
  summary(days = 30): Promise<ReportSummary> {
    return request<ReportSummary>(`/reports/summary${buildQuery({ days })}`);
  },
};

export const branchesApi = {
  list(params: { page?: number; page_size?: number } = {}): Promise<Page<Branch>> {
    return request<Page<Branch>>(`/branches${buildQuery(params)}`);
  },

  create(payload: {
    branch_name: string;
    branch_code: string;
    address?: string | null;
  }): Promise<Branch> {
    return request<Branch>("/branches", {
      method: "POST",
      body: JSON.stringify(payload),
    });
  },

  update(
    id: string,
    payload: { branch_name?: string; address?: string | null; status?: "ACTIVE" | "INACTIVE" },
  ): Promise<Branch> {
    return request<Branch>(`/branches/${id}`, {
      method: "PATCH",
      body: JSON.stringify(payload),
    });
  },
};

export const limitsApi = {
  list(params: { page?: number; page_size?: number } = {}): Promise<Page<ApprovalLimit>> {
    return request<Page<ApprovalLimit>>(`/approval-limits${buildQuery(params)}`);
  },

  create(payload: {
    role: Role;
    request_type: ServiceRequestType;
    minimum_amount?: string;
    maximum_amount: string;
    branch_id?: string | null;
    is_active?: boolean;
  }): Promise<ApprovalLimit> {
    return request<ApprovalLimit>("/approval-limits", {
      method: "POST",
      body: JSON.stringify(payload),
    });
  },

  update(
    id: string,
    payload: { minimum_amount?: string; maximum_amount?: string; is_active?: boolean },
  ): Promise<ApprovalLimit> {
    return request<ApprovalLimit>(`/approval-limits/${id}`, {
      method: "PATCH",
      body: JSON.stringify(payload),
    });
  },
};

export const scheduledApi = {
  list(params: { page?: number; page_size?: number } = {}): Promise<Page<ScheduledTransfer>> {
    return request<Page<ScheduledTransfer>>(`/scheduled-transfers${buildQuery(params)}`);
  },

  create(payload: {
    sender_account_id: string;
    receiver_account_id: string;
    amount: string;
    scheduled_at: string;
    frequency: ScheduleFrequency;
    description?: string;
  }): Promise<ScheduledTransfer> {
    return request<ScheduledTransfer>("/scheduled-transfers", {
      method: "POST",
      body: JSON.stringify(payload),
    });
  },

  cancel(id: string): Promise<ScheduledTransfer> {
    return request<ScheduledTransfer>(`/scheduled-transfers/${id}/cancel`, {
      method: "POST",
    });
  },

  run(): Promise<string[]> {
    return request<string[]>("/scheduled-transfers/run", { method: "POST" });
  },
};

export const statementApi = {
  download(
    accountId: string,
    params: { date_from?: string; date_to?: string; format?: "pdf" | "csv" } = {},
  ): Promise<void> {
    const format = params.format ?? "pdf";
    return downloadFile(
      `/accounts/${accountId}/statement${buildQuery({ ...params, format })}`,
      `statement-${accountId.slice(0, 8)}.${format}`,
    );
  },
};

export { API_BASE_URL };
