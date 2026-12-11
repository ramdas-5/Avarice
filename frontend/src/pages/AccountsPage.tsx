import { useMemo, useState } from "react";
import { keepPreviousData, useQuery } from "@tanstack/react-query";
import type { ColumnDef } from "@tanstack/react-table";
import { ExternalLink, Plus, Search, Wallet } from "lucide-react";
import { Link } from "react-router-dom";

import { OpenAccountDialog } from "@/components/accounts/open-account-dialog";
import { DataTable } from "@/components/data-table";
import { PageHeader } from "@/components/page-header";
import { StatusBadge } from "@/components/status-badge";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Select } from "@/components/ui/select";
import { useAuth } from "@/contexts/AuthContext";
import { useDebouncedValue } from "@/hooks/useDebouncedValue";
import { accountsApi } from "@/lib/api";
import type { Account, AccountStatus, AccountType } from "@/lib/types";
import { formatDate, formatMoney } from "@/lib/utils";

const PAGE_SIZE = 20;

export default function AccountsPage() {
  const { user } = useAuth();
  const isConsumer = user?.role === "CONSUMER";
  const canOpen =
    user?.role === "ADMIN" || user?.role === "MANAGER" || user?.role === "STAFF";

  const [search, setSearch] = useState("");
  const debouncedSearch = useDebouncedValue(search, 350);
  const [status, setStatus] = useState<AccountStatus | "">("");
  const [accountType, setAccountType] = useState<AccountType | "">("");
  const [page, setPage] = useState(1);
  const [openDialog, setOpenDialog] = useState(false);

  const accountsQuery = useQuery({
    queryKey: [
      "accounts",
      "list",
      { page, search: debouncedSearch, status, accountType },
    ],
    queryFn: () =>
      accountsApi.list({
        page,
        page_size: PAGE_SIZE,
        q: debouncedSearch || undefined,
        status: status || undefined,
        account_type: accountType || undefined,
      }),
    placeholderData: keepPreviousData,
  });

  const columns = useMemo<ColumnDef<Account, unknown>[]>(
    () => [
      {
        accessorKey: "account_number",
        header: "Account",
        cell: ({ row }) => (
          <div className="flex flex-col gap-space-2">
            <span className="font-mono text-xs tracking-wider text-ink-secondary">
              {row.original.account_number}
            </span>
            <span className="text-[11px] text-ink-tertiary">{row.original.currency}</span>
          </div>
        ),
      },
      {
        id: "holder",
        header: "Holder",
        accessorFn: (row) => row.user?.full_name ?? "",
        cell: ({ row }) => (
          <div className="flex flex-col gap-space-2">
            <span className="text-sm text-ink-secondary">
              {row.original.user?.full_name ?? "Account holder"}
            </span>
            <span className="text-[11px] text-ink-tertiary">
              {row.original.user?.email ?? "—"}
            </span>
          </div>
        ),
      },
      {
        accessorKey: "account_type",
        header: "Product",
        cell: ({ row }) => <StatusBadge value={row.original.account_type} />,
      },
      {
        accessorKey: "balance",
        header: "Balance",
        cell: ({ row }) => (
          <span className="font-semibold text-ink-secondary">
            {formatMoney(row.original.balance, row.original.currency)}
          </span>
        ),
      },
      {
        accessorKey: "daily_transfer_limit",
        header: "Daily limit",
        cell: ({ row }) => (
          <span className="text-ink-tertiary">
            {formatMoney(row.original.daily_transfer_limit, row.original.currency)}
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
        header: "Opened",
        cell: ({ row }) => (
          <span className="text-ink-tertiary">{formatDate(row.original.created_at)}</span>
        ),
      },
      {
        id: "actions",
        header: "Actions",
        enableSorting: false,
        cell: ({ row }) => (
          <Button asChild variant="outline" size="sm">
            <Link to={`/accounts/${row.original.id}`}>
              Open
              <ExternalLink aria-hidden="true" className="size-3.5" />
            </Link>
          </Button>
        ),
      },
    ],
    [],
  );

  const result = accountsQuery.data;

  return (
    <div className="flex flex-col gap-8">
      <PageHeader
        eyebrow={isConsumer ? "Personal banking" : "Banking operations"}
        title={isConsumer ? "My accounts" : "Account directory"}
        description={
          isConsumer
            ? "Every account issued to you, with live balances and product details."
            : "Search the portfolio, inspect balances, and open new accounts for verified customers."
        }
        actions={
          canOpen ? (
            <Button size="sm" onClick={() => setOpenDialog(true)}>
              <Plus aria-hidden="true" className="size-4" />
              Open account
            </Button>
          ) : undefined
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
            placeholder="Search account number, holder, or email"
            aria-label="Search accounts"
            className="pl-10"
          />
        </div>
        <div className="grid gap-space-6 sm:grid-cols-2 lg:w-80">
          <Select
            value={status}
            onChange={(event) => {
              setStatus(event.target.value as AccountStatus | "");
              setPage(1);
            }}
            aria-label="Filter by status"
          >
            <option value="">All statuses</option>
            <option value="ACTIVE">Active</option>
            <option value="FROZEN">Frozen</option>
            <option value="CLOSED">Closed</option>
          </Select>
          <Select
            value={accountType}
            onChange={(event) => {
              setAccountType(event.target.value as AccountType | "");
              setPage(1);
            }}
            aria-label="Filter by product"
          >
            <option value="">All products</option>
            <option value="SAVINGS">Savings</option>
            <option value="CHECKING">Checking</option>
          </Select>
        </div>
      </div>

      {accountsQuery.isError ? (
        <div className="rounded-lg border border-destructive/30 bg-destructive/5 p-space-8 text-sm text-ink-secondary">
          Accounts could not be loaded. Refresh the page or try a different filter.
        </div>
      ) : (
        <DataTable
          columns={columns}
          data={result?.items ?? []}
          caption="Bank accounts"
          isLoading={accountsQuery.isLoading}
          emptyTitle={isConsumer ? "No accounts yet" : "No accounts match"}
          emptyDescription={
            isConsumer
              ? "Your branch will open an account after KYC verification."
              : "Adjust the filters, or open a new account for a verified customer."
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
          rowClassName={(row) => (row.status === "CLOSED" ? "opacity-60" : undefined)}
        />
      )}

      {!isConsumer && result && result.total === 0 && !search && !status && !accountType ? (
        <div className="flex items-center gap-space-6 rounded-lg border border-dashed border-border p-space-8 text-sm text-ink-tertiary">
          <Wallet aria-hidden="true" className="size-4 text-brand-accent" />
          The portfolio is empty. Open the first account to begin posting ledger activity.
        </div>
      ) : null}

      <OpenAccountDialog open={openDialog} onOpenChange={setOpenDialog} />
    </div>
  );
}
