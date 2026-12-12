import { useEffect, useMemo, useState } from "react";
import { keepPreviousData, useQuery, useQueryClient } from "@tanstack/react-query";
import type { ColumnDef } from "@tanstack/react-table";
import { zodResolver } from "@hookform/resolvers/zod";
import {
  Banknote,
  Calculator,
  CheckCircle2,
  FileText,
  RefreshCw,
  ShieldCheck,
  Wallet,
  XCircle,
} from "lucide-react";
import { useForm } from "react-hook-form";
import { z } from "zod";

import { ReasonDialog } from "@/components/confirm-reason-dialog";
import { DataTable } from "@/components/data-table";
import { PageHeader } from "@/components/page-header";
import { StatusBadge } from "@/components/status-badge";
import { Alert } from "@/components/ui/alert";
import { Button } from "@/components/ui/button";
import { Dialog } from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Select } from "@/components/ui/select";
import { Textarea } from "@/components/ui/textarea";
import { useAuth } from "@/contexts/AuthContext";
import { useToast } from "@/contexts/ToastContext";
import {
  accountsApi,
  ApiError,
  describeApiError,
  loansApi,
} from "@/lib/api";
import type { EmiResult, Loan, LoanStatus, Role } from "@/lib/types";
import {
  formatDate,
  formatDateTime,
  formatMoney,
  percentFromRate,
} from "@/lib/utils";

const PAGE_SIZE = 20;

/** Pending status -> the role that must approve next. */
const STAGE_ROLE: Partial<Record<LoanStatus, Role>> = {
  SUBMITTED: "STAFF",
  STAFF_APPROVED: "MANAGER",
};

const STAGE_LABEL: Partial<Record<LoanStatus, string>> = {
  SUBMITTED: "Staff review",
  STAFF_APPROVED: "Manager final approval",
  MANAGER_APPROVED: "Awaiting administrator review",
};

const ROLE_STAGE: Partial<Record<Role, LoanStatus>> = {
  STAFF: "SUBMITTED",
  MANAGER: "STAFF_APPROVED",
};

/** Statuses still waiting for a decision, including the old admin stage. */
const PENDING_STATUSES: LoanStatus[] = [
  "SUBMITTED",
  "STAFF_APPROVED",
  "MANAGER_APPROVED",
];

const FILTER_OPTIONS: Array<{ value: "" | LoanStatus; label: string }> = [
  { value: "", label: "All statuses" },
  { value: "SUBMITTED", label: "Awaiting staff" },
  { value: "STAFF_APPROVED", label: "Awaiting manager" },
  { value: "MANAGER_APPROVED", label: "Manager approved (legacy)" },
  { value: "APPROVED", label: "Approved" },
  { value: "REJECTED", label: "Rejected" },
  { value: "CANCELLED", label: "Cancelled" },
];

function canApprove(userRole: Role | undefined, loan: Loan): boolean {
  if (!userRole) return false;
  const required = STAGE_ROLE[loan.status];
  return Boolean(required) && userRole === required;
}

function canReject(userRole: Role | undefined, loan: Loan): boolean {
  if (!userRole) return false;
  if (userRole === "ADMIN") return PENDING_STATUSES.includes(loan.status);
  return userRole === STAGE_ROLE[loan.status];
}

// ---------------------------------------------------------------------------
// Apply dialog
// ---------------------------------------------------------------------------
const applySchema = z.object({
  account_id: z.string().min(1, "Choose the account that receives the funds."),
  amount: z
    .string()
    .min(1, "Enter the requested amount.")
    .refine((value) => {
      const amount = Number(value);
      return Number.isFinite(amount) && amount >= 100 && amount <= 1_000_000;
    }, "Enter an amount between 100 and 1,000,000."),
  term_months: z.enum(["6", "12", "24", "36", "60", "120"]),
  purpose: z
    .string()
    .min(5, "Describe the purpose in at least 5 characters.")
    .max(255, "Keep the purpose under 255 characters."),
});

type ApplyValues = z.infer<typeof applySchema>;

function ApplyLoanDialog({
  open,
  onOpenChange,
  accounts,
}: {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  accounts: LoanAccountOption[];
}) {
  const { toast } = useToast();
  const queryClient = useQueryClient();
  const [apiError, setApiError] = useState<string | null>(null);

  const {
    register,
    handleSubmit,
    reset,
    setValue,
    watch,
    formState: { errors, isSubmitting },
  } = useForm<ApplyValues>({
    resolver: zodResolver(applySchema),
    defaultValues: {
      account_id: "",
      amount: "",
      term_months: "12",
      purpose: "",
    },
  });

  const accountId = watch("account_id");

  useEffect(() => {
    if (!open) return;
    setApiError(null);
    reset({
      account_id: "",
      amount: "",
      term_months: "12",
      purpose: "",
    });
  }, [open, reset]);

  useEffect(() => {
    if (!open || accountId || accounts.length === 0) return;
    setValue("account_id", accounts[0].id);
  }, [open, accountId, accounts, setValue]);

  async function onSubmit(values: ApplyValues) {
    setApiError(null);
    try {
      const loan = await loansApi.apply({
        account_id: values.account_id,
        amount: values.amount,
        term_months: Number(values.term_months),
        purpose: values.purpose.trim(),
      });
      toast({
        title: "Application submitted",
        description: `${loan.reference_id} is now with staff for review.`,
        variant: "success",
      });
      await Promise.all([
        queryClient.invalidateQueries({ queryKey: ["loans"] }),
        queryClient.invalidateQueries({ queryKey: ["dashboard"] }),
        queryClient.invalidateQueries({ queryKey: ["audit"] }),
      ]);
      onOpenChange(false);
    } catch (caught) {
      setApiError(
        caught instanceof ApiError
          ? describeApiError(caught)
          : "The application could not be submitted.",
      );
    }
  }

  return (
    <Dialog
      open={open}
      onOpenChange={onOpenChange}
      title="Apply for a loan"
      description="Applications move through staff review, then manager final approval. The principal is disbursed when the manager approves."
      footer={
        <>
          <Button
            type="button"
            variant="outline"
            onClick={() => onOpenChange(false)}
            disabled={isSubmitting}
          >
            Cancel
          </Button>
          <Button
            type="submit"
            form="loan-apply-form"
            loading={isSubmitting}
            disabled={accounts.length === 0}
          >
            <FileText aria-hidden="true" className="size-4" />
            {isSubmitting ? "Submitting…" : "Submit application"}
          </Button>
        </>
      }
    >
      <form
        id="loan-apply-form"
        onSubmit={handleSubmit(onSubmit)}
        noValidate
        className="flex flex-col gap-space-7"
      >
        {apiError ? (
          <Alert variant="error" title="Application not submitted">
            {apiError}
          </Alert>
        ) : null}

        <div className="flex flex-col gap-space-4">
          <Label htmlFor="loan-account">Disbursement account</Label>
          <Select
            id="loan-account"
            aria-invalid={Boolean(errors.account_id) || undefined}
            {...register("account_id")}
            disabled={accounts.length === 0}
          >
            {accounts.length === 0 ? (
              <option value="">No active accounts available</option>
            ) : null}
            {accounts.map((account) => (
              <option key={account.id} value={account.id}>
                {account.account_number} · {formatMoney(account.balance)}
              </option>
            ))}
          </Select>
          {errors.account_id ? (
            <p className="text-xs text-destructive">{errors.account_id.message}</p>
          ) : (
            <p className="text-xs text-ink-tertiary">
              The approved principal is credited to this account.
            </p>
          )}
        </div>

        <div className="grid gap-space-6 sm:grid-cols-2">
          <div className="flex flex-col gap-space-4">
            <Label htmlFor="loan-amount">Amount (USD)</Label>
            <Input
              id="loan-amount"
              inputMode="decimal"
              autoComplete="off"
              placeholder="5000.00"
              aria-invalid={Boolean(errors.amount) || undefined}
              {...register("amount")}
            />
            {errors.amount ? (
              <p className="text-xs text-destructive">{errors.amount.message}</p>
            ) : (
              <p className="text-xs text-ink-tertiary">Between 100 and 1,000,000.</p>
            )}
          </div>

          <div className="flex flex-col gap-space-4">
            <Label htmlFor="loan-term">Term</Label>
            <Select id="loan-term" {...register("term_months")}>
              <option value="6">6 months</option>
              <option value="12">12 months</option>
              <option value="24">24 months</option>
              <option value="36">36 months</option>
              <option value="60">60 months</option>
              <option value="120">120 months</option>
            </Select>
            {errors.term_months ? (
              <p className="text-xs text-destructive">{errors.term_months.message}</p>
            ) : null}
          </div>
        </div>

        <div className="flex flex-col gap-space-4">
          <Label htmlFor="loan-purpose">Purpose</Label>
          <Textarea
            id="loan-purpose"
            rows={3}
            maxLength={255}
            placeholder="Home renovation, equipment purchase, tuition…"
            aria-invalid={Boolean(errors.purpose) || undefined}
            {...register("purpose")}
          />
          {errors.purpose ? (
            <p className="text-xs text-destructive">{errors.purpose.message}</p>
          ) : (
            <p className="text-xs text-ink-tertiary">
              The bank snapshots its current annual rate when you apply, so the exact
              monthly payment appears on your application.
            </p>
          )}
        </div>
      </form>
    </Dialog>
  );
}

interface LoanAccountOption {
  id: string;
  account_number: string;
  balance: string;
}

// ---------------------------------------------------------------------------
// Row actions
// ---------------------------------------------------------------------------
function LoanActions({
  loan,
  onOpenDetails,
}: {
  loan: Loan;
  onOpenDetails: (loan: Loan) => void;
}) {
  const { user } = useAuth();
  const { toast } = useToast();
  const queryClient = useQueryClient();
  const [approving, setApproving] = useState(false);
  const [cancelling, setCancelling] = useState(false);
  const [rejectOpen, setRejectOpen] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const isConsumer = user?.role === "CONSUMER";
  const isAdmin = user?.role === "ADMIN";
  const decidable = canApprove(user?.role, loan);
  const rejectable = canReject(user?.role, loan);
  const cancellable = isConsumer && loan.status === "SUBMITTED";

  async function invalidate() {
    await Promise.all([
      queryClient.invalidateQueries({ queryKey: ["loans"] }),
      queryClient.invalidateQueries({ queryKey: ["accounts"] }),
      queryClient.invalidateQueries({ queryKey: ["transactions"] }),
      queryClient.invalidateQueries({ queryKey: ["dashboard"] }),
      queryClient.invalidateQueries({ queryKey: ["audit"] }),
    ]);
  }

  async function approve() {
    setApproving(true);
    setError(null);
    try {
      const updated = await loansApi.decide(loan.id, "APPROVE");
      toast({
        title: updated.status === "APPROVED" ? "Loan approved" : "Stage approved",
        description:
          updated.status === "APPROVED"
            ? `${loan.reference_id} was approved and the principal credited.`
            : `${loan.reference_id} moved to ${STAGE_LABEL[updated.status]?.toLowerCase() ?? "the next stage"}.`,
        variant: "success",
      });
      await invalidate();
    } catch (caught) {
      setError(caught instanceof ApiError ? describeApiError(caught) : "Approval failed.");
    } finally {
      setApproving(false);
    }
  }

  async function reject(reason: string) {
    await loansApi.decide(loan.id, "REJECT", reason);
    toast({
      title: "Application rejected",
      description: `${loan.reference_id} was closed and no funds were moved.`,
      variant: "warning",
    });
    await invalidate();
  }

  async function cancel() {
    setCancelling(true);
    setError(null);
    try {
      await loansApi.cancel(loan.id);
      toast({
        title: "Application withdrawn",
        description: `${loan.reference_id} was cancelled before review.`,
        variant: "warning",
      });
      await invalidate();
    } catch (caught) {
      setError(
        caught instanceof ApiError ? describeApiError(caught) : "Cancellation failed.",
      );
    } finally {
      setCancelling(false);
    }
  }

  return (
    <div className="flex flex-col items-end gap-space-3">
      {error ? <span className="text-xs text-destructive">{error}</span> : null}
      <div className="flex flex-wrap items-center justify-end gap-space-3">
        <Button
          size="sm"
          variant="ghost"
          onClick={() => onOpenDetails(loan)}
          aria-label={`View details for ${loan.reference_id}`}
        >
          Details
        </Button>
        {decidable ? (
          <Button
            size="sm"
            variant="success"
            onClick={approve}
            loading={approving}
            aria-label={`Approve ${loan.reference_id}`}
          >
            <CheckCircle2 aria-hidden="true" className="size-3.5" />
            {loan.status === "STAFF_APPROVED" ? "Approve & disburse" : "Approve"}
          </Button>
        ) : null}
        {rejectable ? (
          <Button
            size="sm"
            variant="outline"
            onClick={() => setRejectOpen(true)}
            aria-label={`${isAdmin ? "Decline" : "Reject"} ${loan.reference_id}`}
          >
            <XCircle aria-hidden="true" className="size-3.5" />
            {isAdmin ? "Decline" : "Reject"}
          </Button>
        ) : null}
        {cancellable ? (
          <Button
            size="sm"
            variant="outline"
            onClick={cancel}
            loading={cancelling}
            aria-label={`Cancel ${loan.reference_id}`}
          >
            Cancel
          </Button>
        ) : null}
      </div>
      <ReasonDialog
        open={rejectOpen}
        onOpenChange={setRejectOpen}
        title={
          isAdmin ? "Decline this loan application" : "Reject this loan application"
        }
        description={`Reference ${loan.reference_id} will be closed. No funds will be disbursed.`}
        confirmLabel={isAdmin ? "Decline application" : "Reject application"}
        placeholder="Explain why this application is being rejected…"
        tone="danger"
        onSubmit={reject}
      />
    </div>
  );
}

// ---------------------------------------------------------------------------
// Details dialog
// ---------------------------------------------------------------------------
function ChainRow({
  stage,
  decider,
  decidedAt,
  note,
  pendingLabel,
}: {
  stage: string;
  decider: string | null;
  decidedAt: string | null;
  note: string | null;
  pendingLabel: string;
}) {
  return (
    <li className="flex flex-col gap-space-2 border-l border-border pl-space-6">
      <div className="flex flex-wrap items-center justify-between gap-space-3">
        <span className="text-sm font-medium text-ink-secondary">{stage}</span>
        <span className="text-xs text-ink-tertiary">
          {decidedAt ? formatDateTime(decidedAt) : pendingLabel}
        </span>
      </div>
      <span className="text-xs text-ink-tertiary">
        {decider ?? (decidedAt ? "—" : "Awaiting decision")}
      </span>
      {note ? <p className="text-xs leading-relaxed text-ink-tertiary">{note}</p> : null}
    </li>
  );
}

function RepaymentPanel({
  loan,
  canPay,
  onUpdated,
}: {
  loan: Loan;
  canPay: boolean;
  onUpdated: (loan: Loan) => void;
}) {
  const { toast } = useToast();
  const queryClient = useQueryClient();
  const [busy, setBusy] = useState<number | null>(null);
  const [error, setError] = useState<string | null>(null);

  if (loan.repayments.length === 0) return null;

  async function pay(installmentNumber: number) {
    setBusy(installmentNumber);
    setError(null);
    try {
      const updated = await loansApi.repay(loan.id, installmentNumber);
      onUpdated(updated);
      toast({
        title: "Installment paid",
        description: `Installment ${installmentNumber} was settled from the disbursement account.`,
        variant: "success",
      });
      await Promise.all([
        queryClient.invalidateQueries({ queryKey: ["loans"] }),
        queryClient.invalidateQueries({ queryKey: ["accounts"] }),
        queryClient.invalidateQueries({ queryKey: ["transactions"] }),
      ]);
    } catch (caught) {
      setError(caught instanceof ApiError ? describeApiError(caught) : "Payment failed.");
    } finally {
      setBusy(null);
    }
  }

  return (
    <div className="flex flex-col gap-space-5">
      <div className="flex flex-wrap items-center justify-between gap-space-4">
        <h3 className="text-sm font-semibold text-ink-secondary">Repayment schedule</h3>
        <span className="text-xs text-ink-tertiary">
          Outstanding principal {formatMoney(loan.outstanding_amount)}
        </span>
      </div>
      {error ? <p className="text-xs text-destructive">{error}</p> : null}
      <ol className="flex max-h-80 flex-col gap-space-3 overflow-y-auto pr-space-3">
        {loan.repayments.map((installment) => (
          <li
            key={installment.id}
            className="flex flex-wrap items-center justify-between gap-space-4 rounded-md border border-border bg-surface-muted p-space-6"
          >
            <div className="flex flex-col gap-space-2">
              <span className="text-sm text-ink-secondary">
                #{installment.installment_number} · {formatMoney(installment.amount)}
              </span>
              <span className="text-xs text-ink-tertiary">
                Due {formatDate(installment.due_date)} · principal{" "}
                {formatMoney(installment.principal_portion)}
              </span>
            </div>
            <div className="flex items-center gap-space-4">
              <StatusBadge value={installment.status} />
              {canPay && installment.status === "PENDING" ? (
                <Button
                  size="sm"
                  variant="outline"
                  onClick={() => pay(installment.installment_number)}
                  loading={busy === installment.installment_number}
                >
                  <Wallet aria-hidden="true" className="size-3.5" />
                  Pay
                </Button>
              ) : null}
            </div>
          </li>
        ))}
      </ol>
    </div>
  );
}

function EmiCalculatorDialog({
  open,
  onOpenChange,
}: {
  open: boolean;
  onOpenChange: (open: boolean) => void;
}) {
  const [principal, setPrincipal] = useState("10000");
  const [rate, setRate] = useState("12");
  const [term, setTerm] = useState("12");
  const [result, setResult] = useState<EmiResult | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  async function calculate() {
    setBusy(true);
    setError(null);
    try {
      const computed = await loansApi.emi({
        principal,
        annual_interest_rate: (Number(rate) / 100).toFixed(4),
        term_months: Number(term),
      });
      setResult(computed);
    } catch (caught) {
      setError(caught instanceof ApiError ? describeApiError(caught) : "Calculation failed.");
    } finally {
      setBusy(false);
    }
  }

  return (
    <Dialog
      open={open}
      onOpenChange={onOpenChange}
      title="EMI calculator"
      description="Uses the same amortization as the loan service, so the quote matches the application."
      size="sm"
      footer={
        <>
          <Button variant="outline" onClick={() => onOpenChange(false)} disabled={busy}>
            Close
          </Button>
          <Button onClick={calculate} loading={busy}>
            <Calculator aria-hidden="true" className="size-4" />
            Calculate
          </Button>
        </>
      }
    >
      <div className="flex flex-col gap-space-7">
        {error ? (
          <Alert variant="error" title="Calculation failed">
            {error}
          </Alert>
        ) : null}
        <div className="grid gap-space-6 sm:grid-cols-3">
          <div className="flex flex-col gap-space-4">
            <Label htmlFor="emi-principal">Principal</Label>
            <Input
              id="emi-principal"
              inputMode="decimal"
              value={principal}
              onChange={(event) => setPrincipal(event.target.value)}
            />
          </div>
          <div className="flex flex-col gap-space-4">
            <Label htmlFor="emi-rate">APR %</Label>
            <Input
              id="emi-rate"
              inputMode="decimal"
              value={rate}
              onChange={(event) => setRate(event.target.value)}
            />
          </div>
          <div className="flex flex-col gap-space-4">
            <Label htmlFor="emi-term">Months</Label>
            <Input
              id="emi-term"
              inputMode="numeric"
              value={term}
              onChange={(event) => setTerm(event.target.value)}
            />
          </div>
        </div>

        {result ? (
          <dl className="grid gap-space-6 sm:grid-cols-3">
            <div className="flex flex-col gap-space-2">
              <dt className="text-xs uppercase tracking-[0.12em] text-ink-tertiary">Monthly</dt>
              <dd className="text-lg font-semibold text-ink-secondary">
                {formatMoney(result.monthly_payment)}
              </dd>
            </div>
            <div className="flex flex-col gap-space-2">
              <dt className="text-xs uppercase tracking-[0.12em] text-ink-tertiary">Interest</dt>
              <dd className="text-lg font-semibold text-ink-secondary">
                {formatMoney(result.total_interest)}
              </dd>
            </div>
            <div className="flex flex-col gap-space-2">
              <dt className="text-xs uppercase tracking-[0.12em] text-ink-tertiary">Total</dt>
              <dd className="text-lg font-semibold text-ink-secondary">
                {formatMoney(result.total_payable)}
              </dd>
            </div>
          </dl>
        ) : null}
      </div>
    </Dialog>
  );
}

function LoanDetailsDialog({
  loan,
  onOpenChange,
  onUpdated,
  canRepay,
}: {
  loan: Loan | null;
  onOpenChange: (open: boolean) => void;
  onUpdated: (loan: Loan) => void;
  canRepay: boolean;
}) {
  if (!loan) return null;

  return (
    <Dialog
      open={Boolean(loan)}
      onOpenChange={onOpenChange}
      title={`Loan ${loan.reference_id}`}
      description={`Submitted ${formatDate(loan.created_at)} by ${loan.user?.full_name ?? "the applicant"}.`}
      size="lg"
      footer={
        <Button type="button" variant="outline" onClick={() => onOpenChange(false)}>
          Close
        </Button>
      }
    >
      <div className="flex flex-col gap-space-8">
        <div className="flex flex-wrap items-center gap-space-6">
          <StatusBadge value={loan.status} />
          {STAGE_LABEL[loan.status] ? (
            <span className="text-xs text-ink-tertiary">
              Next: {STAGE_LABEL[loan.status]}
            </span>
          ) : null}
        </div>

        <dl className="grid gap-space-6 sm:grid-cols-2">
          <div className="flex flex-col gap-space-2">
            <dt className="text-xs uppercase tracking-[0.12em] text-ink-tertiary">
              Principal
            </dt>
            <dd className="text-lg font-semibold text-ink-secondary">
              {formatMoney(loan.amount)}
            </dd>
          </div>
          <div className="flex flex-col gap-space-2">
            <dt className="text-xs uppercase tracking-[0.12em] text-ink-tertiary">
              Monthly payment
            </dt>
            <dd className="text-lg font-semibold text-ink-secondary">
              {formatMoney(loan.monthly_payment)}
            </dd>
          </div>
          <div className="flex flex-col gap-space-2">
            <dt className="text-xs uppercase tracking-[0.12em] text-ink-tertiary">
              Outstanding principal
            </dt>
            <dd className="text-lg font-semibold text-ink-secondary">
              {formatMoney(loan.outstanding_amount)}
            </dd>
          </div>
          <div className="flex flex-col gap-space-2">
            <dt className="text-xs uppercase tracking-[0.12em] text-ink-tertiary">
              Term & rate
            </dt>
            <dd className="text-sm text-ink-secondary">
              {loan.term_months} months · {percentFromRate(loan.annual_interest_rate)}% APR
            </dd>
          </div>
          <div className="flex flex-col gap-space-2">
            <dt className="text-xs uppercase tracking-[0.12em] text-ink-tertiary">
              Disbursement account
            </dt>
            <dd className="font-mono text-xs text-ink-secondary">
              {loan.account?.account_number ?? "—"}
            </dd>
          </div>
          <div className="flex flex-col gap-space-2 sm:col-span-2">
            <dt className="text-xs uppercase tracking-[0.12em] text-ink-tertiary">Purpose</dt>
            <dd className="text-sm leading-relaxed text-ink-secondary">{loan.purpose}</dd>
          </div>
        </dl>

        <div className="flex flex-col gap-space-5">
          <h3 className="text-sm font-semibold text-ink-secondary">Review trail</h3>
          <ol className="flex flex-col gap-space-6">
            <ChainRow
              stage="Application submitted"
              decider={loan.user?.full_name ?? null}
              decidedAt={loan.created_at}
              note={null}
              pendingLabel=""
            />
            <ChainRow
              stage="Staff review"
              decider={loan.staff_approved_by?.full_name ?? null}
              decidedAt={loan.staff_decided_at}
              note={loan.staff_note}
              pendingLabel={
                loan.status === "SUBMITTED" ? "Awaiting staff" : "Not reached"
              }
            />
            <ChainRow
              stage="Manager final approval"
              decider={loan.manager_approved_by?.full_name ?? null}
              decidedAt={loan.manager_decided_at}
              note={loan.manager_note}
              pendingLabel={
                loan.status === "SUBMITTED"
                  ? "Awaiting staff"
                  : loan.status === "MANAGER_APPROVED"
                    ? "Approved by an older flow"
                    : "Awaiting manager"
              }
            />
          </ol>
        </div>

        {loan.rejected_at ? (
          <Alert variant="error" title="Rejected">
            <p>
              {loan.rejected_by?.full_name ?? "A reviewer"} rejected this application on{" "}
              {formatDateTime(loan.rejected_at)}.
            </p>
            {loan.rejection_reason ? <p>{loan.rejection_reason}</p> : null}
          </Alert>
        ) : null}

        {loan.disbursed_at ? (
          <p className="text-xs text-ink-tertiary">
            Principal disbursed {formatDateTime(loan.disbursed_at)}.
          </p>
        ) : null}

        <RepaymentPanel loan={loan} canPay={canRepay} onUpdated={onUpdated} />
      </div>
    </Dialog>
  );
}

// ---------------------------------------------------------------------------
// Page
// ---------------------------------------------------------------------------
export default function LoansPage() {
  const { user } = useAuth();
  const [page, setPage] = useState(1);
  const [statusFilter, setStatusFilter] = useState<"" | LoanStatus>("");
  const [applyOpen, setApplyOpen] = useState(false);
  const [emiOpen, setEmiOpen] = useState(false);
  const [detailLoan, setDetailLoan] = useState<Loan | null>(null);

  const isConsumer = user?.role === "CONSUMER";
  const isAdmin = user?.role === "ADMIN";
  const myStage = user ? ROLE_STAGE[user.role] : undefined;

  const loansQuery = useQuery({
    queryKey: ["loans", page, statusFilter],
    queryFn: () =>
      loansApi.list({
        page,
        page_size: PAGE_SIZE,
        status: statusFilter || undefined,
      }),
    placeholderData: keepPreviousData,
    refetchInterval: 30_000,
  });

  const queueQuery = useQuery({
    queryKey: ["loans", "queue", myStage],
    queryFn: () => loansApi.list({ page: 1, page_size: 1, status: myStage }),
    enabled: Boolean(myStage),
    refetchInterval: 30_000,
  });

  const accountsQuery = useQuery({
    queryKey: ["accounts", "loan-options"],
    queryFn: () => accountsApi.list({ page_size: 100, status: "ACTIVE" }),
    enabled: isConsumer && applyOpen,
  });

  const loanAccounts = useMemo<LoanAccountOption[]>(() => {
    if (!user) return [];
    return (accountsQuery.data?.items ?? [])
      .filter((account) => account.user_id === user.id)
      .map((account) => ({
        id: account.id,
        account_number: account.account_number,
        balance: account.balance,
      }));
  }, [accountsQuery.data, user]);

  const columns = useMemo<ColumnDef<Loan, unknown>[]>(
    () => [
      {
        accessorKey: "reference_id",
        header: "Application",
        cell: ({ row }) => (
          <button
            type="button"
            onClick={() => setDetailLoan(row.original)}
            className="flex flex-col gap-space-2 rounded-sm text-left transition-colors duration-fast hover:text-brand-accent focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
          >
            <span className="font-mono text-xs tracking-wide text-ink-secondary">
              {row.original.reference_id}
            </span>
            <span className="text-xs text-ink-tertiary">
              {formatDateTime(row.original.created_at)}
            </span>
          </button>
        ),
      },
      {
        id: "applicant",
        header: "Applicant",
        accessorFn: (row) => row.user?.full_name ?? "",
        cell: ({ row }) => (
          <div className="flex flex-col gap-space-2">
            <span className="text-sm text-ink-secondary">
              {row.original.user?.full_name ?? "—"}
            </span>
            <span className="text-xs text-ink-tertiary">
              {row.original.user?.email ?? ""}
            </span>
          </div>
        ),
      },
      {
        accessorKey: "amount",
        header: "Amount",
        cell: ({ row }) => (
          <div className="flex flex-col gap-space-2">
            <span className="font-semibold text-ink-secondary">
              {formatMoney(row.original.amount)}
            </span>
            <span className="text-xs text-ink-tertiary">
              {formatMoney(row.original.monthly_payment)}/mo · {row.original.term_months} mo
            </span>
          </div>
        ),
      },
      {
        accessorKey: "status",
        header: "Status",
        cell: ({ row }) => (
          <div className="flex flex-col items-start gap-space-2">
            <StatusBadge value={row.original.status} />
            {STAGE_LABEL[row.original.status] ? (
              <span className="text-xs text-ink-tertiary">
                {STAGE_LABEL[row.original.status]}
              </span>
            ) : null}
          </div>
        ),
      },
      {
        id: "actions",
        header: "Decision",
        enableSorting: false,
        cell: ({ row }) => (
          <LoanActions loan={row.original} onOpenDetails={setDetailLoan} />
        ),
      },
    ],
    [],
  );

  const result = loansQuery.data;
  const awaiting = queueQuery.data?.total ?? 0;
  const kycVerified = user?.kyc_status === "VERIFIED";

  return (
    <div className="flex flex-col gap-8">
      <PageHeader
        eyebrow="Credit"
        title="Loans"
        description={
          isConsumer
            ? "Apply for a loan against verified KYC and track every review stage. Staff review the request, then a manager approves it and the principal is disbursed."
            : isAdmin
              ? "See every loan application, decision and disbursement. You can decline any application that is still under review. Administrators do not approve loans."
              : "Review consumer loan applications in sequence: staff verify the request, then a manager gives final approval and disburses the principal."
        }
        actions={
          <div className="flex flex-wrap items-center gap-space-4">
            <Button
              variant="outline"
              size="sm"
              onClick={() => loansQuery.refetch()}
              loading={loansQuery.isFetching}
            >
              <RefreshCw aria-hidden="true" className="size-4" />
              Refresh
            </Button>
            <Button variant="outline" size="sm" onClick={() => setEmiOpen(true)}>
              <Calculator aria-hidden="true" className="size-4" />
              EMI calculator
            </Button>
            {isConsumer ? (
              <Button
                size="sm"
                onClick={() => setApplyOpen(true)}
                disabled={!kycVerified}
                title={
                  kycVerified
                    ? undefined
                    : "Complete KYC verification before applying for a loan."
                }
              >
                <Banknote aria-hidden="true" className="size-4" />
                Apply for a loan
              </Button>
            ) : null}
          </div>
        }
      />

      {isConsumer && !kycVerified ? (
        <Alert variant="warning" title="KYC verification required">
          A branch must verify your identity before you can apply for a loan. Visit a
          branch with a government-issued ID to complete KYC.
        </Alert>
      ) : null}

      <div className="flex flex-wrap items-center gap-space-8 rounded-lg border border-border bg-card p-space-8">
        <span className="inline-flex size-10 items-center justify-center rounded-md bg-brand-accent/10 text-brand-accent">
          {isConsumer ? (
            <Banknote aria-hidden="true" className="size-5" />
          ) : (
            <ShieldCheck aria-hidden="true" className="size-5" />
          )}
        </span>
        <div className="flex flex-col gap-space-2">
          <p className="text-xs uppercase tracking-[0.12em] text-ink-tertiary">
            {isConsumer
              ? "Your applications"
              : isAdmin
                ? "Applications on file"
                : "Awaiting your decision"}
          </p>
          <p className="text-4xl font-semibold tracking-tight text-ink-secondary">
            {isConsumer || isAdmin ? (result?.total ?? 0) : awaiting}
          </p>
        </div>
        <p className="max-w-xl text-xs leading-relaxed text-ink-tertiary">
          {isConsumer
            ? "One application may be under review at a time. You can withdraw an application only before staff begin their review. The manager's final approval credits the principal through the ledger."
            : isAdmin
              ? "You see every application, transaction and audit entry. Declining closes an application and records the reason in the audit log. Administrators cannot approve loans or move money here. The list refreshes every 30 seconds."
              : "Staff approval sends the application to a manager. Only the manager's final approval moves money. Rejecting closes the application and records the reason in the audit log. The queue refreshes every 30 seconds."}
        </p>
      </div>

      <div className="flex flex-wrap items-end gap-space-6">
        <div className="flex w-full max-w-xs flex-col gap-space-3">
          <Label htmlFor="loan-status-filter">Status</Label>
          <Select
            id="loan-status-filter"
            value={statusFilter}
            onChange={(event) => {
              setStatusFilter(event.target.value as "" | LoanStatus);
              setPage(1);
            }}
          >
            {FILTER_OPTIONS.map((option) => (
              <option key={option.value || "all"} value={option.value}>
                {option.label}
              </option>
            ))}
          </Select>
        </div>
      </div>

      {loansQuery.isError ? (
        <Alert variant="error" title="Loans unavailable">
          The loan list could not be loaded. Refresh the page to try again.
        </Alert>
      ) : (
        <DataTable
          columns={columns}
          data={result?.items ?? []}
          caption="Loan applications"
          isLoading={loansQuery.isLoading}
          emptyTitle={isConsumer ? "No applications yet" : "Queue is clear"}
          emptyDescription={
            isConsumer
              ? "Apply for a loan to see its review progress here."
              : "There are no loan applications matching this filter."
          }
          pagination={
            result
              ? {
                  page: result.page,
                  pages: result.pages,
                  total: result.total,
                  pageSize: result.page_size,
                  onPageChange: setPage,
                }
              : undefined
          }
        />
      )}

      {isConsumer ? (
        <ApplyLoanDialog
          open={applyOpen}
          onOpenChange={setApplyOpen}
          accounts={loanAccounts}
        />
      ) : null}

      <EmiCalculatorDialog open={emiOpen} onOpenChange={setEmiOpen} />

      <LoanDetailsDialog
        loan={detailLoan}
        onUpdated={setDetailLoan}
        canRepay={isConsumer && detailLoan?.status === "APPROVED"}
        onOpenChange={(open) => {
          if (!open) setDetailLoan(null);
        }}
      />
    </div>
  );
}
