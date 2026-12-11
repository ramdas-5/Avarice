import { useMemo, useState } from "react";
import { keepPreviousData, useQuery } from "@tanstack/react-query";
import type { ColumnDef } from "@tanstack/react-table";
import { Download, ScrollText, Search } from "lucide-react";

import { DataTable } from "@/components/data-table";
import { PageHeader } from "@/components/page-header";
import { Badge } from "@/components/ui/badge";
import { Alert } from "@/components/ui/alert";
import { Button } from "@/components/ui/button";
import { Dialog } from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { Select } from "@/components/ui/select";
import { useDebouncedValue } from "@/hooks/useDebouncedValue";
import { auditApi } from "@/lib/api";
import type { AuditLog, Role } from "@/lib/types";
import { formatDateTime, humanize } from "@/lib/utils";

const PAGE_SIZE = 25;

function csvCell(value: string | null): string {
  if (value === null) return "";
  return `"${value.replace(/"/g, '""')}"`;
}

export default function AuditPage() {
  const [search, setSearch] = useState("");
  const debouncedSearch = useDebouncedValue(search, 350);
  const [targetType, setTargetType] = useState("");
  const [actorRole, setActorRole] = useState<Role | "">("");
  const [page, setPage] = useState(1);
  const [selected, setSelected] = useState<AuditLog | null>(null);

  const auditQuery = useQuery({
    queryKey: ["audit", "list", { page, search: debouncedSearch, targetType, actorRole }],
    queryFn: () =>
      auditApi.list({
        page,
        page_size: PAGE_SIZE,
        q: debouncedSearch || undefined,
        target_type: targetType || undefined,
        actor_role: actorRole || undefined,
      }),
    placeholderData: keepPreviousData,
  });

  const columns = useMemo<ColumnDef<AuditLog, unknown>[]>(
    () => [
      {
        accessorKey: "created_at",
        header: "Timestamp",
        cell: ({ row }) => (
          <span className="whitespace-nowrap text-[11px] text-ink-tertiary">
            {formatDateTime(row.original.created_at)}
          </span>
        ),
      },
      {
        id: "actor",
        header: "Actor",
        accessorFn: (row) => row.actor_name ?? "",
        cell: ({ row }) => (
          <div className="flex flex-col gap-space-2">
            <span className="text-sm text-ink-secondary">
              {row.original.actor_name ?? "System"}
            </span>
            <span className="text-[11px] text-ink-tertiary">
              {row.original.actor_email ?? "—"}
            </span>
          </div>
        ),
      },
      {
        accessorKey: "action",
        header: "Action",
        cell: ({ row }) => (
          <Badge variant="outline" className="font-mono text-[10px] tracking-wide">
            {row.original.action}
          </Badge>
        ),
      },
      {
        id: "target",
        header: "Target",
        enableSorting: false,
        cell: ({ row }) => (
          <div className="flex flex-col gap-space-2">
            <span className="text-xs text-ink-secondary">
              {humanize(row.original.target_type ?? "system")}
            </span>
            <span className="max-w-[14rem] truncate font-mono text-[10px] text-ink-tertiary">
              {row.original.target_id ?? "—"}
            </span>
          </div>
        ),
      },
      {
        accessorKey: "ip_address",
        header: "IP address",
        cell: ({ row }) => (
          <span className="font-mono text-[11px] text-ink-tertiary">
            {row.original.ip_address ?? "—"}
          </span>
        ),
      },
      {
        id: "actions",
        header: "",
        enableSorting: false,
        cell: ({ row }) => (
          <Button variant="ghost" size="sm" onClick={() => setSelected(row.original)}>
            Inspect
          </Button>
        ),
      },
    ],
    [],
  );

  const result = auditQuery.data;

  function handleExport() {
    if (!result) return;
    const header = ["timestamp", "actor", "actor_email", "action", "target_type", "target_id", "ip"];
    const lines = result.items.map((item) =>
      [
        item.created_at,
        item.actor_name,
        item.actor_email,
        item.action,
        item.target_type,
        item.target_id,
        item.ip_address,
      ]
        .map((value) => csvCell(value))
        .join(","),
    );
    const blob = new Blob([[header.join(","), ...lines].join("\n")], {
      type: "text/csv;charset=utf-8;",
    });
    const url = URL.createObjectURL(blob);
    const anchor = document.createElement("a");
    anchor.href = url;
    anchor.download = `avarice-audit-page-${result.page}.csv`;
    anchor.click();
    URL.revokeObjectURL(url);
  }

  const metadata = selected?.metadata_json ?? {};

  return (
    <div className="flex flex-col gap-8">
      <PageHeader
        eyebrow="Administration"
        title="Audit trail"
        description="Append-only record of every privileged action by admins, managers, staff, and consumers. Entries cannot be edited or deleted."
        actions={
          <Button
            variant="outline"
            size="sm"
            onClick={handleExport}
            disabled={!result || result.items.length === 0}
          >
            <Download aria-hidden="true" className="size-4" />
            Export page
          </Button>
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
            placeholder="Search by action code, e.g. TRANSACTION_APPROVED"
            aria-label="Search audit actions"
            className="pl-10"
          />
        </div>
        <Select
          value={targetType}
          onChange={(event) => {
            setTargetType(event.target.value);
            setPage(1);
          }}
          aria-label="Filter by target type"
          className="lg:w-56"
        >
          <option value="">All targets</option>
          <option value="user">Users</option>
          <option value="account">Accounts</option>
          <option value="transaction">Transactions</option>
          <option value="system">System</option>
        </Select>
        <Select
          value={actorRole}
          onChange={(event) => {
            setActorRole(event.target.value as Role | "");
            setPage(1);
          }}
          aria-label="Filter by actor role"
          className="lg:w-56"
        >
          <option value="">All roles</option>
          <option value="ADMIN">Admins</option>
          <option value="MANAGER">Managers</option>
          <option value="STAFF">Staff</option>
          <option value="CONSUMER">Consumers</option>
        </Select>
      </div>

      {auditQuery.isError ? (
        <Alert variant="error" title="Audit trail unavailable">
          The audit log could not be loaded. Only administrators may read this resource.
        </Alert>
      ) : (
        <DataTable
          columns={columns}
          data={result?.items ?? []}
          caption="Audit log entries"
          isLoading={auditQuery.isLoading}
          emptyTitle="No audit entries match"
          emptyDescription="Adjust the search term or target filter."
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

      <p className="flex items-center gap-space-4 text-xs text-ink-tertiary">
        <ScrollText aria-hidden="true" className="size-4 text-brand-accent" />
        Audit records are immutable. Metadata is stored as JSONB and reflects the state at the
        time of the event.
      </p>

      <Dialog
        open={selected !== null}
        onOpenChange={(open) => {
          if (!open) setSelected(null);
        }}
        title="Audit event"
        description={selected ? `${humanize(selected.action)} · ${formatDateTime(selected.created_at)}` : undefined}
        footer={
          <Button variant="outline" onClick={() => setSelected(null)}>
            Close
          </Button>
        }
      >
        {selected ? (
          <div className="flex flex-col gap-space-7">
            <dl className="grid gap-space-6 sm:grid-cols-2">
              <div className="rounded-md border border-border bg-surface-base/30 p-space-6">
                <dt className="text-[11px] uppercase tracking-[0.08em] text-ink-tertiary">Actor</dt>
                <dd className="mt-space-3 text-sm text-ink-secondary">
                  {selected.actor_name ?? "System"}
                  <span className="block text-[11px] text-ink-tertiary">
                    {selected.actor_email ?? "No actor"}
                  </span>
                </dd>
              </div>
              <div className="rounded-md border border-border bg-surface-base/30 p-space-6">
                <dt className="text-[11px] uppercase tracking-[0.08em] text-ink-tertiary">
                  IP address
                </dt>
                <dd className="mt-space-3 font-mono text-sm text-ink-secondary">
                  {selected.ip_address ?? "—"}
                </dd>
              </div>
              <div className="rounded-md border border-border bg-surface-base/30 p-space-6">
                <dt className="text-[11px] uppercase tracking-[0.08em] text-ink-tertiary">
                  Target
                </dt>
                <dd className="mt-space-3 text-sm text-ink-secondary">
                  {humanize(selected.target_type ?? "system")}
                  <span className="mt-space-2 block break-all font-mono text-[10px] text-ink-tertiary">
                    {selected.target_id ?? "—"}
                  </span>
                </dd>
              </div>
              <div className="rounded-md border border-border bg-surface-base/30 p-space-6">
                <dt className="text-[11px] uppercase tracking-[0.08em] text-ink-tertiary">
                  Record ID
                </dt>
                <dd className="mt-space-3 break-all font-mono text-[10px] text-ink-secondary">
                  {selected.id}
                </dd>
              </div>
            </dl>

            <div className="flex flex-col gap-space-4">
              <p className="text-xs font-semibold uppercase tracking-[0.08em] text-ink-tertiary">
                Metadata
              </p>
              <pre className="scrollbar-thin max-h-72 overflow-auto rounded-md border border-border bg-surface-base/60 p-space-7 font-mono text-[11px] leading-relaxed text-ink-secondary">
                {JSON.stringify(metadata, null, 2)}
              </pre>
            </div>
          </div>
        ) : null}
      </Dialog>
    </div>
  );
}
