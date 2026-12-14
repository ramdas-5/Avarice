import { useState } from "react";
import { useQuery } from "@tanstack/react-query";
import {
  ArrowDownLeft,
  ArrowLeftRight,
  ArrowUpRight,
  Banknote,
  Building2,
  ClipboardCheck,
  Landmark,
  PiggyBank,
  Plus,
  Send,
  TrendingUp,
  Users,
  Wallet,
} from "lucide-react";
import { Link } from "react-router-dom";
import {
  Area,
  AreaChart,
  CartesianGrid,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from "recharts";

import { PageHeader } from "@/components/page-header";
import { StatCard } from "@/components/stat-card";
import { StatusBadge } from "@/components/status-badge";
import {
  CashDialog,
  CashRequestDialog,
  TransferDialog,
} from "@/components/transactions/transaction-dialogs";
import { Alert } from "@/components/ui/alert";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { EmptyState } from "@/components/ui/empty-state";
import { Skeleton } from "@/components/ui/skeleton";
import { useAuth } from "@/contexts/AuthContext";
import { accountsApi, analyticsApi, transactionsApi } from "@/lib/api";
import type { Transaction } from "@/lib/types";
import { formatDate, formatMoney, formatTimeAgo } from "@/lib/utils";

function TrendChart({
  data,
}: {
  data: Array<{ date: string; deposits: number; withdrawals: number; transfers: number }>;
}) {
  return (
    <div className="h-64 w-full min-w-0" role="img" aria-label="Transaction volume over time">
      <ResponsiveContainer width="100%" height="100%">
        <AreaChart data={data} margin={{ top: 8, right: 8, bottom: 0, left: 0 }}>
          <defs>
            <linearGradient id="deposit-fill" x1="0" y1="0" x2="0" y2="1">
              <stop offset="0%" stopColor="var(--chart-2)" stopOpacity={0.35} />
              <stop offset="100%" stopColor="var(--chart-2)" stopOpacity={0.02} />
            </linearGradient>
            <linearGradient id="withdrawal-fill" x1="0" y1="0" x2="0" y2="1">
              <stop offset="0%" stopColor="var(--chart-3)" stopOpacity={0.3} />
              <stop offset="100%" stopColor="var(--chart-3)" stopOpacity={0.02} />
            </linearGradient>
            <linearGradient id="transfer-fill" x1="0" y1="0" x2="0" y2="1">
              <stop offset="0%" stopColor="var(--chart-1)" stopOpacity={0.35} />
              <stop offset="100%" stopColor="var(--chart-1)" stopOpacity={0.02} />
            </linearGradient>
          </defs>
          <CartesianGrid stroke="var(--border)" strokeDasharray="3 3" vertical={false} />
          <XAxis
            dataKey="date"
            tick={{ fill: "var(--color-text-tertiary)", fontSize: 11 }}
            tickLine={false}
            axisLine={{ stroke: "var(--border)" }}
            interval="preserveStartEnd"
            minTickGap={24}
          />
          <YAxis
            tick={{ fill: "var(--color-text-tertiary)", fontSize: 11 }}
            tickLine={false}
            axisLine={false}
            width={56}
            tickFormatter={(value: number) =>
              Math.abs(value) >= 1000 ? `${Math.round(value / 1000)}k` : String(value)
            }
          />
          <Tooltip
            cursor={{ stroke: "var(--border)" }}
            contentStyle={{
              background: "var(--card)",
              border: "1px solid var(--border)",
              borderRadius: "var(--radius-sm)",
              fontSize: 12,
              color: "var(--color-text-secondary)",
            }}
            labelStyle={{ color: "var(--color-text-tertiary)" }}
            formatter={(value) => formatMoney(Number(value))}
          />
          <Area
            type="monotone"
            dataKey="deposits"
            name="Deposits"
            stroke="var(--chart-2)"
            fill="url(#deposit-fill)"
            strokeWidth={2}
          />
          <Area
            type="monotone"
            dataKey="withdrawals"
            name="Withdrawals"
            stroke="var(--chart-3)"
            fill="url(#withdrawal-fill)"
            strokeWidth={2}
          />
          <Area
            type="monotone"
            dataKey="transfers"
            name="Transfers"
            stroke="var(--chart-1)"
            fill="url(#transfer-fill)"
            strokeWidth={2}
          />
        </AreaChart>
      </ResponsiveContainer>
    </div>
  );
}

function RecentTransactions({ items }: { items: Transaction[] }) {
  if (items.length === 0) {
    return (
      <EmptyState
        icon={ArrowLeftRight}
        title="No transactions yet"
        description="Posted deposits, withdrawals, and transfers will appear here."
        className="py-10"
      />
    );
  }

  return (
    <ul className="divide-y divide-border">
      {items.map((transaction) => {
        const Icon =
          transaction.type === "DEPOSIT"
            ? ArrowDownLeft
            : transaction.type === "WITHDRAWAL"
              ? ArrowUpRight
              : ArrowLeftRight;
        return (
          <li key={transaction.id} className="flex items-center gap-space-6 py-space-7 first:pt-0 last:pb-0">
            <span className="inline-flex size-8 shrink-0 items-center justify-center rounded-md border border-border bg-surface-muted text-ink-tertiary">
              <Icon aria-hidden="true" className="size-4" />
            </span>
            <div className="min-w-0 flex-1">
              <p className="truncate text-sm font-medium text-ink-secondary">
                {transaction.description ?? `${transaction.type.toLowerCase()} transaction`}
              </p>
              <p className="mt-space-2 truncate text-xs text-ink-tertiary">
                {transaction.reference_id} · {formatTimeAgo(transaction.created_at)}
              </p>
            </div>
            <div className="flex shrink-0 flex-col items-end gap-space-3">
              <p className="text-sm font-semibold text-ink-secondary">
                {formatMoney(transaction.amount)}
              </p>
              <StatusBadge value={transaction.status} />
            </div>
          </li>
        );
      })}
    </ul>
  );
}

function StaffDashboard() {
  const { user } = useAuth();
  const [days, setDays] = useState(14);
  const [cashMode, setCashMode] = useState<"deposit" | "withdraw" | null>(null);
  const [transferOpen, setTransferOpen] = useState(false);

  const dashboardQuery = useQuery({
    queryKey: ["dashboard", days],
    queryFn: () => analyticsApi.dashboard(days),
  });

  if (dashboardQuery.isError) {
    return (
      <div className="flex flex-col gap-8">
        <PageHeader
          eyebrow="Overview"
          title="Operations dashboard"
          description="Live position across accounts, transactions, and approvals."
        />
        <Alert variant="error" title="Dashboard unavailable">
          The analytics service could not be reached. Refresh the page to try again.
        </Alert>
      </div>
    );
  }

  const data = dashboardQuery.data;
  const isManager = user?.role === "ADMIN" || user?.role === "MANAGER";
  const chartData =
    data?.trend.map((point) => ({
      date: formatDate(point.date),
      deposits: Number(point.deposits),
      withdrawals: Number(point.withdrawals),
      transfers: Number(point.transfers),
    })) ?? [];

  return (
    <div className="flex flex-col gap-8">
      <PageHeader
        eyebrow="Overview"
        title={`Good to see you, ${user?.full_name.split(" ")[0] ?? "there"}`}
        description="Live position across accounts, transaction volume, and the approval queue."
        actions={
          <>
            <Button variant="outline" size="sm" onClick={() => setTransferOpen(true)}>
              <Send aria-hidden="true" className="size-4" />
              Transfer
            </Button>
            <Button variant="outline" size="sm" onClick={() => setCashMode("withdraw")}>
              <ArrowUpRight aria-hidden="true" className="size-4" />
              Withdraw
            </Button>
            <Button size="sm" onClick={() => setCashMode("deposit")}>
              <ArrowDownLeft aria-hidden="true" className="size-4" />
              Deposit
            </Button>
          </>
        }
      />

      <section aria-label="Key indicators" className="grid gap-space-6 sm:grid-cols-2 xl:grid-cols-4">
        {dashboardQuery.isLoading || !data ? (
          Array.from({ length: 4 }).map((_, index) => (
            <Skeleton key={index} className="h-28 rounded-lg" />
          ))
        ) : (
          <>
            <StatCard
              icon={Landmark}
              label="Balances under management"
              value={formatMoney(data.accounts.total_balance, "USD", { compact: true })}
              hint={`${data.accounts.active} active · ${data.accounts.frozen} frozen`}
              tone="accent"
            />
            <StatCard
              icon={TrendingUp}
              label="Volume today"
              value={formatMoney(data.transactions.today_volume, "USD", { compact: true })}
              hint={`${data.transactions.today_count} transactions posted`}
              tone="success"
            />
            <StatCard
              icon={ClipboardCheck}
              label="Pending approvals"
              value={String(data.transactions.pending_approvals)}
              hint="Transaction approvals awaiting a decision"
              tone={data.transactions.pending_approvals > 0 ? "warning" : "default"}
            />
            <StatCard
              icon={isManager ? Users : Building2}
              label={isManager ? "People on the platform" : "Customer accounts"}
              value={String(
                data.users?.total ?? data.accounts.total,
              )}
              hint={
                data.users
                  ? `${data.users.consumers} consumers · ${data.users.staff} staff`
                  : `${data.accounts.total} accounts in scope`
              }
            />
          </>
        )}
      </section>

      <div className="grid gap-8 xl:grid-cols-[1.6fr_1fr]">
        <Card className="min-w-0">
          <CardHeader className="flex-col items-start justify-between gap-space-6 sm:flex-row">
            <div className="flex flex-col gap-space-3">
              <CardTitle>Transaction volume</CardTitle>
              <p className="text-sm text-ink-tertiary">
                Completed value by type across the selected window.
              </p>
            </div>
            <div className="flex items-center gap-space-2 rounded-md border border-border p-space-2">
              {[7, 14, 30].map((option) => (
                <button
                  key={option}
                  type="button"
                  onClick={() => setDays(option)}
                  aria-pressed={days === option}
                  className={
                    days === option
                      ? "rounded-sm bg-brand-accent/15 px-space-6 py-space-3 text-xs font-semibold text-brand-accent"
                      : "rounded-sm px-space-6 py-space-3 text-xs font-medium text-ink-tertiary transition-colors duration-fast hover:text-ink-secondary"
                  }
                >
                  {option}d
                </button>
              ))}
            </div>
          </CardHeader>
          <CardContent>
            {dashboardQuery.isLoading ? (
              <Skeleton className="h-64 w-full" />
            ) : (
              <TrendChart data={chartData} />
            )}
            <div className="mt-space-6 flex flex-wrap items-center gap-space-8 text-xs text-ink-tertiary">
              <span className="inline-flex items-center gap-space-3">
                <span aria-hidden="true" className="size-2 rounded-full bg-chart-2" />
                Deposits
              </span>
              <span className="inline-flex items-center gap-space-3">
                <span aria-hidden="true" className="size-2 rounded-full bg-chart-3" />
                Withdrawals
              </span>
              <span className="inline-flex items-center gap-space-3">
                <span aria-hidden="true" className="size-2 rounded-full bg-chart-1" />
                Transfers
              </span>
            </div>
          </CardContent>
        </Card>

        <Card className="min-w-0">
          <CardHeader>
            <CardTitle>Recent activity</CardTitle>
            <p className="text-sm text-ink-tertiary">The latest ledger movements in your scope.</p>
          </CardHeader>
          <CardContent>
            {dashboardQuery.isLoading ? (
              <div className="flex flex-col gap-space-6">
                {Array.from({ length: 5 }).map((_, index) => (
                  <Skeleton key={index} className="h-10 w-full" />
                ))}
              </div>
            ) : (
              <RecentTransactions items={data?.recent_transactions ?? []} />
            )}
            <Button asChild variant="outline" size="sm" className="mt-space-7 w-full">
              <Link to="/transactions">View all transactions</Link>
            </Button>
          </CardContent>
        </Card>
      </div>

      <div className="grid gap-8 lg:grid-cols-2">
        <Card className="min-w-0">
          <CardHeader>
            <CardTitle>Portfolio mix</CardTitle>
            <p className="text-sm text-ink-tertiary">Accounts by product type.</p>
          </CardHeader>
          <CardContent>
            {data ? (
              <div className="flex flex-col gap-space-6">
                {data.account_types.length === 0 ? (
                  <p className="text-sm text-ink-tertiary">No accounts opened yet.</p>
                ) : (
                  data.account_types.map((point) => {
                    const share =
                      data.accounts.total > 0
                        ? Math.round((point.count / data.accounts.total) * 100)
                        : 0;
                    return (
                      <div key={point.type} className="flex flex-col gap-space-3">
                        <div className="flex items-center justify-between text-xs">
                          <span className="font-medium text-ink-secondary">
                            {point.type === "SAVINGS" ? "Savings" : "Checking"}
                          </span>
                          <span className="text-ink-tertiary">
                            {point.count} · {share}%
                          </span>
                        </div>
                        <div className="h-1.5 w-full overflow-hidden rounded-full bg-foreground/10">
                          <div
                            className="h-full rounded-full bg-brand-accent"
                            style={{ width: `${share}%` }}
                          />
                        </div>
                      </div>
                    );
                  })
                )}
                <div className="mt-space-4 flex items-center justify-between border-t border-border pt-space-7 text-xs">
                  <span className="text-ink-tertiary">Closed accounts</span>
                  <span className="font-semibold text-ink-secondary">
                    {data.accounts.closed}
                  </span>
                </div>
              </div>
            ) : (
              <Skeleton className="h-28 w-full" />
            )}
          </CardContent>
        </Card>

        <Card className="min-w-0">
          <CardHeader>
            <CardTitle>Operational shortcuts</CardTitle>
            <p className="text-sm text-ink-tertiary">Common branch tasks, one click away.</p>
          </CardHeader>
          <CardContent className="grid gap-space-6 sm:grid-cols-2">
            <Button asChild variant="outline" className="justify-start">
              <Link to="/accounts">
                <Wallet aria-hidden="true" className="size-4" />
                Account directory
              </Link>
            </Button>
            <Button asChild variant="outline" className="justify-start">
              <Link to="/transactions">
                <ArrowLeftRight aria-hidden="true" className="size-4" />
                Ledger activity
              </Link>
            </Button>
            {isManager ? (
              <>
                <Button asChild variant="outline" className="justify-start">
                  <Link to="/approvals">
                    <ClipboardCheck aria-hidden="true" className="size-4" />
                    Review approvals
                  </Link>
                </Button>
                <Button asChild variant="outline" className="justify-start">
                  <Link to="/users">
                    <Users aria-hidden="true" className="size-4" />
                    People directory
                  </Link>
                </Button>
              </>
            ) : (
              <Button asChild variant="outline" className="justify-start">
                <Link to="/users">
                  <Users aria-hidden="true" className="size-4" />
                  Customer directory
                </Link>
              </Button>
            )}
          </CardContent>
        </Card>
      </div>

      <CashDialog
        open={cashMode !== null}
        onOpenChange={(open) => setCashMode(open ? cashMode : null)}
        mode={cashMode ?? "deposit"}
      />
      <TransferDialog open={transferOpen} onOpenChange={setTransferOpen} />
    </div>
  );
}

function ConsumerDashboard() {
  const { user } = useAuth();
  const [transferOpen, setTransferOpen] = useState(false);
  const [requestMode, setRequestMode] = useState<"deposit" | "withdraw" | null>(null);

  const accountsQuery = useQuery({
    queryKey: ["accounts", "consumer-overview"],
    queryFn: () => accountsApi.list({ page_size: 100 }),
  });
  const transactionsQuery = useQuery({
    queryKey: ["transactions", "consumer-overview"],
    queryFn: () => transactionsApi.list({ page_size: 8 }),
  });

  const accounts = accountsQuery.data?.items ?? [];
  const totalBalance = accounts.reduce((sum, account) => sum + Number(account.balance), 0);
  const primaryAccount = accounts[0];

  return (
    <div className="flex flex-col gap-8">
      <PageHeader
        eyebrow="Personal banking"
        title={`Welcome back, ${user?.full_name.split(" ")[0] ?? "customer"}`}
        description="Your balances, accounts, and latest activity in one secure view."
        actions={
          <>
            <Button
              variant="outline"
              size="sm"
              onClick={() => setRequestMode("withdraw")}
              disabled={accounts.length === 0}
            >
              <ArrowUpRight aria-hidden="true" className="size-4" />
              Request withdrawal
            </Button>
            <Button
              variant="outline"
              size="sm"
              onClick={() => setRequestMode("deposit")}
              disabled={accounts.length === 0}
            >
              <ArrowDownLeft aria-hidden="true" className="size-4" />
              Request deposit
            </Button>
            <Button
              size="sm"
              onClick={() => setTransferOpen(true)}
              disabled={accounts.length === 0}
            >
              <Send aria-hidden="true" className="size-4" />
              Send money
            </Button>
          </>
        }
      />

      {user?.kyc_status !== "VERIFIED" ? (
        <Alert variant="warning" title="Verification incomplete">
          Your identity is not yet verified. Visit a branch with a government-issued ID to
          complete KYC. Until then, accounts cannot be opened and money cannot be sent.
        </Alert>
      ) : null}

      <section aria-label="Your accounts" className="grid gap-space-6 sm:grid-cols-2 xl:grid-cols-3">
        {accountsQuery.isLoading ? (
          Array.from({ length: 3 }).map((_, index) => (
            <Skeleton key={index} className="h-40 rounded-lg" />
          ))
        ) : accounts.length === 0 ? (
          <div className="sm:col-span-2 xl:col-span-3">
            <Card>
              <EmptyState
                icon={Wallet}
                title="No accounts yet"
                description="Your branch will open an account once your KYC verification is complete. Contact your relationship manager to get started."
              />
            </Card>
          </div>
        ) : (
          <>
            {accounts.map((account) => (
              <Card key={account.id} className="relative overflow-hidden">
                <span
                  aria-hidden="true"
                  className="absolute inset-x-0 top-0 h-px bg-brand-accent/50"
                />
                <CardHeader className="flex-row flex-wrap items-start justify-between gap-space-4">
                  <div className="flex min-w-0 flex-col gap-space-2">
                    <p className="text-xs font-semibold uppercase tracking-[0.12em] text-ink-tertiary">
                      {account.account_type === "SAVINGS" ? "Savings account" : "Checking account"}
                    </p>
                    <p className="wrap-anywhere font-mono text-sm tracking-wider text-ink-secondary">
                      {account.account_number}
                    </p>
                  </div>
                  <StatusBadge value={account.status} />
                </CardHeader>
                <CardContent className="flex flex-col gap-space-6">
                  <div>
                    <p className="text-xs text-ink-tertiary">Available balance</p>
                    <p className="mt-space-2 text-4xl font-semibold tracking-tight text-ink-secondary">
                      {formatMoney(account.balance, account.currency)}
                    </p>
                  </div>
                  <div className="flex flex-wrap items-center justify-between gap-space-4">
                    <span className="inline-flex items-center gap-space-3 text-xs text-ink-tertiary">
                      <PiggyBank aria-hidden="true" className="size-3.5" />
                      Limit {formatMoney(account.daily_transfer_limit, account.currency)}
                    </span>
                    <Button asChild variant="outline" size="sm">
                      <Link to={`/accounts/${account.id}`}>View details</Link>
                    </Button>
                  </div>
                </CardContent>
              </Card>
            ))}
            <Card className="flex flex-col justify-between gap-space-8 bg-gradient-to-br from-brand-accent/15 via-card to-card">
              <CardHeader>
                <span className="inline-flex size-9 items-center justify-center rounded-md bg-brand-accent/15 text-brand-accent">
                  <Landmark aria-hidden="true" className="size-4" />
                </span>
                <CardTitle>Total position</CardTitle>
                <p className="text-sm text-ink-tertiary">
                  Combined balance across {accounts.length} account{accounts.length === 1 ? "" : "s"}.
                </p>
              </CardHeader>
              <CardContent>
                <p className="text-4xl font-semibold tracking-tight text-ink-secondary">
                  {formatMoney(totalBalance)}
                </p>
                <div className="mt-space-6 flex flex-wrap gap-space-6">
                  <Button size="sm" onClick={() => setTransferOpen(true)}>
                    <Send aria-hidden="true" className="size-4" />
                    Send money
                  </Button>
                  {primaryAccount ? (
                    <Button asChild variant="outline" size="sm">
                      <Link to={`/accounts/${primaryAccount.id}`}>Account details</Link>
                    </Button>
                  ) : null}
                </div>
              </CardContent>
            </Card>
          </>
        )}
      </section>

      <div className="grid gap-8 lg:grid-cols-[1.4fr_1fr]">
        <Card className="min-w-0">
          <CardHeader className="flex-row flex-wrap items-start justify-between gap-space-4">
            <div className="flex min-w-0 flex-col gap-space-3">
              <CardTitle>Recent activity</CardTitle>
              <p className="text-sm text-ink-tertiary">Your last eight ledger entries.</p>
            </div>
            <Button asChild variant="ghost" size="sm">
              <Link to="/transactions">View all</Link>
            </Button>
          </CardHeader>
          <CardContent>
            {transactionsQuery.isLoading ? (
              <div className="flex flex-col gap-space-6">
                {Array.from({ length: 5 }).map((_, index) => (
                  <Skeleton key={index} className="h-10 w-full" />
                ))}
              </div>
            ) : (
              <RecentTransactions items={transactionsQuery.data?.items ?? []} />
            )}
          </CardContent>
        </Card>

        <Card className="min-w-0">
          <CardHeader>
            <CardTitle>Need something?</CardTitle>
            <p className="text-sm text-ink-tertiary">
              Most account changes are completed at a branch for your protection.
            </p>
          </CardHeader>
          <CardContent className="flex flex-col gap-space-6">
            <div className="flex items-start gap-space-6 rounded-md border border-border bg-surface-muted p-space-7">
              <Banknote aria-hidden="true" className="mt-space-1 size-4 shrink-0 text-brand-accent" />
              <div>
                <p className="text-sm font-semibold text-ink-secondary">Cash services</p>
                <p className="mt-space-2 text-xs leading-relaxed text-ink-tertiary">
                  Request a deposit or withdrawal here, then collect or hand over the cash at
                  your branch once staff approve it. Bring a valid ID.
                </p>
              </div>
            </div>
            <div className="flex items-start gap-space-6 rounded-md border border-border bg-surface-muted p-space-7">
              <Plus aria-hidden="true" className="mt-space-1 size-4 shrink-0 text-brand-accent" />
              <div>
                <p className="text-sm font-semibold text-ink-secondary">New products</p>
                <p className="mt-space-2 text-xs leading-relaxed text-ink-tertiary">
                  Ask your relationship manager about additional savings or checking accounts.
                </p>
              </div>
            </div>
            <Button asChild variant="outline" size="sm" className="w-full">
              <Link to="/profile">Manage profile &amp; security</Link>
            </Button>
          </CardContent>
        </Card>
      </div>

      <TransferDialog
        open={transferOpen}
        onOpenChange={setTransferOpen}
        defaultFromAccountId={primaryAccount?.id}
      />
      <CashRequestDialog
        open={requestMode !== null}
        onOpenChange={(open) => setRequestMode(open ? requestMode : null)}
        mode={requestMode ?? "deposit"}
        defaultAccountId={primaryAccount?.id}
      />
    </div>
  );
}

export default function DashboardPage() {
  const { user } = useAuth();
  if (user?.role === "CONSUMER") {
    return <ConsumerDashboard />;
  }
  return <StaffDashboard />;
}
