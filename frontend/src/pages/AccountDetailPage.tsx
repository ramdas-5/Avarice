import { useEffect, useMemo, useState } from "react";
import { keepPreviousData, useQuery, useQueryClient } from "@tanstack/react-query";
import type { ColumnDef } from "@tanstack/react-table";
import {
  ArrowDownLeft,
  ArrowLeft,
  ArrowLeftRight,
  ArrowUpRight,
  ClipboardList,
  Download,
  Landmark,
  Send,
  Settings2,
  UserRound,
} from "lucide-react";
import { Link, useParams } from "react-router-dom";

import { DataTable } from "@/components/data-table";
import { PageHeader } from "@/components/page-header";
import { StatusBadge } from "@/components/status-badge";
import {
  CashDialog,
  CashRequestDialog,
  TransferDialog,
} from "@/components/transactions/transaction-dialogs";
import { TransactionDetailDialog } from "@/components/transactions/transaction-detail-dialog";
import { Alert } from "@/components/ui/alert";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Dialog } from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Select } from "@/components/ui/select";
import { Skeleton } from "@/components/ui/skeleton";
import { useAuth } from "@/contexts/AuthContext";
import { useToast } from "@/contexts/ToastContext";
import { accountsApi, ApiError, statementApi, transactionsApi } from "@/lib/api";
import type { Account, AccountStatus, Transaction } from "@/lib/types";
import { formatDate, formatDateTime, formatMoney, humanize } from "@/lib/utils";

function StatementDialog({
  accountId,
  open,
  onOpenChange,
}: {
  accountId: string;
  open: boolean;
  onOpenChange: (open: boolean) => void;
}) {
  const { toast } = useToast();
  const [from, setFrom] = useState("");
  const [to, setTo] = useState("");
  const [busy, setBusy] = useState<"pdf" | "csv" | null>(null);

  async function download(format: "pdf" | "csv") {
    setBusy(format);
    try {
      await statementApi.download(accountId, {
        date_from: from || undefined,
        date_to: to || undefined,
        format,
      });
      toast({
        title: "Statement downloaded",
        description: `Saved as ${format.toUpperCase()} for the selected period.`,
        variant: "success",
      });
    } catch (caught) {
      toast({
        title: "Download failed",
        description: caught instanceof ApiError ? caught.message : "Try again later.",
        variant: "error",
      });
    } finally {
      setBusy(null);
    }
  }

  return (
    <Dialog
      open={open}
      onOpenChange={onOpenChange}
      title="Download statement"
      description="Choose a period, then download the ledger statement as PDF or CSV. Leave the dates empty for the full history."
      size="sm"
      footer={
        <>
          <Button variant="outline" onClick={() => onOpenChange(false)} disabled={Boolean(busy)}>
            Close
          </Button>
          <Button variant="outline" onClick={() => download("csv")} loading={busy === "csv"}>
            CSV
          </Button>
          <Button onClick={() => download("pdf")} loading={busy === "pdf"}>
            <Download aria-hidden="true" className="size-4" />
            PDF
          </Button>
        </>
      }
    >
      <div className="grid gap-space-6 sm:grid-cols-2">
        <div className="flex flex-col gap-space-4">
          <Label htmlFor="statement-from">From</Label>
          <Input
            id="statement-from"
            type="date"
            value={from}
            onChange={(event) => setFrom(event.target.value)}
          />
        </div>
        <div className="flex flex-col gap-space-4">
          <Label htmlFor="statement-to">To</Label>
          <Input
            id="statement-to"
            type="date"
            value={to}
            onChange={(event) => setTo(event.target.value)}
          />
        </div>
      </div>
    </Dialog>
  );
}

function ManageAccountDialog({
  account,
  open,
  onOpenChange,
}: {
  account: Account;
  open: boolean;
  onOpenChange: (open: boolean) => void;
}) {
  const { toast } = useToast();
  const queryClient = useQueryClient();
  const [limit, setLimit] = useState(account.daily_transfer_limit);
  const [status, setStatus] = useState<AccountStatus>(account.status);
  const [error, setError] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);

  useEffect(() => {
    if (!open) return;
    setLimit(account.daily_transfer_limit);
    setStatus(account.status);
    setError(null);
  }, [open, account.daily_transfer_limit, account.status]);

  const closingWithBalance = status === "CLOSED" && Number(account.balance) !== 0;

  async function handleSave() {
    setSaving(true);
    setError(null);
    try {
      await accountsApi.update(account.id, {
        status,
        daily_transfer_limit: limit,
      });
      toast({
        title: "Account updated",
        description: `${account.account_number} now has status ${humanize(status).toLowerCase()}.`,
        variant: "success",
      });
      await Promise.all([
        queryClient.invalidateQueries({ queryKey: ["accounts"] }),
        queryClient.invalidateQueries({ queryKey: ["dashboard"] }),
        queryClient.invalidateQueries({ queryKey: ["audit"] }),
      ]);
      onOpenChange(false);
    } catch (caught) {
      setError(
        caught instanceof ApiError ? caught.message : "The account could not be updated.",
      );
    } finally {
      setSaving(false);
    }
  }

  return (
    <Dialog
      open={open}
      onOpenChange={onOpenChange}
      title="Manage account"
      description={`Controls for ${account.account_number}. Every change is audited.`}
      size="sm"
      footer={
        <>
          <Button variant="outline" onClick={() => onOpenChange(false)} disabled={saving}>
            Cancel
          </Button>
          <Button onClick={handleSave} loading={saving} disabled={closingWithBalance}>
            Save changes
          </Button>
        </>
      }
    >
      <div className="flex flex-col gap-space-7">
        {error ? (
          <Alert variant="error" title="Update failed">
            {error}
          </Alert>
        ) : null}

        <div className="flex flex-col gap-space-4">
          <Label htmlFor="account_status">Status</Label>
          <Select
            id="account_status"
            value={status}
            onChange={(event) => setStatus(event.target.value as AccountStatus)}
            disabled={account.status === "CLOSED"}
          >
            <option value="ACTIVE">Active</option>
            <option value="FROZEN">Frozen</option>
            <option value="CLOSED">Closed</option>
          </Select>
          <p className="text-xs leading-relaxed text-ink-tertiary">
            Frozen accounts cannot move money. Closed accounts cannot be reopened and must hold a
            zero balance.
          </p>
          {closingWithBalance ? (
            <p className="text-xs text-warning">
              This account still holds {formatMoney(account.balance, account.currency)} and cannot
              be closed.
            </p>
          ) : null}
        </div>

        <div className="flex flex-col gap-space-4">
          <Label htmlFor="account_limit">Daily transfer limit</Label>
          <Input
            id="account_limit"
            type="number"
            inputMode="decimal"
            min="0"
            step="0.01"
            value={limit}
            onChange={(event) => setLimit(event.target.value)}
          />
        </div>
      </div>
    </Dialog>
  );
}

export default function AccountDetailPage() {
  const { id } = useParams<{ id: string }>();
  const { user } = useAuth();
  const [cashMode, setCashMode] = useState<"deposit" | "withdraw" | null>(null);
  const [requestMode, setRequestMode] = useState<"deposit" | "withdraw" | null>(null);
  const [transferOpen, setTransferOpen] = useState(false);
  const [manageOpen, setManageOpen] = useState(false);
  const [statementOpen, setStatementOpen] = useState(false);
  const [selected, setSelected] = useState<Transaction | null>(null);

  const accountQuery = useQuery({
    queryKey: ["accounts", "detail", id],
    queryFn: () => accountsApi.get(id!),
    enabled: Boolean(id),
  });

  const transactionsQuery = useQuery({
    queryKey: ["transactions", "account", id],
    queryFn: () => transactionsApi.list({ account_id: id, page_size: 10 }),
    enabled: Boolean(id),
    placeholderData: keepPreviousData,
  });

  const columns = useMemo<ColumnDef<Transaction, unknown>[]>(
    () => [
      {
        accessorKey: "reference_id",
        header: "Reference",
        cell: ({ row }) => (
          <span className="font-mono text-xs tracking-wide text-ink-secondary">
            {row.original.reference_id}
          </span>
        ),
      },
      {
        accessorKey: "type",
        header: "Type",
        cell: ({ row }) => <StatusBadge value={row.original.type} />,
      },
      {
        accessorKey: "amount",
        header: "Amount",
        cell: ({ row }) => (
          <span className="font-semibold text-ink-secondary">
            {formatMoney(row.original.amount)}
          </span>
        ),
      },
      {
        accessorKey: "status",
        header: "Status",
        cell: ({ row }) => <StatusBadge value={row.original.status} />,
      },
      {
        accessorKey: "created_at",
        header: "Date",
        cell: ({ row }) => (
          <span className="text-ink-tertiary">{formatDateTime(row.original.created_at)}</span>
        ),
      },
      {
        id: "actions",
        header: "",
        enableSorting: false,
        cell: ({ row }) => (
          <Button variant="ghost" size="sm" onClick={() => setSelected(row.original)}>
            Detail
          </Button>
        ),
      },
    ],
    [],
  );

  if (!id) {
    return (
      <Alert variant="error" title="Account not found">
        The requested account could not be identified.
      </Alert>
    );
  }

  if (accountQuery.isLoading) {
    return (
      <div className="flex flex-col gap-8">
        <Skeleton className="h-12 w-64" />
        <div className="grid gap-8 lg:grid-cols-[1.2fr_1fr]">
          <Skeleton className="h-56 rounded-lg" />
          <Skeleton className="h-56 rounded-lg" />
        </div>
        <Skeleton className="h-72 rounded-lg" />
      </div>
    );
  }

  if (accountQuery.isError || !accountQuery.data) {
    return (
      <div className="flex flex-col gap-8">
        <PageHeader eyebrow="Accounts" title="Account unavailable" />
        <Alert
          variant="error"
          title="You cannot view this account"
          action={
            <Button asChild variant="outline" size="sm">
              <Link to="/accounts">Back to accounts</Link>
            </Button>
          }
        >
          {accountQuery.error instanceof ApiError
            ? accountQuery.error.message
            : "The account may have been removed, or it belongs to another customer."}
        </Alert>
      </div>
    );
  }

  const account = accountQuery.data;
  const isTeller =
    user?.role === "ADMIN" || user?.role === "MANAGER" || user?.role === "STAFF";
  const isManager = user?.role === "ADMIN" || user?.role === "MANAGER";
  const canTransact =
    account.status === "ACTIVE" &&
    (isTeller || (user?.role === "CONSUMER" && account.user_id === user.id));

  return (
    <div className="flex flex-col gap-8">
      <PageHeader
        eyebrow="Account detail"
        title={account.account_number}
        description={`${account.account_type === "SAVINGS" ? "Savings" : "Checking"} account in ${account.currency}, opened ${formatDate(account.created_at)}.`}
        actions={
          <>
            <Button asChild variant="ghost" size="sm">
              <Link to="/accounts">
                <ArrowLeft aria-hidden="true" className="size-4" />
                All accounts
              </Link>
            </Button>
            {isTeller ? (
              <>
                <Button
                  variant="outline"
                  size="sm"
                  onClick={() => setCashMode("withdraw")}
                  disabled={!canTransact}
                >
                  <ArrowUpRight aria-hidden="true" className="size-4" />
                  Withdraw
                </Button>
                <Button
                  size="sm"
                  onClick={() => setCashMode("deposit")}
                  disabled={!canTransact}
                >
                  <ArrowDownLeft aria-hidden="true" className="size-4" />
                  Deposit
                </Button>
              </>
            ) : null}
            {user?.role === "CONSUMER" ? (
              <>
                <Button
                  variant="outline"
                  size="sm"
                  onClick={() => setRequestMode("withdraw")}
                  disabled={!canTransact}
                >
                  <ArrowUpRight aria-hidden="true" className="size-4" />
                  Request withdrawal
                </Button>
                <Button
                  variant="outline"
                  size="sm"
                  onClick={() => setRequestMode("deposit")}
                  disabled={!canTransact}
                >
                  <ArrowDownLeft aria-hidden="true" className="size-4" />
                  Request deposit
                </Button>
                <Button
                  size="sm"
                  onClick={() => setTransferOpen(true)}
                  disabled={!canTransact}
                >
                  <Send aria-hidden="true" className="size-4" />
                  Send money
                </Button>
              </>
            ) : null}
            {isManager ? (
              <Button variant="outline" size="sm" onClick={() => setManageOpen(true)}>
                <Settings2 aria-hidden="true" className="size-4" />
                Manage
              </Button>
            ) : null}
            <Button variant="outline" size="sm" onClick={() => setStatementOpen(true)}>
              <Download aria-hidden="true" className="size-4" />
              Statement
            </Button>
          </>
        }
      />

      <div className="grid gap-8 lg:grid-cols-[1.35fr_1fr]">
        <Card className="relative overflow-hidden">
          <span aria-hidden="true" className="absolute inset-x-0 top-0 h-px bg-brand-accent/60" />
          <CardHeader className="flex-row flex-wrap items-start justify-between gap-space-4">
            <div className="flex min-w-0 flex-col gap-space-3">
              <p className="text-xs font-semibold uppercase tracking-[0.12em] text-ink-tertiary">
                Available balance
              </p>
              <p className="text-4xl font-semibold tracking-tight text-ink-secondary">
                {formatMoney(account.balance, account.currency)}
              </p>
            </div>
            <StatusBadge value={account.status} />
          </CardHeader>
          <CardContent className="grid gap-space-6 sm:grid-cols-2">
            <div className="rounded-md border border-border bg-surface-muted p-space-7">
              <p className="text-xs text-ink-tertiary">Daily transfer limit</p>
              <p className="mt-space-3 text-sm font-semibold text-ink-secondary">
                {formatMoney(account.daily_transfer_limit, account.currency)}
              </p>
            </div>
            <div className="rounded-md border border-border bg-surface-muted p-space-7">
              <p className="text-xs text-ink-tertiary">Product</p>
              <p className="mt-space-3 text-sm font-semibold text-ink-secondary">
                {humanize(account.account_type)}
              </p>
            </div>
          </CardContent>
        </Card>

        <Card>
          <CardHeader>
            <CardTitle>Account holder</CardTitle>
            <p className="text-sm text-ink-tertiary">Identity and verification context.</p>
          </CardHeader>
          <CardContent className="flex flex-col gap-space-6">
            <div className="flex items-center gap-space-6">
              <span className="inline-flex size-10 items-center justify-center rounded-md bg-brand-accent/10 text-brand-accent">
                <UserRound aria-hidden="true" className="size-5" />
              </span>
              <div className="min-w-0">
                <p className="truncate text-sm font-semibold text-ink-secondary">
                  {account.user?.full_name ?? "Account holder"}
                </p>
                <p className="truncate text-xs text-ink-tertiary">
                  {account.user?.email ?? "—"}
                </p>
              </div>
            </div>
            <div className="flex items-center justify-between border-t border-border pt-space-7">
              <span className="text-xs text-ink-tertiary">KYC status</span>
              {account.user ? (
                <StatusBadge value={account.user.kyc_status} />
              ) : (
                <span className="text-xs text-ink-tertiary">—</span>
              )}
            </div>
            <div className="flex items-center justify-between">
              <span className="text-xs text-ink-tertiary">Role</span>
              {account.user ? <StatusBadge value={account.user.role} /> : null}
            </div>
            {isManager && account.user ? (
              <Button asChild variant="outline" size="sm" className="w-full">
                <Link to="/users">
                  <ClipboardList aria-hidden="true" className="size-4" />
                  Open people directory
                </Link>
              </Button>
            ) : null}
          </CardContent>
        </Card>
      </div>

      <section aria-labelledby="account-ledger" className="flex flex-col gap-space-6">
        <div className="flex flex-col gap-space-3">
          <h2 id="account-ledger" className="text-2xl font-semibold text-ink-secondary">
            Account ledger
          </h2>
          <p className="text-sm text-ink-tertiary">
            The ten most recent movements on this account.
          </p>
        </div>
        {transactionsQuery.isError ? (
          <Alert variant="error" title="Ledger unavailable">
            The transaction history could not be loaded.
          </Alert>
        ) : (
          <DataTable
            columns={columns}
            data={transactionsQuery.data?.items ?? []}
            caption={`Transactions for ${account.account_number}`}
            isLoading={transactionsQuery.isLoading}
            emptyTitle="No movements yet"
            emptyDescription="Deposits, withdrawals, and transfers will be listed here."
          />
        )}
        <Button asChild variant="outline" size="sm" className="w-fit">
          <Link to="/transactions">
            <ArrowLeftRight aria-hidden="true" className="size-4" />
            View full ledger
          </Link>
        </Button>
      </section>

      <div className="flex items-start gap-space-4 rounded-lg border border-border bg-card p-space-7 text-xs text-ink-tertiary">
        <Landmark aria-hidden="true" className="size-4 shrink-0 text-brand-accent" />
        Account identifiers and balances are read from the core ledger. Statements are generated
        from immutable entries only.
      </div>

      <CashDialog
        open={cashMode !== null}
        onOpenChange={(open) => setCashMode(open ? cashMode : null)}
        mode={cashMode ?? "deposit"}
        defaultAccountId={account.id}
      />
      <CashRequestDialog
        open={requestMode !== null}
        onOpenChange={(open) => setRequestMode(open ? requestMode : null)}
        mode={requestMode ?? "deposit"}
        defaultAccountId={account.id}
      />
      <TransferDialog
        open={transferOpen}
        onOpenChange={setTransferOpen}
        defaultFromAccountId={account.id}
      />
      <ManageAccountDialog
        account={account}
        open={manageOpen}
        onOpenChange={setManageOpen}
      />
      <StatementDialog
        accountId={account.id}
        open={statementOpen}
        onOpenChange={setStatementOpen}
      />
      <TransactionDetailDialog
        transaction={selected}
        onOpenChange={(open) => setSelected(open ? selected : null)}
      />
    </div>
  );
}
