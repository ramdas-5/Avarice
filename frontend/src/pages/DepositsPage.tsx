import { useMemo, useState } from "react";
import { keepPreviousData, useQuery, useQueryClient } from "@tanstack/react-query";
import {
  CalendarClock,
  CheckCircle2,
  Landmark,
  PiggyBank,
  RefreshCw,
  Repeat,
  XCircle,
} from "lucide-react";

import { ReasonDialog } from "@/components/confirm-reason-dialog";
import { PageHeader } from "@/components/page-header";
import { StatusBadge } from "@/components/status-badge";
import { Alert } from "@/components/ui/alert";
import { Button } from "@/components/ui/button";
import { Dialog } from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Select } from "@/components/ui/select";
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@/components/ui/table";
import { useAuth } from "@/contexts/AuthContext";
import { useToast } from "@/contexts/ToastContext";
import {
  accountsApi,
  ApiError,
  depositsApi,
  describeApiError,
  requestsApi,
} from "@/lib/api";
import type { Account, FixedDeposit, RecurringDeposit } from "@/lib/types";
import { formatDate, formatMoney, percentFromRate } from "@/lib/utils";

const TERMS = [6, 12, 24, 36, 60];

function useAccounts(enabled: boolean) {
  const { user } = useAuth();
  const query = useQuery({
    queryKey: ["accounts", "deposit-options", user?.id],
    queryFn: () => accountsApi.list({ page_size: 100, status: "ACTIVE" }),
    enabled,
  });
  const accounts = useMemo<Account[]>(
    () =>
      (query.data?.items ?? []).filter(
        (account) => !user || account.user_id === user.id,
      ),
    [query.data, user],
  );
  return accounts;
}

function AccountSelect({
  id,
  accounts,
  value,
  onChange,
}: {
  id: string;
  accounts: Account[];
  value: string;
  onChange: (value: string) => void;
}) {
  return (
    <Select
      id={id}
      value={value || accounts[0]?.id || ""}
      onChange={(event) => onChange(event.target.value)}
      disabled={accounts.length === 0}
    >
      {accounts.length === 0 ? <option value="">No active accounts</option> : null}
      {accounts.map((account) => (
        <option key={account.id} value={account.id}>
          {account.account_number} · {formatMoney(account.balance)}
        </option>
      ))}
    </Select>
  );
}

function DepositDialog({
  open,
  onOpenChange,
  kind,
}: {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  kind: "FIXED_DEPOSIT" | "RECURRING_DEPOSIT";
}) {
  const { toast } = useToast();
  const queryClient = useQueryClient();
  const accounts = useAccounts(open);
  const [accountId, setAccountId] = useState("");
  const [amount, setAmount] = useState("");
  const [term, setTerm] = useState(12);
  const [error, setError] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);

  const isFixed = kind === "FIXED_DEPOSIT";

  async function handleSubmit() {
    const selected = accountId || accounts[0]?.id;
    if (!selected) {
      setError("Open an active account before applying.");
      return;
    }
    if (!amount) {
      setError(isFixed ? "Enter the deposit amount." : "Enter the monthly installment.");
      return;
    }
    setSaving(true);
    setError(null);
    try {
      const created = isFixed
        ? await requestsApi.fixedDeposit({
            account_id: selected,
            principal_amount: amount,
            duration_months: term,
          })
        : await requestsApi.recurringDeposit({
            account_id: selected,
            monthly_amount: amount,
            duration_months: term,
          });
      toast({
        title: "Application submitted",
        description: `${created.reference_id} is waiting for officer approval.`,
        variant: "success",
      });
      await Promise.all([
        queryClient.invalidateQueries({ queryKey: ["deposits"] }),
        queryClient.invalidateQueries({ queryKey: ["requests"] }),
      ]);
      onOpenChange(false);
      setAmount("");
    } catch (caught) {
      setError(caught instanceof ApiError ? describeApiError(caught) : "Submission failed.");
    } finally {
      setSaving(false);
    }
  }

  return (
    <Dialog
      open={open}
      onOpenChange={onOpenChange}
      title={isFixed ? "Open a fixed deposit" : "Start a recurring deposit"}
      description={
        isFixed
          ? "A lump sum is debited when an officer approves the deposit, and the maturity value is credited on the maturity date."
          : "The first installment is debited on approval, then you pay the remaining installments from the deposit list."
      }
      footer={
        <>
          <Button variant="outline" onClick={() => onOpenChange(false)} disabled={saving}>
            Cancel
          </Button>
          <Button onClick={handleSubmit} loading={saving}>
            Apply
          </Button>
        </>
      }
    >
      <div className="flex flex-col gap-space-7">
        {error ? (
          <Alert variant="error" title="Application not submitted">
            {error}
          </Alert>
        ) : null}

        <div className="flex flex-col gap-space-4">
          <Label htmlFor="deposit-account">Funding account</Label>
          <AccountSelect
            id="deposit-account"
            accounts={accounts}
            value={accountId}
            onChange={setAccountId}
          />
        </div>

        <div className="grid gap-space-6 sm:grid-cols-2">
          <div className="flex flex-col gap-space-4">
            <Label htmlFor="deposit-amount">
              {isFixed ? "Deposit amount (USD)" : "Monthly installment (USD)"}
            </Label>
            <Input
              id="deposit-amount"
              inputMode="decimal"
              value={amount}
              onChange={(event) => setAmount(event.target.value)}
              placeholder={isFixed ? "10000.00" : "500.00"}
            />
          </div>
          <div className="flex flex-col gap-space-4">
            <Label htmlFor="deposit-term">Term</Label>
            <Select
              id="deposit-term"
              value={String(term)}
              onChange={(event) => setTerm(Number(event.target.value))}
            >
              {TERMS.map((months) => (
                <option key={months} value={months}>
                  {months} months
                </option>
              ))}
            </Select>
          </div>
        </div>

        <p className="text-xs leading-relaxed text-ink-tertiary">
          The bank applies its current base rate plus a small premium for longer terms.
          The exact rate and maturity value appear on the deposit once the request is
          recorded.
        </p>
      </div>
    </Dialog>
  );
}

function DecisionButtons({
  requestId,
  reference,
}: {
  requestId: string | null;
  reference: string;
}) {
  const { toast } = useToast();
  const queryClient = useQueryClient();
  const [busy, setBusy] = useState<string | null>(null);
  const [rejectOpen, setRejectOpen] = useState(false);
  const [error, setError] = useState<string | null>(null);

  if (!requestId) return <span className="text-xs text-ink-tertiary">—</span>;

  async function invalidate() {
    await Promise.all([
      queryClient.invalidateQueries({ queryKey: ["deposits"] }),
      queryClient.invalidateQueries({ queryKey: ["requests"] }),
      queryClient.invalidateQueries({ queryKey: ["accounts"] }),
    ]);
  }

  async function approve() {
    if (!requestId) return;
    setBusy("approve");
    setError(null);
    try {
      await requestsApi.decide(requestId, "APPROVE");
      toast({ title: "Deposit approved", description: `${reference} is now active.`, variant: "success" });
      await invalidate();
    } catch (caught) {
      setError(caught instanceof ApiError ? describeApiError(caught) : "Approval failed.");
    } finally {
      setBusy(null);
    }
  }

  async function reject(reason: string) {
    if (!requestId) return;
    await requestsApi.decide(requestId, "REJECT", reason);
    toast({
      title: "Deposit rejected",
      description: `${reference} was closed with no balance change.`,
      variant: "warning",
    });
    await invalidate();
  }

  return (
    <div className="flex flex-col items-end gap-space-3">
      {error ? <span className="text-xs text-destructive">{error}</span> : null}
      <div className="flex flex-wrap justify-end gap-space-3">
        <Button size="sm" variant="success" onClick={approve} loading={busy === "approve"}>
          <CheckCircle2 aria-hidden="true" className="size-3.5" />
          Approve
        </Button>
        <Button size="sm" variant="outline" onClick={() => setRejectOpen(true)}>
          <XCircle aria-hidden="true" className="size-3.5" />
          Reject
        </Button>
      </div>
      <ReasonDialog
        open={rejectOpen}
        onOpenChange={setRejectOpen}
        title="Reject this deposit"
        description={`Reference ${reference} will be closed. No funds will be debited.`}
        confirmLabel="Reject deposit"
        placeholder="Explain why this deposit cannot be opened…"
        tone="danger"
        onSubmit={reject}
      />
    </div>
  );
}

export default function DepositsPage() {
  const { user } = useAuth();
  const { toast } = useToast();
  const queryClient = useQueryClient();
  const [fixedOpen, setFixedOpen] = useState(false);
  const [recurringOpen, setRecurringOpen] = useState(false);
  const [settling, setSettling] = useState(false);

  const isConsumer = user?.role === "CONSUMER";
  const isOfficer = Boolean(user && user.role !== "CONSUMER");

  const fixedQuery = useQuery({
    queryKey: ["deposits", "fixed"],
    queryFn: () => depositsApi.fixed({ page_size: 50 }),
    placeholderData: keepPreviousData,
    refetchInterval: 30_000,
  });

  const recurringQuery = useQuery({
    queryKey: ["deposits", "recurring"],
    queryFn: () => depositsApi.recurring({ page_size: 50 }),
    placeholderData: keepPreviousData,
    refetchInterval: 30_000,
  });

  async function settle() {
    setSettling(true);
    try {
      const settled = await depositsApi.settle();
      toast({
        title: settled.length ? "Deposits settled" : "Nothing due",
        description: settled.length
          ? `${settled.length} matured deposit(s) were credited: ${settled.join(", ")}.`
          : "No deposit has reached its maturity date.",
        variant: settled.length ? "success" : "warning",
      });
      await Promise.all([
        queryClient.invalidateQueries({ queryKey: ["deposits"] }),
        queryClient.invalidateQueries({ queryKey: ["accounts"] }),
      ]);
    } catch (caught) {
      toast({
        title: "Settlement failed",
        description: caught instanceof ApiError ? describeApiError(caught) : "Try again later.",
        variant: "error",
      });
    } finally {
      setSettling(false);
    }
  }

  async function payInstallment(deposit: RecurringDeposit) {
    try {
      await depositsApi.payInstallment(deposit.id);
      toast({
        title: "Installment paid",
        description: `${formatMoney(deposit.monthly_amount)} was debited for ${deposit.reference_id}.`,
        variant: "success",
      });
      await Promise.all([
        queryClient.invalidateQueries({ queryKey: ["deposits"] }),
        queryClient.invalidateQueries({ queryKey: ["accounts"] }),
        queryClient.invalidateQueries({ queryKey: ["transactions"] }),
      ]);
    } catch (caught) {
      toast({
        title: "Installment failed",
        description: caught instanceof ApiError ? describeApiError(caught) : "Try again later.",
        variant: "error",
      });
    }
  }

  return (
    <div className="flex flex-col gap-8">
      <PageHeader
        eyebrow="Savings"
        title="Term deposits"
        description={
          isConsumer
            ? "Grow your savings with a fixed deposit or a monthly recurring deposit. The principal is debited only after an officer approves the application."
            : "Review fixed and recurring deposit applications, fund them on approval, and settle matured deposits back to the customer's account."
        }
        actions={
          <div className="flex flex-wrap items-center gap-space-4">
            <Button
              variant="outline"
              size="sm"
              onClick={() => {
                fixedQuery.refetch();
                recurringQuery.refetch();
              }}
              loading={fixedQuery.isFetching || recurringQuery.isFetching}
            >
              <RefreshCw aria-hidden="true" className="size-4" />
              Refresh
            </Button>
            {isConsumer ? (
              <>
                <Button size="sm" onClick={() => setFixedOpen(true)}>
                  <PiggyBank aria-hidden="true" className="size-4" />
                  Fixed deposit
                </Button>
                <Button size="sm" variant="outline" onClick={() => setRecurringOpen(true)}>
                  <Repeat aria-hidden="true" className="size-4" />
                  Recurring deposit
                </Button>
              </>
            ) : null}
            {isOfficer ? (
              <Button size="sm" variant="outline" onClick={settle} loading={settling}>
                <CalendarClock aria-hidden="true" className="size-4" />
                Settle matured
              </Button>
            ) : null}
          </div>
        }
      />

      {isConsumer && user?.kyc_status !== "VERIFIED" ? (
        <Alert variant="warning" title="KYC verification required">
          A branch must verify your identity before you can open a deposit.
        </Alert>
      ) : null}

      <section className="flex flex-col gap-space-6">
        <div className="flex items-center gap-space-6">
          <span className="inline-flex size-9 items-center justify-center rounded-md bg-brand-accent/10 text-brand-accent">
            <PiggyBank aria-hidden="true" className="size-4" />
          </span>
          <h2 className="text-2xl font-semibold text-ink-secondary">Fixed deposits</h2>
        </div>
        <div className="overflow-hidden rounded-lg border border-border bg-card">
          <Table>
            <caption className="sr-only">Fixed deposits</caption>
            <TableHeader>
              <TableRow className="hover:bg-transparent">
                <TableHead>Reference</TableHead>
                {!isConsumer ? <TableHead>Customer</TableHead> : null}
                <TableHead>Principal</TableHead>
                <TableHead>Rate / term</TableHead>
                <TableHead>Maturity</TableHead>
                <TableHead>Status</TableHead>
                {isOfficer ? <TableHead>Decision</TableHead> : null}
              </TableRow>
            </TableHeader>
            <TableBody>
              {(fixedQuery.data?.items ?? []).map((deposit: FixedDeposit) => (
                <TableRow key={deposit.id}>
                  <TableCell className="font-mono text-xs">{deposit.reference_id}</TableCell>
                  {!isConsumer ? (
                    <TableCell className="text-sm">
                      {deposit.consumer?.full_name ?? "—"}
                    </TableCell>
                  ) : null}
                  <TableCell>{formatMoney(deposit.principal_amount)}</TableCell>
                  <TableCell className="text-xs text-ink-tertiary">
                    {percentFromRate(deposit.interest_rate)}% · {deposit.duration_months} mo
                  </TableCell>
                  <TableCell className="text-xs">
                    <div className="flex flex-col gap-space-2">
                      <span>{formatDate(deposit.maturity_date)}</span>
                      <span className="text-ink-tertiary">
                        {formatMoney(deposit.maturity_amount)}
                      </span>
                    </div>
                  </TableCell>
                  <TableCell>
                    <StatusBadge value={deposit.status} />
                  </TableCell>
                  {isOfficer ? (
                    <TableCell>
                      {deposit.status === "PENDING" ? (
                        <DecisionButtons
                          requestId={deposit.request_id}
                          reference={deposit.reference_id}
                        />
                      ) : (
                        <span className="text-xs text-ink-tertiary">—</span>
                      )}
                    </TableCell>
                  ) : null}
                </TableRow>
              ))}
              {(fixedQuery.data?.items ?? []).length === 0 ? (
                <TableRow>
                  <TableCell
                    colSpan={isOfficer ? 7 : isConsumer ? 5 : 6}
                    className="text-center text-sm text-ink-tertiary"
                  >
                    {fixedQuery.isLoading ? "Loading deposits…" : "No fixed deposits yet."}
                  </TableCell>
                </TableRow>
              ) : null}
            </TableBody>
          </Table>
        </div>
      </section>

      <section className="flex flex-col gap-space-6">
        <div className="flex items-center gap-space-6">
          <span className="inline-flex size-9 items-center justify-center rounded-md bg-brand-accent/10 text-brand-accent">
            <Repeat aria-hidden="true" className="size-4" />
          </span>
          <h2 className="text-2xl font-semibold text-ink-secondary">Recurring deposits</h2>
        </div>
        <div className="overflow-hidden rounded-lg border border-border bg-card">
          <Table>
            <caption className="sr-only">Recurring deposits</caption>
            <TableHeader>
              <TableRow className="hover:bg-transparent">
                <TableHead>Reference</TableHead>
                {!isConsumer ? <TableHead>Customer</TableHead> : null}
                <TableHead>Monthly</TableHead>
                <TableHead>Progress</TableHead>
                <TableHead>Maturity value</TableHead>
                <TableHead>Status</TableHead>
                <TableHead>{isOfficer ? "Decision" : "Installment"}</TableHead>
              </TableRow>
            </TableHeader>
            <TableBody>
              {(recurringQuery.data?.items ?? []).map((deposit: RecurringDeposit) => (
                <TableRow key={deposit.id}>
                  <TableCell className="font-mono text-xs">{deposit.reference_id}</TableCell>
                  {!isConsumer ? (
                    <TableCell className="text-sm">
                      {deposit.consumer?.full_name ?? "—"}
                    </TableCell>
                  ) : null}
                  <TableCell>{formatMoney(deposit.monthly_amount)}</TableCell>
                  <TableCell className="text-xs text-ink-tertiary">
                    {deposit.installments_paid}/{deposit.duration_months} paid
                    {deposit.next_installment_date
                      ? ` · next ${formatDate(deposit.next_installment_date)}`
                      : ""}
                  </TableCell>
                  <TableCell>{formatMoney(deposit.maturity_amount)}</TableCell>
                  <TableCell>
                    <StatusBadge value={deposit.status} />
                  </TableCell>
                  <TableCell>
                    {isOfficer && deposit.status === "PENDING" ? (
                      <DecisionButtons
                        requestId={deposit.request_id}
                        reference={deposit.reference_id}
                      />
                    ) : isConsumer &&
                      deposit.status === "ACTIVE" &&
                      deposit.installments_paid < deposit.duration_months ? (
                      <Button
                        size="sm"
                        variant="outline"
                        onClick={() => payInstallment(deposit)}
                      >
                        <Landmark aria-hidden="true" className="size-3.5" />
                        Pay installment
                      </Button>
                    ) : (
                      <span className="text-xs text-ink-tertiary">—</span>
                    )}
                  </TableCell>
                </TableRow>
              ))}
              {(recurringQuery.data?.items ?? []).length === 0 ? (
                <TableRow>
                  <TableCell
                    colSpan={isOfficer ? 7 : isConsumer ? 6 : 7}
                    className="text-center text-sm text-ink-tertiary"
                  >
                    {recurringQuery.isLoading
                      ? "Loading deposits…"
                      : "No recurring deposits yet."}
                  </TableCell>
                </TableRow>
              ) : null}
            </TableBody>
          </Table>
        </div>
      </section>

      {isConsumer ? (
        <>
          <DepositDialog open={fixedOpen} onOpenChange={setFixedOpen} kind="FIXED_DEPOSIT" />
          <DepositDialog
            open={recurringOpen}
            onOpenChange={setRecurringOpen}
            kind="RECURRING_DEPOSIT"
          />
        </>
      ) : null}
    </div>
  );
}
