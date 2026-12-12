import { useState } from "react";
import { useQuery } from "@tanstack/react-query";
import {
  Banknote,
  Building2,
  CreditCard,
  Landmark,
  PiggyBank,
  RefreshCw,
  ScrollText,
} from "lucide-react";

import { PageHeader } from "@/components/page-header";
import { StatCard } from "@/components/stat-card";
import { Alert } from "@/components/ui/alert";
import { Button } from "@/components/ui/button";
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
import { reportsApi } from "@/lib/api";
import { formatMoney, humanize } from "@/lib/utils";

export default function ReportsPage() {
  const [days, setDays] = useState(30);

  const query = useQuery({
    queryKey: ["reports", days],
    queryFn: () => reportsApi.summary(days),
    refetchInterval: 60_000,
  });

  const totals = query.data?.totals;
  const maxType = Math.max(1, ...(query.data?.request_types ?? []).map((item) => item.count));

  return (
    <div className="flex flex-col gap-8">
      <PageHeader
        eyebrow="Analytics"
        title="Financial reports"
        description="Live figures from the database for your role and branch scope. All values come from the ledger and product tables."
        actions={
          <div className="flex flex-wrap items-end gap-space-4">
            <div className="flex w-full max-w-[180px] flex-col gap-space-3">
              <Label htmlFor="report-window">Window</Label>
              <Select
                id="report-window"
                value={String(days)}
                onChange={(event) => setDays(Number(event.target.value))}
              >
                <option value="7">Last 7 days</option>
                <option value="30">Last 30 days</option>
                <option value="90">Last 90 days</option>
                <option value="365">Last 365 days</option>
              </Select>
            </div>
            <Button
              variant="outline"
              size="sm"
              onClick={() => query.refetch()}
              loading={query.isFetching}
            >
              <RefreshCw aria-hidden="true" className="size-4" />
              Refresh
            </Button>
          </div>
        }
      />

      {query.isError ? (
        <Alert variant="error" title="Reports unavailable">
          The report could not be loaded. Refresh the page to try again.
        </Alert>
      ) : null}

      <div className="grid gap-space-6 sm:grid-cols-2 xl:grid-cols-4">
        <StatCard
          icon={ScrollText}
          label="Requests pending"
          value={String(totals?.requests_pending ?? 0)}
          hint={`${totals?.requests_completed ?? 0} completed · ${totals?.requests_rejected ?? 0} rejected`}
          tone="warning"
        />
        <StatCard
          icon={Banknote}
          label="Loans disbursed"
          value={formatMoney(totals?.loans_disbursed ?? "0", "USD", { compact: true })}
          hint={`${formatMoney(totals?.loans_outstanding ?? "0", "USD", { compact: true })} outstanding`}
          tone="accent"
        />
        <StatCard
          icon={PiggyBank}
          label="Fixed deposits"
          value={formatMoney(totals?.fixed_deposits_principal ?? "0", "USD", { compact: true })}
          hint={`${totals?.fixed_deposits_active ?? 0} active · ${totals?.recurring_deposits_active ?? 0} recurring`}
          tone="success"
        />
        <StatCard
          icon={CreditCard}
          label="Cards issued"
          value={String(totals?.cards_total ?? 0)}
          hint={`${totals?.cards_active ?? 0} active`}
        />
      </div>

      <section className="flex flex-col gap-space-6">
        <div className="flex items-center gap-space-6">
          <span className="inline-flex size-9 items-center justify-center rounded-md bg-brand-accent/10 text-brand-accent">
            <Landmark aria-hidden="true" className="size-4" />
          </span>
          <h2 className="text-2xl font-semibold text-ink-secondary">Requests by type</h2>
        </div>
        {(query.data?.request_types ?? []).length === 0 ? (
          <p className="text-sm text-ink-tertiary">
            {query.isLoading ? "Loading…" : "No service requests recorded yet."}
          </p>
        ) : (
          <ul className="flex flex-col gap-space-4 rounded-lg border border-border bg-card p-space-8">
            {(query.data?.request_types ?? []).map((item) => (
              <li key={item.key} className="flex flex-col gap-space-3">
                <div className="flex items-center justify-between gap-space-6 text-xs">
                  <span className="text-ink-secondary">{humanize(item.key)}</span>
                  <span className="text-ink-tertiary">{item.count}</span>
                </div>
                <div className="h-2 w-full overflow-hidden rounded-sm bg-surface-muted">
                  <div
                    aria-hidden="true"
                    className="h-full rounded-sm bg-brand-accent"
                    style={{ width: `${Math.round((item.count / maxType) * 100)}%` }}
                  />
                </div>
              </li>
            ))}
          </ul>
        )}
      </section>

      <section className="flex flex-col gap-space-6">
        <div className="flex items-center gap-space-6">
          <span className="inline-flex size-9 items-center justify-center rounded-md bg-brand-accent/10 text-brand-accent">
            <Building2 aria-hidden="true" className="size-4" />
          </span>
          <h2 className="text-2xl font-semibold text-ink-secondary">Branch performance</h2>
        </div>
        <div className="overflow-hidden rounded-lg border border-border bg-card">
          <Table>
            <caption className="sr-only">Branch performance</caption>
            <TableHeader>
              <TableRow className="hover:bg-transparent">
                <TableHead>Branch</TableHead>
                <TableHead>Code</TableHead>
                <TableHead>People</TableHead>
                <TableHead>Accounts</TableHead>
                <TableHead>Total balance</TableHead>
              </TableRow>
            </TableHeader>
            <TableBody>
              {(query.data?.branches ?? []).map((branch) => (
                <TableRow key={branch.branch_id}>
                  <TableCell className="text-sm">{branch.branch_name}</TableCell>
                  <TableCell className="font-mono text-xs">{branch.branch_code}</TableCell>
                  <TableCell>{branch.consumers}</TableCell>
                  <TableCell>{branch.accounts}</TableCell>
                  <TableCell>{formatMoney(branch.total_balance)}</TableCell>
                </TableRow>
              ))}
              {(query.data?.branches ?? []).length === 0 ? (
                <TableRow>
                  <TableCell colSpan={5} className="text-center text-sm text-ink-tertiary">
                    {query.isLoading ? "Loading branches…" : "No branches configured yet."}
                  </TableCell>
                </TableRow>
              ) : null}
            </TableBody>
          </Table>
        </div>
      </section>

      <p className="text-xs leading-relaxed text-ink-tertiary">
        Decided in the selected window: {totals?.decided_last_period ?? 0} ·
        Escalated: {totals?.escalated_last_period ?? 0}
      </p>
    </div>
  );
}
