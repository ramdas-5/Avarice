import { useMemo, useState } from "react";
import { keepPreviousData, useQuery, useQueryClient } from "@tanstack/react-query";
import type { ColumnDef } from "@tanstack/react-table";
import { CheckCircle2, ClipboardCheck, RefreshCw, XCircle } from "lucide-react";

import { ReasonDialog } from "@/components/confirm-reason-dialog";
import { DataTable } from "@/components/data-table";
import { PageHeader } from "@/components/page-header";
import { StatusBadge } from "@/components/status-badge";
import { Alert } from "@/components/ui/alert";
import { Button } from "@/components/ui/button";
import { useAuth } from "@/contexts/AuthContext";
import { useToast } from "@/contexts/ToastContext";
import { ApiError, transactionsApi } from "@/lib/api";
import type { Transaction } from "@/lib/types";
import { formatDateTime, formatMoney } from "@/lib/utils";

function ApprovalActions({ transaction }: { transaction: Transaction }) {
  const { user } = useAuth();
  const { toast } = useToast();
  const queryClient = useQueryClient();
  const [approving, setApproving] = useState(false);
  const [rejectOpen, setRejectOpen] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const isSelf = user?.role !== "ADMIN" && transaction.initiated_by_id === user?.id;
  const initiatorRole = transaction.initiated_by?.role;
  const canDecide = (() => {
    if (!user) return false;
    if (user.role === "ADMIN") return true;
    if (user.role === "STAFF") {
      return (
        (transaction.type === "DEPOSIT" || transaction.type === "WITHDRAWAL") &&
        initiatorRole === "CONSUMER"
      );
    }
    if (user.role === "MANAGER") {
      return initiatorRole !== "MANAGER" && initiatorRole !== "ADMIN";
    }
    return false;
  })();
  const blocked = isSelf || !canDecide;
  const blockedReason = isSelf
    ? "Awaiting another approver"
    : !canDecide
      ? "Manager decision required"
      : null;

  async function approve() {
    if (blocked) return;
    setApproving(true);
    setError(null);
    try {
      await transactionsApi.approve(transaction.id);
      toast({
        title: "Approved",
        description: `${transaction.reference_id} is now completed.`,
        variant: "success",
      });
      await Promise.all([
        queryClient.invalidateQueries({ queryKey: ["transactions"] }),
        queryClient.invalidateQueries({ queryKey: ["accounts"] }),
        queryClient.invalidateQueries({ queryKey: ["dashboard"] }),
        queryClient.invalidateQueries({ queryKey: ["audit"] }),
      ]);
    } catch (caught) {
      setError(caught instanceof ApiError ? caught.message : "Approval failed.");
    } finally {
      setApproving(false);
    }
  }

  async function reject(reason: string) {
    await transactionsApi.reject(transaction.id, reason);
    toast({
      title: "Rejected",
      description: `${transaction.reference_id} was marked failed.`,
      variant: "warning",
    });
    await Promise.all([
      queryClient.invalidateQueries({ queryKey: ["transactions"] }),
      queryClient.invalidateQueries({ queryKey: ["accounts"] }),
      queryClient.invalidateQueries({ queryKey: ["dashboard"] }),
      queryClient.invalidateQueries({ queryKey: ["audit"] }),
    ]);
  }

  return (
    <div className="flex flex-col items-end gap-space-3">
      {error ? <span className="text-[11px] text-destructive">{error}</span> : null}
      {blockedReason ? (
        <span className="text-[11px] text-warning">{blockedReason}</span>
      ) : null}
      {!blocked ? (
        <div className="flex items-center gap-space-3">
          <Button
            size="sm"
            variant="success"
            onClick={approve}
            loading={approving}
            aria-label={`Approve ${transaction.reference_id}`}
          >
            <CheckCircle2 aria-hidden="true" className="size-3.5" />
            Approve
          </Button>
          <Button
            size="sm"
            variant="outline"
            onClick={() => setRejectOpen(true)}
            aria-label={`Reject ${transaction.reference_id}`}
          >
            <XCircle aria-hidden="true" className="size-3.5" />
            Reject
          </Button>
        </div>
      ) : null}
      <ReasonDialog
        open={rejectOpen}
        onOpenChange={setRejectOpen}
        title="Reject this transaction"
        description={`Reference ${transaction.reference_id} will be marked failed. Funds will not move.`}
        confirmLabel="Reject transaction"
        placeholder="Explain why this transaction is being rejected…"
        tone="danger"
        onSubmit={reject}
      />
    </div>
  );
}

export default function ApprovalsPage() {
  const [page, setPage] = useState(1);

  const approvalsQuery = useQuery({
    queryKey: ["transactions", "approvals", page],
    queryFn: () =>
      transactionsApi.list({
        page,
        page_size: 20,
        status: "PENDING",
      }),
    placeholderData: keepPreviousData,
    refetchInterval: 30_000,
  });

  const columns = useMemo<ColumnDef<Transaction, unknown>[]>(
    () => [
      {
        accessorKey: "reference_id",
        header: "Reference",
        cell: ({ row }) => (
          <div className="flex flex-col gap-space-2">
            <span className="font-mono text-[11px] tracking-wide text-ink-secondary">
              {row.original.reference_id}
            </span>
            <span className="text-[11px] text-ink-tertiary">
              {formatDateTime(row.original.created_at)}
            </span>
          </div>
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
        id: "destination",
        header: "Destination",
        enableSorting: false,
        cell: ({ row }) => (
          <span className="font-mono text-[11px] text-ink-tertiary">
            {row.original.to_account?.account_number ??
              row.original.from_account?.account_number ??
              "Cash"}
          </span>
        ),
      },
      {
        id: "initiator",
        header: "Initiated by",
        accessorFn: (row) => row.initiated_by?.full_name ?? "",
        cell: ({ row }) => (
          <div className="flex flex-col gap-space-2">
            <span className="text-sm text-ink-secondary">
              {row.original.initiated_by?.full_name ?? "—"}
            </span>
            <span className="text-[11px] text-ink-tertiary">
              {row.original.initiated_by?.email ?? ""}
            </span>
          </div>
        ),
      },
      {
        id: "actions",
        header: "Decision",
        enableSorting: false,
        cell: ({ row }) => <ApprovalActions transaction={row.original} />,
      },
    ],
    [],
  );

  const result = approvalsQuery.data;

  return (
    <div className="flex flex-col gap-8">
      <PageHeader
        eyebrow="Controls"
        title="Approval queue"
        description="Consumer cash requests and high-value movements wait here. Staff decide consumer deposits and withdrawals; managers review everything staff and consumers submit. Nobody approves their own entry."
        actions={
          <Button
            variant="outline"
            size="sm"
            onClick={() => approvalsQuery.refetch()}
            loading={approvalsQuery.isFetching}
          >
            <RefreshCw aria-hidden="true" className="size-4" />
            Refresh
          </Button>
        }
      />

      <div className="flex flex-wrap items-center gap-space-8 rounded-lg border border-border bg-card p-space-8">
        <span className="inline-flex size-10 items-center justify-center rounded-md bg-warning/10 text-warning">
          <ClipboardCheck aria-hidden="true" className="size-5" />
        </span>
        <div className="flex flex-col gap-space-2">
          <p className="text-xs uppercase tracking-[0.12em] text-ink-tertiary">
            Awaiting decision
          </p>
          <p className="text-4xl font-semibold tracking-tight text-ink-secondary">
            {result?.total ?? 0}
          </p>
        </div>
        <p className="max-w-xl text-xs leading-relaxed text-ink-tertiary">
          Approving posts the movement to the ledger and updates balances immediately. Rejecting
          leaves balances untouched and records the reason in the audit trail. Staff can decide
          consumer deposit and withdrawal requests; larger or staff-initiated items need a manager.
          The queue refreshes automatically every 30 seconds.
        </p>
      </div>

      {approvalsQuery.isError ? (
        <Alert variant="error" title="Queue unavailable">
          The approval queue could not be loaded. Refresh the page to try again.
        </Alert>
      ) : (
        <DataTable
          columns={columns}
          data={result?.items ?? []}
          caption="Transactions pending approval"
          isLoading={approvalsQuery.isLoading}
          emptyTitle="Queue is clear"
          emptyDescription="There are no high-value transactions waiting for a decision."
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
    </div>
  );
}
