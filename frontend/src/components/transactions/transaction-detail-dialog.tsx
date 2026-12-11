import { useState, type ReactNode } from "react";
import { useQueryClient } from "@tanstack/react-query";
import {
  ArrowDownLeft,
  ArrowLeftRight,
  ArrowRightLeft,
  ArrowUpRight,
  CheckCircle2,
  RotateCcw,
  XCircle,
} from "lucide-react";

import { ReasonDialog } from "@/components/confirm-reason-dialog";
import { StatusBadge } from "@/components/status-badge";
import { Alert } from "@/components/ui/alert";
import { Button } from "@/components/ui/button";
import { Dialog } from "@/components/ui/dialog";
import { useAuth } from "@/contexts/AuthContext";
import { useToast } from "@/contexts/ToastContext";
import { ApiError, transactionsApi } from "@/lib/api";
import type { Transaction } from "@/lib/types";
import { formatDateTime, formatMoney, humanize } from "@/lib/utils";

function DetailRow({ label, children }: { label: string; children: ReactNode }) {
  return (
    <div className="flex items-start justify-between gap-space-8 border-b border-border/70 py-space-6 last:border-0">
      <dt className="text-xs uppercase tracking-[0.08em] text-ink-tertiary">{label}</dt>
      <dd className="text-right text-sm text-ink-secondary">{children}</dd>
    </div>
  );
}

export function TransactionDetailDialog({
  transaction,
  onOpenChange,
  onChanged,
}: {
  transaction: Transaction | null;
  onOpenChange: (open: boolean) => void;
  onChanged?: () => void;
}) {
  const { user } = useAuth();
  const { toast } = useToast();
  const queryClient = useQueryClient();
  const [busy, setBusy] = useState<"approve" | null>(null);
  const [reasonAction, setReasonAction] = useState<"reject" | "reverse" | null>(null);
  const [error, setError] = useState<string | null>(null);

  if (!transaction) return null;

  const isApprover = user?.role === "ADMIN" || user?.role === "MANAGER";
  const isPending = transaction.status === "PENDING";
  const isCompleted = transaction.status === "COMPLETED";
  const isSelf = transaction.initiated_by_id === user?.id;
  const selfApprovalBlocked = user?.role === "MANAGER" && isSelf;
  const canApprove = isApprover && isPending && !selfApprovalBlocked;
  const canReverse = isApprover && isCompleted && !transaction.reversal_of_id;

  const TypeIcon =
    transaction.type === "DEPOSIT"
      ? ArrowDownLeft
      : transaction.type === "WITHDRAWAL"
        ? ArrowUpRight
        : ArrowLeftRight;

  async function refresh() {
    await Promise.all([
      queryClient.invalidateQueries({ queryKey: ["transactions"] }),
      queryClient.invalidateQueries({ queryKey: ["accounts"] }),
      queryClient.invalidateQueries({ queryKey: ["dashboard"] }),
      queryClient.invalidateQueries({ queryKey: ["audit"] }),
    ]);
    onChanged?.();
  }

  async function handleApprove() {
    setBusy("approve");
    setError(null);
    try {
      await transactionsApi.approve(transaction!.id);
      toast({
        title: "Transaction approved",
        description: `Reference ${transaction!.reference_id} is now completed.`,
        variant: "success",
      });
      await refresh();
      onOpenChange(false);
    } catch (caught) {
      setError(
        caught instanceof ApiError ? caught.message : "The transaction could not be approved.",
      );
    } finally {
      setBusy(null);
    }
  }

  async function handleReject(reason: string) {
    await transactionsApi.reject(transaction!.id, reason);
    toast({
      title: "Transaction rejected",
      description: `Reference ${transaction!.reference_id} was marked failed.`,
      variant: "warning",
    });
    await refresh();
  }

  async function handleReverse(reason: string) {
    await transactionsApi.reverse(transaction!.id, reason);
    toast({
      title: "Reversal posted",
      description: `A linked reversal for ${transaction!.reference_id} was written to the ledger.`,
      variant: "success",
    });
    await refresh();
  }

  return (
    <>
      <Dialog
        open={transaction !== null}
        onOpenChange={onOpenChange}
        title="Transaction detail"
        description={`Reference ${transaction.reference_id}`}
        footer={
          <>
            {canApprove ? (
              <Button
                type="button"
                variant="success"
                onClick={handleApprove}
                loading={busy === "approve"}
              >
                <CheckCircle2 aria-hidden="true" className="size-4" />
                Approve
              </Button>
            ) : null}
            {isApprover && isPending ? (
              <Button
                type="button"
                variant="outline"
                onClick={() => setReasonAction("reject")}
              >
                <XCircle aria-hidden="true" className="size-4" />
                Reject
              </Button>
            ) : null}
            {canReverse ? (
              <Button
                type="button"
                variant="outline"
                onClick={() => setReasonAction("reverse")}
              >
                <RotateCcw aria-hidden="true" className="size-4" />
                Reverse
              </Button>
            ) : null}
            <Button type="button" variant="outline" onClick={() => onOpenChange(false)}>
              Close
            </Button>
          </>
        }
      >
        <div className="flex flex-col gap-space-8">
          {error ? (
            <Alert variant="error" title="Action failed">
              {error}
            </Alert>
          ) : null}

          {selfApprovalBlocked ? (
            <Alert variant="warning" title="Four-eyes control">
              You cannot approve a transaction you initiated. Ask another manager or an
              administrator to review it.
            </Alert>
          ) : null}

          {transaction.status === "FAILED" && transaction.failure_reason ? (
            <Alert variant="error" title="Rejection reason">
              {transaction.failure_reason}
            </Alert>
          ) : null}

          {transaction.reversal_of_id ? (
            <Alert variant="info" title="Reversal entry">
              This ledger entry reverses an earlier transaction and is permanently linked to it.
            </Alert>
          ) : null}

          <div className="flex items-center justify-between gap-space-6 rounded-lg border border-border bg-surface-base/40 p-space-8">
            <div className="flex items-center gap-space-6">
              <span className="inline-flex size-10 items-center justify-center rounded-md bg-brand-accent/10 text-brand-accent">
                <TypeIcon aria-hidden="true" className="size-5" />
              </span>
              <div>
                <p className="text-xs uppercase tracking-[0.12em] text-ink-tertiary">
                  {humanize(transaction.type)}
                </p>
                <p className="mt-space-2 text-4xl font-semibold tracking-tight text-ink-secondary">
                  {formatMoney(transaction.amount)}
                </p>
              </div>
            </div>
            <StatusBadge value={transaction.status} />
          </div>

          <dl className="flex flex-col">
            <DetailRow label="Created">
              {formatDateTime(transaction.created_at)}
            </DetailRow>
            <DetailRow label="Description">
              {transaction.description ?? "—"}
            </DetailRow>
            <DetailRow label="From account">
              {transaction.from_account ? (
                <span className="font-mono text-xs">{transaction.from_account.account_number}</span>
              ) : (
                "Cash / external"
              )}
            </DetailRow>
            <DetailRow label="To account">
              {transaction.to_account ? (
                <span className="font-mono text-xs">{transaction.to_account.account_number}</span>
              ) : (
                "Cash / external"
              )}
            </DetailRow>
            <DetailRow label="Initiated by">
              {transaction.initiated_by?.full_name ?? "—"}
              <span className="block text-[11px] text-ink-tertiary">
                {transaction.initiated_by?.email}
              </span>
            </DetailRow>
            <DetailRow label="Approved by">
              {transaction.approved_by?.full_name ?? "Not required / pending"}
              {transaction.approved_at ? (
                <span className="block text-[11px] text-ink-tertiary">
                  {formatDateTime(transaction.approved_at)}
                </span>
              ) : null}
            </DetailRow>
            <DetailRow label="Idempotency key">
              <span className="break-all font-mono text-[11px]">{transaction.idempotency_key}</span>
            </DetailRow>
            {transaction.reversal_of_id ? (
              <DetailRow label="Reverses">
                <span className="break-all font-mono text-[11px]">
                  {transaction.reversal_of_id}
                </span>
              </DetailRow>
            ) : null}
          </dl>

          <div className="flex items-start gap-space-6 rounded-md border border-border bg-surface-base/40 p-space-7 text-xs leading-relaxed text-ink-tertiary">
            <ArrowRightLeft aria-hidden="true" className="mt-space-1 size-4 shrink-0 text-brand-accent" />
            <p>
              Ledger entries are never edited or deleted. Approvals, rejections, and reversals are
              recorded as new audited events.
            </p>
          </div>
        </div>
      </Dialog>

      <ReasonDialog
        open={reasonAction === "reject"}
        onOpenChange={(open) => setReasonAction(open ? "reject" : null)}
        title="Reject this transaction"
        description={`Reference ${transaction.reference_id} will be marked failed and the amount will not move.`}
        confirmLabel="Reject transaction"
        placeholder="Explain why this transaction is being rejected…"
        tone="danger"
        onSubmit={handleReject}
      />

      <ReasonDialog
        open={reasonAction === "reverse"}
        onOpenChange={(open) => setReasonAction(open ? "reverse" : null)}
        title="Reverse this transaction"
        description={`A new linked ledger entry will move ${formatMoney(
          transaction.amount,
        )} back. The original entry stays immutable.`}
        confirmLabel="Post reversal"
        placeholder="Explain why this transaction is being reversed…"
        onSubmit={handleReverse}
      />
    </>
  );
}
