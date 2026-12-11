import { useMemo, useState } from "react";
import { keepPreviousData, useQuery } from "@tanstack/react-query";
import type { ColumnDef } from "@tanstack/react-table";
import {
  ArrowDownLeft,
  ArrowLeftRight,
  ArrowUpRight,
  Search,
  Send,
} from "lucide-react";
import { Link } from "react-router-dom";

import { DataTable } from "@/components/data-table";
import { PageHeader } from "@/components/page-header";
import { StatusBadge } from "@/components/status-badge";
import { TransactionDetailDialog } from "@/components/transactions/transaction-detail-dialog";
import {
  CashDialog,
  CashRequestDialog,
  TransferDialog,
} from "@/components/transactions/transaction-dialogs";
import { Alert } from "@/components/ui/alert";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Select } from "@/components/ui/select";
import { useAuth } from "@/contexts/AuthContext";
import { useDebouncedValue } from "@/hooks/useDebouncedValue";
import { transactionsApi } from "@/lib/api";
import type {
  Transaction,
  TransactionStatus,
  TransactionType,
} from "@/lib/types";
import { formatDateTime, formatMoney } from "@/lib/utils";

const PAGE_SIZE = 20;

export default function TransactionsPage() {
  const { user } = useAuth();
  const isTeller =
    user?.role === "ADMIN" || user?.role === "MANAGER" || user?.role === "STAFF";

  const [search, setSearch] = useState("");
  const debouncedSearch = useDebouncedValue(search, 350);
  const [type, setType] = useState<TransactionType | "">("");
  const [status, setStatus] = useState<TransactionStatus | "">("");
  const [page, setPage] = useState(1);
  const [cashMode, setCashMode] = useState<"deposit" | "withdraw" | null>(null);
  const [requestMode, setRequestMode] = useState<"deposit" | "withdraw" | null>(null);
  const [transferOpen, setTransferOpen] = useState(false);
  const [selected, setSelected] = useState<Transaction | null>(null);

  const transactionsQuery = useQuery({
    queryKey: [
      "transactions",
      "list",
      { page, search: debouncedSearch, type, status },
    ],
    queryFn: () =>
      transactionsApi.list({
        page,
        page_size: PAGE_SIZE,
        q: debouncedSearch || undefined,
        type: type || undefined,
        status: status || undefined,
      }),
    placeholderData: keepPreviousData,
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
        id: "routing",
        header: "Routing",
        enableSorting: false,
        cell: ({ row }) => {
          const { from_account, to_account } = row.original;
          return (
            <div className="flex flex-col gap-space-2 text-[11px]">
              <span className="text-ink-secondary">
                <span className="text-ink-tertiary">From </span>
                {from_account ? (
                  <Link
                    to={`/accounts/${from_account.id}`}
                    className="font-mono hover:text-brand-accent"
                  >
                    {from_account.account_number}
                  </Link>
                ) : (
                  <span className="font-mono">Cash</span>
                )}
              </span>
              <span className="text-ink-secondary">
                <span className="text-ink-tertiary">To </span>
                {to_account ? (
                  <Link
                    to={`/accounts/${to_account.id}`}
                    className="font-mono hover:text-brand-accent"
                  >
                    {to_account.account_number}
                  </Link>
                ) : (
                  <span className="font-mono">Cash</span>
                )}
              </span>
            </div>
          );
        },
      },
      {
        accessorKey: "status",
        header: "Status",
        cell: ({ row }) => <StatusBadge value={row.original.status} />,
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
              {row.original.reversal_of_id ? "Reversal entry" : "Original entry"}
            </span>
          </div>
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

  const result = transactionsQuery.data;

  return (
    <div className="flex flex-col gap-8">
      <PageHeader
        eyebrow="Ledger"
        title="Transactions"
        description={
          isTeller
            ? "Post cash movements, route transfers, and review the full ledger history."
            : "Request deposits and withdrawals, send transfers, and follow every entry tied to your accounts."
        }
        actions={
          <>
            <Button asChild variant="outline" size="sm">
              <Link to="/accounts">
                <ArrowLeftRight aria-hidden="true" className="size-4" />
                Accounts
              </Link>
            </Button>
            <Button variant="outline" size="sm" onClick={() => setTransferOpen(true)}>
              <Send aria-hidden="true" className="size-4" />
              Transfer
            </Button>
            {isTeller ? (
              <>
                <Button variant="outline" size="sm" onClick={() => setCashMode("withdraw")}>
                  <ArrowUpRight aria-hidden="true" className="size-4" />
                  Withdraw
                </Button>
                <Button size="sm" onClick={() => setCashMode("deposit")}>
                  <ArrowDownLeft aria-hidden="true" className="size-4" />
                  Deposit
                </Button>
              </>
            ) : (
              <>
                <Button
                  variant="outline"
                  size="sm"
                  onClick={() => setRequestMode("withdraw")}
                >
                  <ArrowUpRight aria-hidden="true" className="size-4" />
                  Request withdrawal
                </Button>
                <Button size="sm" onClick={() => setRequestMode("deposit")}>
                  <ArrowDownLeft aria-hidden="true" className="size-4" />
                  Request deposit
                </Button>
              </>
            )}
          </>
        }
      />

      <div className="flex flex-col gap-space-6 rounded-lg border border-border bg-card p-space-7 lg:flex-row lg:items-center">
        <div className="relative flex-1">
          <Search
            aria-hidden="true"
            className="pointer-events-none absolute left-space-7 top-1/2 size-4 -translate-y-1/2 text-ink-tertiary"
          />
          <Input
            value={search}
            onChange={(event) => {
              setSearch(event.target.value);
              setPage(1);
            }}
            placeholder="Search by transaction reference"
            aria-label="Search transactions"
            className="pl-10"
          />
        </div>
        <div className="grid gap-space-6 sm:grid-cols-2 lg:w-80">
          <Select
            value={type}
            onChange={(event) => {
              setType(event.target.value as TransactionType | "");
              setPage(1);
            }}
            aria-label="Filter by type"
          >
            <option value="">All types</option>
            <option value="DEPOSIT">Deposits</option>
            <option value="WITHDRAWAL">Withdrawals</option>
            <option value="TRANSFER">Transfers</option>
          </Select>
          <Select
            value={status}
            onChange={(event) => {
              setStatus(event.target.value as TransactionStatus | "");
              setPage(1);
            }}
            aria-label="Filter by status"
          >
            <option value="">All statuses</option>
            <option value="PENDING">Pending</option>
            <option value="COMPLETED">Completed</option>
            <option value="FAILED">Failed</option>
            <option value="REVERSED">Reversed</option>
          </Select>
        </div>
      </div>

      {transactionsQuery.isError ? (
        <Alert variant="error" title="Ledger unavailable">
          The transaction ledger could not be loaded. Refresh the page to try again.
        </Alert>
      ) : (
        <DataTable
          columns={columns}
          data={result?.items ?? []}
          caption="Transaction ledger"
          isLoading={transactionsQuery.isLoading}
          emptyTitle="No transactions match"
          emptyDescription="Change the filters or post the first movement from an account."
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
          rowClassName={(row) =>
            row.status === "FAILED" || row.status === "REVERSED" ? "opacity-75" : undefined
          }
        />
      )}

      <CashDialog
        open={cashMode !== null}
        onOpenChange={(open) => setCashMode(open ? cashMode : null)}
        mode={cashMode ?? "deposit"}
      />
      <CashRequestDialog
        open={requestMode !== null}
        onOpenChange={(open) => setRequestMode(open ? requestMode : null)}
        mode={requestMode ?? "deposit"}
      />
      <TransferDialog open={transferOpen} onOpenChange={setTransferOpen} />
      <TransactionDetailDialog
        transaction={selected}
        onOpenChange={(open) => setSelected(open ? selected : null)}
      />
    </div>
  );
}
