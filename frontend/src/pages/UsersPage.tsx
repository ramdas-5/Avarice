import { useMemo, useState } from "react";
import { keepPreviousData, useQuery } from "@tanstack/react-query";
import type { ColumnDef } from "@tanstack/react-table";
import { Search, ShieldCheck, UserPlus, Users } from "lucide-react";

import { DataTable } from "@/components/data-table";
import { PageHeader } from "@/components/page-header";
import { StatusBadge } from "@/components/status-badge";
import { ProvisionUserDialog, UserDetailDialog } from "@/components/users/user-dialogs";
import { Alert } from "@/components/ui/alert";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Select } from "@/components/ui/select";
import { useAuth } from "@/contexts/AuthContext";
import { useDebouncedValue } from "@/hooks/useDebouncedValue";
import { usersApi } from "@/lib/api";
import type { KycStatus, Role, UserPublic } from "@/lib/types";
import { formatDate, initials } from "@/lib/utils";

const PAGE_SIZE = 20;

export default function UsersPage() {
  const { user } = useAuth();
  const canProvision = user?.role === "ADMIN" || user?.role === "MANAGER";

  const [search, setSearch] = useState("");
  const debouncedSearch = useDebouncedValue(search, 350);
  const [role, setRole] = useState<Role | "">("");
  const [kycStatus, setKycStatus] = useState<KycStatus | "">("");
  const [active, setActive] = useState<"true" | "false" | "">("");
  const [page, setPage] = useState(1);
  const [provisionOpen, setProvisionOpen] = useState(false);
  const [selected, setSelected] = useState<UserPublic | null>(null);

  const usersQuery = useQuery({
    queryKey: [
      "users",
      "list",
      { page, search: debouncedSearch, role, kycStatus, active },
    ],
    queryFn: () =>
      usersApi.list({
        page,
        page_size: PAGE_SIZE,
        q: debouncedSearch || undefined,
        role: role || undefined,
        kyc_status: kycStatus || undefined,
        is_active: active === "" ? undefined : active === "true",
      }),
    placeholderData: keepPreviousData,
  });

  const columns = useMemo<ColumnDef<UserPublic, unknown>[]>(
    () => [
      {
        id: "person",
        header: "Person",
        accessorFn: (row) => row.full_name,
        cell: ({ row }) => (
          <div className="flex items-center gap-space-6">
            <span className="inline-flex size-8 shrink-0 items-center justify-center rounded-md bg-brand-accent/10 text-[10px] font-bold text-brand-accent">
              {initials(row.original.full_name)}
            </span>
            <div className="flex min-w-0 flex-col gap-space-2">
              <span className="truncate text-sm font-medium text-ink-secondary">
                {row.original.full_name}
              </span>
              <span className="truncate text-[11px] text-ink-tertiary">
                {row.original.email}
              </span>
            </div>
          </div>
        ),
      },
      {
        accessorKey: "role",
        header: "Role",
        cell: ({ row }) => <StatusBadge value={row.original.role} />,
      },
      {
        accessorKey: "kyc_status",
        header: "KYC",
        cell: ({ row }) => <StatusBadge value={row.original.kyc_status} />,
      },
      {
        id: "account_state",
        header: "State",
        accessorFn: (row) => (row.is_active ? "ACTIVE" : "SUSPENDED"),
        cell: ({ row }) => (
          <StatusBadge value={row.original.is_active ? "ACTIVE" : "SUSPENDED"} />
        ),
      },
      {
        accessorKey: "phone",
        header: "Phone",
        cell: ({ row }) => (
          <span className="text-ink-tertiary">{row.original.phone ?? "—"}</span>
        ),
      },
      {
        accessorKey: "created_at",
        header: "Joined",
        cell: ({ row }) => (
          <span className="text-ink-tertiary">{formatDate(row.original.created_at)}</span>
        ),
      },
      {
        id: "actions",
        header: "",
        enableSorting: false,
        cell: ({ row }) => (
          <Button variant="outline" size="sm" onClick={() => setSelected(row.original)}>
            Manage
          </Button>
        ),
      },
    ],
    [],
  );

  const result = usersQuery.data;

  return (
    <div className="flex flex-col gap-8">
      <PageHeader
        eyebrow="People"
        title={user?.role === "STAFF" ? "Customer directory" : "People & access"}
        description={
          user?.role === "STAFF"
            ? "View the customers you serve and open accounts for verified customers. KYC decisions and credential changes are performed by managers."
            : "Provision identities, verify KYC, rotate credentials, and revoke access."
        }
        actions={
          canProvision ? (
            <Button size="sm" onClick={() => setProvisionOpen(true)}>
              <UserPlus aria-hidden="true" className="size-4" />
              Provision person
            </Button>
          ) : undefined
        }
      />

      {user?.role === "STAFF" ? (
        <Alert variant="info" title="Read-only directory">
          Staff can view consumer records and their own profile, and open accounts from the
          Accounts page for KYC-verified customers. Manager or administrator privileges are
          required for KYC decisions and credential changes.
        </Alert>
      ) : null}

      <div className="flex flex-col gap-space-6 rounded-lg border border-border bg-card p-space-7">
        <div className="relative">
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
            placeholder="Search by name or email"
            aria-label="Search people"
            className="pl-10"
          />
        </div>
        <div className="grid gap-space-6 sm:grid-cols-3">
          <Select
            value={role}
            onChange={(event) => {
              setRole(event.target.value as Role | "");
              setPage(1);
            }}
            aria-label="Filter by role"
          >
            <option value="">All roles</option>
            <option value="ADMIN">Admins</option>
            <option value="MANAGER">Managers</option>
            <option value="STAFF">Staff</option>
            <option value="CONSUMER">Consumers</option>
          </Select>
          <Select
            value={kycStatus}
            onChange={(event) => {
              setKycStatus(event.target.value as KycStatus | "");
              setPage(1);
            }}
            aria-label="Filter by KYC status"
          >
            <option value="">All KYC statuses</option>
            <option value="PENDING">Pending</option>
            <option value="VERIFIED">Verified</option>
            <option value="REJECTED">Rejected</option>
          </Select>
          <Select
            value={active}
            onChange={(event) => {
              setActive(event.target.value as "true" | "false" | "");
              setPage(1);
            }}
            aria-label="Filter by account state"
          >
            <option value="">All states</option>
            <option value="true">Active</option>
            <option value="false">Suspended</option>
          </Select>
        </div>
      </div>

      {usersQuery.isError ? (
        <Alert variant="error" title="Directory unavailable">
          People records could not be loaded. Refresh the page to try again.
        </Alert>
      ) : (
        <DataTable
          columns={columns}
          data={result?.items ?? []}
          caption="People directory"
          isLoading={usersQuery.isLoading}
          emptyTitle="No people match"
          emptyDescription={
            canProvision
              ? "Change the filters or provision the first identity for this branch."
              : "Change the filters to find another customer."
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
          rowClassName={(row) => (row.is_active ? undefined : "opacity-70")}
        />
      )}

      <div className="flex flex-wrap items-center gap-space-8 rounded-lg border border-border bg-card p-space-8 text-xs text-ink-tertiary">
        <span className="inline-flex items-center gap-space-3">
          <ShieldCheck aria-hidden="true" className="size-4 text-brand-accent" />
          Argon2id credentials
        </span>
        <span className="inline-flex items-center gap-space-3">
          <Users aria-hidden="true" className="size-4 text-brand-accent" />
          Role guards enforced server-side
        </span>
        <span>Consumers cannot be promoted to manager from the console.</span>
      </div>

      <ProvisionUserDialog open={provisionOpen} onOpenChange={setProvisionOpen} />
      <UserDetailDialog
        target={selected}
        open={selected !== null}
        onOpenChange={(open) => {
          if (!open) setSelected(null);
        }}
      />
    </div>
  );
}
