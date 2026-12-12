import { useMemo, useState } from "react";
import { keepPreviousData, useQuery, useQueryClient } from "@tanstack/react-query";
import type { ColumnDef } from "@tanstack/react-table";
import {
  CheckCircle2,
  ClipboardList,
  FilePlus2,
  Landmark,
  Receipt,
  RefreshCw,
  Send,
  ShieldAlert,
  XCircle,
} from "lucide-react";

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
import { accountsApi, ApiError, describeApiError, requestsApi } from "@/lib/api";
import type {
  Account,
  BillType,
  ServiceRequest,
  ServiceRequestStatus,
} from "@/lib/types";
import { formatDateTime, formatMoney, humanize } from "@/lib/utils";

const PAGE_SIZE = 20;

const STATUS_OPTIONS: Array<{ value: "" | ServiceRequestStatus; label: string }> = [
  { value: "", label: "All statuses" },
  { value: "PENDING", label: "Pending" },
  { value: "UNDER_REVIEW", label: "Under review (escalated)" },
  { value: "COMPLETED", label: "Completed" },
  { value: "REJECTED", label: "Rejected" },
  { value: "CANCELLED", label: "Cancelled" },
  { value: "FAILED", label: "Failed" },
];

const BILL_TYPES: BillType[] = [
  "ELECTRICITY",
  "WATER",
  "INTERNET",
  "PHONE",
  "INSURANCE",
  "OTHER",
];

function useMyAccounts(enabled: boolean) {
  const { user } = useAuth();
  const query = useQuery({
    queryKey: ["accounts", "request-options", user?.id],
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
  return { accounts, isLoading: query.isLoading };
}

function SubmitDialog({
  open,
  onOpenChange,
}: {
  open: boolean;
  onOpenChange: (open: boolean) => void;
}) {
  const { toast } = useToast();
  const queryClient = useQueryClient();
  const { accounts, isLoading } = useMyAccounts(open);
  const [kind, setKind] = useState<"ACCOUNT_FREEZE" | "ACCOUNT_UNFREEZE" | "ACCOUNT_CLOSURE">(
    "ACCOUNT_FREEZE",
  );
  const [accountId, setAccountId] = useState("");
  const [description, setDescription] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);

  async function handleSubmit() {
    const selected = accountId || accounts[0]?.id;
    if (!selected) {
      setError("Open an active account before submitting a request.");
      return;
    }
    setSaving(true);
    setError(null);
    try {
      const created = await requestsApi.accountAction({
        account_id: selected,
        request_type: kind,
        description: description.trim() || undefined,
      });
      toast({
        title: "Request submitted",
        description: `${created.reference_id} is waiting for an officer decision.`,
        variant: "success",
      });
      await Promise.all([
        queryClient.invalidateQueries({ queryKey: ["requests"] }),
        queryClient.invalidateQueries({ queryKey: ["accounts"] }),
        queryClient.invalidateQueries({ queryKey: ["notifications"] }),
      ]);
      onOpenChange(false);
      setDescription("");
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
      title="Account request"
      description="Freeze, unfreeze, or close one of your accounts. An officer must approve the request before the account status changes."
      footer={
        <>
          <Button variant="outline" onClick={() => onOpenChange(false)} disabled={saving}>
            Cancel
          </Button>
          <Button onClick={handleSubmit} loading={saving} disabled={isLoading}>
            Submit request
          </Button>
        </>
      }
    >
      <div className="flex flex-col gap-space-7">
        {error ? (
          <Alert variant="error" title="Request not submitted">
            {error}
          </Alert>
        ) : null}

        <div className="flex flex-col gap-space-4">
          <Label htmlFor="request-kind">Request type</Label>
          <Select
            id="request-kind"
            value={kind}
            onChange={(event) => setKind(event.target.value as typeof kind)}
          >
            <option value="ACCOUNT_FREEZE">Freeze account</option>
            <option value="ACCOUNT_UNFREEZE">Unfreeze account</option>
            <option value="ACCOUNT_CLOSURE">Close account</option>
          </Select>
          <p className="text-xs text-ink-tertiary">
            Closure needs a zero balance. Pending requests never change your balance.
          </p>
        </div>

        <div className="flex flex-col gap-space-4">
          <Label htmlFor="request-account">Account</Label>
          <Select
            id="request-account"
            value={accountId || accounts[0]?.id || ""}
            onChange={(event) => setAccountId(event.target.value)}
            disabled={accounts.length === 0}
          >
            {accounts.length === 0 ? <option value="">No active accounts</option> : null}
            {accounts.map((account) => (
              <option key={account.id} value={account.id}>
                {account.account_number} · {formatMoney(account.balance)}
              </option>
            ))}
          </Select>
        </div>

        <div className="flex flex-col gap-space-4">
          <Label htmlFor="request-description">Note (optional)</Label>
          <Textarea
            id="request-description"
            rows={3}
            maxLength={500}
            value={description}
            onChange={(event) => setDescription(event.target.value)}
            placeholder="Explain why you need this change."
          />
        </div>
      </div>
    </Dialog>
  );
}

function BillDialog({
  open,
  onOpenChange,
}: {
  open: boolean;
  onOpenChange: (open: boolean) => void;
}) {
  const { toast } = useToast();
  const queryClient = useQueryClient();
  const { accounts, isLoading } = useMyAccounts(open);
  const [accountId, setAccountId] = useState("");
  const [billerName, setBillerName] = useState("");
  const [billType, setBillType] = useState<BillType>("ELECTRICITY");
  const [amount, setAmount] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);

  async function handleSubmit() {
    const selected = accountId || accounts[0]?.id;
    if (!selected) {
      setError("Open an active account before paying a bill.");
      return;
    }
    if (!billerName.trim() || !amount) {
      setError("Enter the biller name and the amount.");
      return;
    }
    setSaving(true);
    setError(null);
    try {
      const created = await requestsApi.bill({
        account_id: selected,
        biller_name: billerName.trim(),
        bill_type: billType,
        amount,
      });
      toast({
        title: "Bill payment submitted",
        description: `${created.reference_id} is waiting for approval.`,
        variant: "success",
      });
      await Promise.all([
        queryClient.invalidateQueries({ queryKey: ["requests"] }),
        queryClient.invalidateQueries({ queryKey: ["bills"] }),
      ]);
      onOpenChange(false);
      setBillerName("");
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
      title="Pay a bill"
      description="The amount is debited only when an officer approves the payment."
      footer={
        <>
          <Button variant="outline" onClick={() => onOpenChange(false)} disabled={saving}>
            Cancel
          </Button>
          <Button onClick={handleSubmit} loading={saving} disabled={isLoading}>
            Submit bill
          </Button>
        </>
      }
    >
      <div className="flex flex-col gap-space-7">
        {error ? (
          <Alert variant="error" title="Bill not submitted">
            {error}
          </Alert>
        ) : null}

        <div className="flex flex-col gap-space-4">
          <Label htmlFor="bill-account">Pay from</Label>
          <Select
            id="bill-account"
            value={accountId || accounts[0]?.id || ""}
            onChange={(event) => setAccountId(event.target.value)}
            disabled={accounts.length === 0}
          >
            {accounts.length === 0 ? <option value="">No active accounts</option> : null}
            {accounts.map((account) => (
              <option key={account.id} value={account.id}>
                {account.account_number} · {formatMoney(account.balance)}
              </option>
            ))}
          </Select>
        </div>

        <div className="grid gap-space-6 sm:grid-cols-2">
          <div className="flex flex-col gap-space-4">
            <Label htmlFor="bill-biller">Biller</Label>
            <Input
              id="bill-biller"
              value={billerName}
              onChange={(event) => setBillerName(event.target.value)}
              placeholder="City Power"
              maxLength={120}
            />
          </div>
          <div className="flex flex-col gap-space-4">
            <Label htmlFor="bill-type">Bill type</Label>
            <Select
              id="bill-type"
              value={billType}
              onChange={(event) => setBillType(event.target.value as BillType)}
            >
              {BILL_TYPES.map((type) => (
                <option key={type} value={type}>
                  {humanize(type)}
                </option>
              ))}
            </Select>
          </div>
        </div>

        <div className="flex flex-col gap-space-4">
          <Label htmlFor="bill-amount">Amount (USD)</Label>
          <Input
            id="bill-amount"
            inputMode="decimal"
            value={amount}
            onChange={(event) => setAmount(event.target.value)}
            placeholder="85.00"
          />
        </div>
      </div>
    </Dialog>
  );
}

function ServiceDialog({
  open,
  onOpenChange,
}: {
  open: boolean;
  onOpenChange: (open: boolean) => void;
}) {
  const { toast } = useToast();
  const queryClient = useQueryClient();
  const [description, setDescription] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);

  async function handleSubmit() {
    if (description.trim().length < 5) {
      setError("Describe the service you need in at least 5 characters.");
      return;
    }
    setSaving(true);
    setError(null);
    try {
      const created = await requestsApi.general({ description: description.trim() });
      toast({
        title: "Service request submitted",
        description: `${created.reference_id} is waiting for an officer.`,
        variant: "success",
      });
      await queryClient.invalidateQueries({ queryKey: ["requests"] });
      onOpenChange(false);
      setDescription("");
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
      title="Contact the bank"
      description="Ask for a statement copy, a chequebook, a limit change, or any other banking service."
      size="sm"
      footer={
        <>
          <Button variant="outline" onClick={() => onOpenChange(false)} disabled={saving}>
            Cancel
          </Button>
          <Button onClick={handleSubmit} loading={saving}>
            Submit request
          </Button>
        </>
      }
    >
      <div className="flex flex-col gap-space-6">
        {error ? (
          <Alert variant="error" title="Request not submitted">
            {error}
          </Alert>
        ) : null}
        <div className="flex flex-col gap-space-4">
          <Label htmlFor="service-description">What do you need?</Label>
          <Textarea
            id="service-description"
            rows={5}
            maxLength={1000}
            value={description}
            onChange={(event) => setDescription(event.target.value)}
            placeholder="I need a stamped statement for my visa application."
          />
        </div>
      </div>
    </Dialog>
  );
}

function RequestActions({
  request,
  isOfficer,
}: {
  request: ServiceRequest;
  isOfficer: boolean;
}) {
  const { toast } = useToast();
  const queryClient = useQueryClient();
  const [busy, setBusy] = useState<string | null>(null);
  const [rejectOpen, setRejectOpen] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const pending = request.status === "PENDING" || request.status === "UNDER_REVIEW";

  async function invalidate() {
    await Promise.all([
      queryClient.invalidateQueries({ queryKey: ["requests"] }),
      queryClient.invalidateQueries({ queryKey: ["accounts"] }),
      queryClient.invalidateQueries({ queryKey: ["notifications"] }),
      queryClient.invalidateQueries({ queryKey: ["cards"] }),
      queryClient.invalidateQueries({ queryKey: ["deposits"] }),
      queryClient.invalidateQueries({ queryKey: ["bills"] }),
    ]);
  }

  async function approve() {
    setBusy("approve");
    setError(null);
    try {
      await requestsApi.decide(request.id, "APPROVE");
      toast({
        title: "Request approved",
        description: `${request.reference_id} was completed.`,
        variant: "success",
      });
      await invalidate();
    } catch (caught) {
      setError(caught instanceof ApiError ? describeApiError(caught) : "Approval failed.");
    } finally {
      setBusy(null);
    }
  }

  async function escalate() {
    setBusy("escalate");
    setError(null);
    try {
      await requestsApi.escalate(request.id, "Escalated from the review queue.");
      toast({
        title: "Request escalated",
        description: `${request.reference_id} was sent to a senior officer.`,
        variant: "warning",
      });
      await invalidate();
    } catch (caught) {
      setError(caught instanceof ApiError ? describeApiError(caught) : "Escalation failed.");
    } finally {
      setBusy(null);
    }
  }

  async function cancel() {
    setBusy("cancel");
    setError(null);
    try {
      await requestsApi.cancel(request.id);
      toast({
        title: "Request withdrawn",
        description: `${request.reference_id} was cancelled.`,
        variant: "warning",
      });
      await invalidate();
    } catch (caught) {
      setError(caught instanceof ApiError ? describeApiError(caught) : "Cancellation failed.");
    } finally {
      setBusy(null);
    }
  }

  async function reject(reason: string) {
    await requestsApi.decide(request.id, "REJECT", reason);
    toast({
      title: "Request rejected",
      description: `${request.reference_id} was closed with your reason.`,
      variant: "warning",
    });
    await invalidate();
  }

  if (!pending) return <span className="text-xs text-ink-tertiary">Decided</span>;

  return (
    <div className="flex flex-col items-end gap-space-3">
      {error ? <span className="text-xs text-destructive">{error}</span> : null}
      <div className="flex flex-wrap justify-end gap-space-3">
        {isOfficer ? (
          <>
            <Button size="sm" variant="success" onClick={approve} loading={busy === "approve"}>
              <CheckCircle2 aria-hidden="true" className="size-3.5" />
              Approve
            </Button>
            <Button size="sm" variant="outline" onClick={() => setRejectOpen(true)}>
              <XCircle aria-hidden="true" className="size-3.5" />
              Reject
            </Button>
            <Button
              size="sm"
              variant="ghost"
              onClick={escalate}
              loading={busy === "escalate"}
              title="Escalate to a senior officer"
            >
              <ShieldAlert aria-hidden="true" className="size-3.5" />
              Escalate
            </Button>
          </>
        ) : (
          <Button size="sm" variant="outline" onClick={cancel} loading={busy === "cancel"}>
            Withdraw
          </Button>
        )}
      </div>
      <ReasonDialog
        open={rejectOpen}
        onOpenChange={setRejectOpen}
        title="Reject this request"
        description={`Reference ${request.reference_id} will be closed with no balance change.`}
        confirmLabel="Reject request"
        placeholder="Explain why this request cannot be completed…"
        tone="danger"
        onSubmit={reject}
      />
    </div>
  );
}

function RequestDetails({
  request,
  onOpenChange,
}: {
  request: ServiceRequest | null;
  onOpenChange: (open: boolean) => void;
}) {
  if (!request) return null;
  return (
    <Dialog
      open
      onOpenChange={onOpenChange}
      title={`Request ${request.reference_id}`}
      description={`${humanize(request.request_type)} · submitted ${formatDateTime(request.created_at)}`}
      size="lg"
      footer={
        <Button variant="outline" onClick={() => onOpenChange(false)}>
          Close
        </Button>
      }
    >
      <div className="flex flex-col gap-space-8">
        <div className="flex flex-wrap items-center gap-space-6">
          <StatusBadge value={request.status} />
          {request.escalated ? (
            <span className="text-xs text-warning">Escalated to a senior officer</span>
          ) : null}
          {request.amount ? (
            <span className="text-sm font-semibold text-ink-secondary">
              {formatMoney(request.amount)}
            </span>
          ) : null}
        </div>

        <div className="flex flex-col gap-space-3">
          <p className="text-xs uppercase tracking-[0.12em] text-ink-tertiary">Description</p>
          <p className="text-sm leading-relaxed text-ink-secondary">{request.description}</p>
        </div>

        {request.rejection_reason ? (
          <Alert variant="error" title="Rejected">
            {request.rejection_reason}
          </Alert>
        ) : null}
        {request.officer_note ? (
          <Alert variant="info" title="Officer note">
            {request.officer_note}
          </Alert>
        ) : null}

        <div className="flex flex-col gap-space-5">
          <h3 className="text-sm font-semibold text-ink-secondary">History</h3>
          <ol className="flex flex-col gap-space-4">
            {request.history.map((entry) => (
              <li
                key={entry.id}
                className="flex flex-col gap-space-2 border-l border-border pl-space-6"
              >
                <div className="flex flex-wrap items-center justify-between gap-space-3">
                  <span className="text-sm text-ink-secondary">{humanize(entry.action)}</span>
                  <span className="text-xs text-ink-tertiary">
                    {formatDateTime(entry.created_at)}
                  </span>
                </div>
                {entry.remarks ? (
                  <p className="text-xs leading-relaxed text-ink-tertiary">{entry.remarks}</p>
                ) : null}
              </li>
            ))}
          </ol>
        </div>
      </div>
    </Dialog>
  );
}

export default function RequestsPage() {
  const { user } = useAuth();
  const [page, setPage] = useState(1);
  const [statusFilter, setStatusFilter] = useState<"" | ServiceRequestStatus>("");
  const [submitOpen, setSubmitOpen] = useState(false);
  const [billOpen, setBillOpen] = useState(false);
  const [serviceOpen, setServiceOpen] = useState(false);
  const [detail, setDetail] = useState<ServiceRequest | null>(null);

  const isConsumer = user?.role === "CONSUMER";
  const isOfficer = Boolean(user && user.role !== "CONSUMER");

  const requestsQuery = useQuery({
    queryKey: ["requests", page, statusFilter],
    queryFn: () =>
      requestsApi.list({
        page,
        page_size: PAGE_SIZE,
        status: statusFilter || undefined,
      }),
    placeholderData: keepPreviousData,
    refetchInterval: 30_000,
  });

  const columns = useMemo<ColumnDef<ServiceRequest, unknown>[]>(
    () => [
      {
        accessorKey: "reference_id",
        header: "Request",
        cell: ({ row }) => (
          <button
            type="button"
            onClick={() => setDetail(row.original)}
            className="flex flex-col gap-space-2 text-left transition-colors duration-fast hover:text-brand-accent focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
          >
            <span className="font-mono text-xs text-ink-secondary">
              {row.original.reference_id}
            </span>
            <span className="text-xs text-ink-tertiary">
              {formatDateTime(row.original.created_at)}
            </span>
          </button>
        ),
      },
      {
        accessorKey: "request_type",
        header: "Type",
        cell: ({ row }) => (
          <div className="flex flex-col gap-space-2">
            <StatusBadge value={row.original.request_type} />
            {row.original.amount ? (
              <span className="text-xs text-ink-tertiary">
                {formatMoney(row.original.amount)}
              </span>
            ) : null}
          </div>
        ),
      },
      {
        id: "consumer",
        header: "Consumer",
        accessorFn: (row) => row.consumer?.full_name ?? "",
        cell: ({ row }) =>
          isConsumer ? (
            <span className="text-sm text-ink-secondary">
              {row.original.account?.account_number ?? "—"}
            </span>
          ) : (
            <div className="flex flex-col gap-space-2">
              <span className="text-sm text-ink-secondary">
                {row.original.consumer?.full_name ?? "—"}
              </span>
              <span className="text-xs text-ink-tertiary">
                {row.original.consumer?.email ?? ""}
              </span>
            </div>
          ),
      },
      {
        accessorKey: "status",
        header: "Status",
        cell: ({ row }) => <StatusBadge value={row.original.status} />,
      },
      {
        id: "actions",
        header: "Action",
        enableSorting: false,
        cell: ({ row }) => (
          <RequestActions request={row.original} isOfficer={isOfficer} />
        ),
      },
    ],
    [isConsumer, isOfficer],
  );

  const result = requestsQuery.data;

  return (
    <div className="flex flex-col gap-8">
      <PageHeader
        eyebrow="Service desk"
        title="Requests"
        description={
          isConsumer
            ? "Ask the bank for account changes, card services, bill payments, and other help. An officer decides every request and you receive a notification with the result."
            : "Review every consumer request, approve what is within your limit, and escalate anything above it. Approval limits are configured by an administrator."
        }
        actions={
          <div className="flex flex-wrap items-center gap-space-4">
            <Button
              variant="outline"
              size="sm"
              onClick={() => requestsQuery.refetch()}
              loading={requestsQuery.isFetching}
            >
              <RefreshCw aria-hidden="true" className="size-4" />
              Refresh
            </Button>
            {isConsumer ? (
              <>
                <Button size="sm" onClick={() => setSubmitOpen(true)}>
                  <Landmark aria-hidden="true" className="size-4" />
                  Account request
                </Button>
                <Button size="sm" variant="outline" onClick={() => setBillOpen(true)}>
                  <Receipt aria-hidden="true" className="size-4" />
                  Pay a bill
                </Button>
                <Button size="sm" variant="outline" onClick={() => setServiceOpen(true)}>
                  <FilePlus2 aria-hidden="true" className="size-4" />
                  Other service
                </Button>
              </>
            ) : null}
          </div>
        }
      />

      <div className="flex flex-wrap items-center gap-space-6">
        <span className="inline-flex size-10 items-center justify-center rounded-md bg-brand-accent/10 text-brand-accent">
          {isConsumer ? (
            <ClipboardList aria-hidden="true" className="size-5" />
          ) : (
            <Send aria-hidden="true" className="size-5" />
          )}
        </span>
        <div className="flex flex-col gap-space-2">
          <p className="text-xs uppercase tracking-[0.12em] text-ink-tertiary">
            {isConsumer ? "Your requests" : "Requests in scope"}
          </p>
          <p className="text-2xl font-semibold text-ink-secondary">{result?.total ?? 0}</p>
        </div>
        <div className="flex w-full max-w-xs flex-col gap-space-3">
          <Label htmlFor="request-status-filter">Status</Label>
          <Select
            id="request-status-filter"
            value={statusFilter}
            onChange={(event) => {
              setStatusFilter(event.target.value as "" | ServiceRequestStatus);
              setPage(1);
            }}
          >
            {STATUS_OPTIONS.map((option) => (
              <option key={option.value || "all"} value={option.value}>
                {option.label}
              </option>
            ))}
          </Select>
        </div>
      </div>

      {requestsQuery.isError ? (
        <Alert variant="error" title="Requests unavailable">
          The request list could not be loaded. Refresh the page to try again.
        </Alert>
      ) : (
        <DataTable
          columns={columns}
          data={result?.items ?? []}
          caption="Service requests"
          isLoading={requestsQuery.isLoading}
          emptyTitle={isConsumer ? "No requests yet" : "Queue is clear"}
          emptyDescription={
            isConsumer
              ? "Submit a request to see its progress here."
              : "No consumer requests match this filter."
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
        <>
          <SubmitDialog open={submitOpen} onOpenChange={setSubmitOpen} />
          <BillDialog open={billOpen} onOpenChange={setBillOpen} />
          <ServiceDialog open={serviceOpen} onOpenChange={setServiceOpen} />
        </>
      ) : null}

      <RequestDetails request={detail} onOpenChange={() => setDetail(null)} />
    </div>
  );
}
