import { useState } from "react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { Gauge, Plus, RefreshCw } from "lucide-react";

import { PageHeader } from "@/components/page-header";
import { StatusBadge } from "@/components/status-badge";
import { Alert } from "@/components/ui/alert";
import { Button } from "@/components/ui/button";
import { Dialog } from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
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
import { useToast } from "@/contexts/ToastContext";
import {
  ApiError,
  branchesApi,
  describeApiError,
  limitsApi,
} from "@/lib/api";
import type { ApprovalLimit, Role, ServiceRequestType } from "@/lib/types";
import { formatMoney, humanize } from "@/lib/utils";

const REQUEST_TYPES: ServiceRequestType[] = [
  "ACCOUNT_FREEZE",
  "ACCOUNT_UNFREEZE",
  "ACCOUNT_CLOSURE",
  "DEBIT_CARD",
  "CREDIT_CARD",
  "CARD_BLOCK",
  "CARD_UNBLOCK",
  "BILL_PAYMENT",
  "FIXED_DEPOSIT",
  "RECURRING_DEPOSIT",
  "SERVICE_REQUEST",
];

export default function ApprovalLimitsPage() {
  const { toast } = useToast();
  const queryClient = useQueryClient();
  const [open, setOpen] = useState(false);
  const [role, setRole] = useState<Role>("STAFF");
  const [requestType, setRequestType] = useState<ServiceRequestType>("BILL_PAYMENT");
  const [maximum, setMaximum] = useState("");
  const [branchId, setBranchId] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);
  const [busyId, setBusyId] = useState<string | null>(null);

  const limitsQuery = useQuery({
    queryKey: ["approval-limits"],
    queryFn: () => limitsApi.list({ page_size: 100 }),
  });

  const branchesQuery = useQuery({
    queryKey: ["branches"],
    queryFn: () => branchesApi.list({ page_size: 100 }),
  });

  async function create() {
    if (!maximum) {
      setError("Enter the maximum amount this role may approve.");
      return;
    }
    setSaving(true);
    setError(null);
    try {
      await limitsApi.create({
        role,
        request_type: requestType,
        maximum_amount: maximum,
        branch_id: branchId || null,
      });
      toast({
        title: "Limit saved",
        description: `${humanize(role)} can approve ${humanize(requestType)} up to ${maximum}.`,
        variant: "success",
      });
      await queryClient.invalidateQueries({ queryKey: ["approval-limits"] });
      setOpen(false);
      setMaximum("");
      setBranchId("");
    } catch (caught) {
      setError(caught instanceof ApiError ? describeApiError(caught) : "Limit not saved.");
    } finally {
      setSaving(false);
    }
  }

  async function toggle(limit: ApprovalLimit) {
    setBusyId(limit.id);
    try {
      await limitsApi.update(limit.id, { is_active: !limit.is_active });
      await queryClient.invalidateQueries({ queryKey: ["approval-limits"] });
    } catch (caught) {
      toast({
        title: "Update failed",
        description: caught instanceof ApiError ? describeApiError(caught) : "Try again later.",
        variant: "error",
      });
    } finally {
      setBusyId(null);
    }
  }

  return (
    <div className="flex flex-col gap-8">
      <PageHeader
        eyebrow="Administration"
        title="Approval limits"
        description="Set the largest amount each role may approve for a request type, bank-wide or per branch. Administrators are never limited. Without a row, staff default to 1,000 and managers to 25,000."
        actions={
          <div className="flex flex-wrap items-center gap-space-4">
            <Button
              variant="outline"
              size="sm"
              onClick={() => limitsQuery.refetch()}
              loading={limitsQuery.isFetching}
            >
              <RefreshCw aria-hidden="true" className="size-4" />
              Refresh
            </Button>
            <Button size="sm" onClick={() => setOpen(true)}>
              <Plus aria-hidden="true" className="size-4" />
              New limit
            </Button>
          </div>
        }
      />

      {limitsQuery.isError ? (
        <Alert variant="error" title="Limits unavailable">
          The approval limit list could not be loaded.
        </Alert>
      ) : (
        <div className="overflow-hidden rounded-lg border border-border bg-card">
          <Table>
            <caption className="sr-only">Approval limits</caption>
            <TableHeader>
              <TableRow className="hover:bg-transparent">
                <TableHead>Role</TableHead>
                <TableHead>Request type</TableHead>
                <TableHead>Max amount</TableHead>
                <TableHead>Branch</TableHead>
                <TableHead>Status</TableHead>
                <TableHead>Actions</TableHead>
              </TableRow>
            </TableHeader>
            <TableBody>
              {(limitsQuery.data?.items ?? []).map((limit) => {
                const branch = (branchesQuery.data?.items ?? []).find(
                  (item) => item.id === limit.branch_id,
                );
                return (
                  <TableRow key={limit.id}>
                    <TableCell>
                      <div className="flex items-center gap-space-4">
                        <Gauge aria-hidden="true" className="size-4 text-brand-accent" />
                        <StatusBadge value={limit.role} />
                      </div>
                    </TableCell>
                    <TableCell className="text-sm">{humanize(limit.request_type)}</TableCell>
                    <TableCell>{formatMoney(limit.maximum_amount)}</TableCell>
                    <TableCell className="text-sm text-ink-tertiary">
                      {branch?.branch_name ?? "Bank-wide"}
                    </TableCell>
                    <TableCell>
                      <StatusBadge value={limit.is_active ? "ACTIVE" : "INACTIVE"} />
                    </TableCell>
                    <TableCell>
                      <Button
                        size="sm"
                        variant="outline"
                        onClick={() => toggle(limit)}
                        loading={busyId === limit.id}
                      >
                        {limit.is_active ? "Disable" : "Enable"}
                      </Button>
                    </TableCell>
                  </TableRow>
                );
              })}
              {(limitsQuery.data?.items ?? []).length === 0 ? (
                <TableRow>
                  <TableCell colSpan={6} className="text-center text-sm text-ink-tertiary">
                    {limitsQuery.isLoading
                      ? "Loading limits…"
                      : "No limits configured. Role defaults apply."}
                  </TableCell>
                </TableRow>
              ) : null}
            </TableBody>
          </Table>
        </div>
      )}

      <Dialog
        open={open}
        onOpenChange={setOpen}
        title="New approval limit"
        description="A limit applies to every officer with this role when no more specific limit matches."
        size="sm"
        footer={
          <>
            <Button variant="outline" onClick={() => setOpen(false)} disabled={saving}>
              Cancel
            </Button>
            <Button onClick={create} loading={saving}>
              Save limit
            </Button>
          </>
        }
      >
        <div className="flex flex-col gap-space-7">
          {error ? (
            <Alert variant="error" title="Limit not saved">
              {error}
            </Alert>
          ) : null}

          <div className="grid gap-space-6 sm:grid-cols-2">
            <div className="flex flex-col gap-space-4">
              <Label htmlFor="limit-role">Role</Label>
              <Select
                id="limit-role"
                value={role}
                onChange={(event) => setRole(event.target.value as Role)}
              >
                <option value="STAFF">Staff</option>
                <option value="MANAGER">Manager</option>
              </Select>
            </div>
            <div className="flex flex-col gap-space-4">
              <Label htmlFor="limit-type">Request type</Label>
              <Select
                id="limit-type"
                value={requestType}
                onChange={(event) =>
                  setRequestType(event.target.value as ServiceRequestType)
                }
              >
                {REQUEST_TYPES.map((type) => (
                  <option key={type} value={type}>
                    {humanize(type)}
                  </option>
                ))}
              </Select>
            </div>
          </div>

          <div className="flex flex-col gap-space-4">
            <Label htmlFor="limit-maximum">Maximum amount (USD)</Label>
            <Input
              id="limit-maximum"
              inputMode="decimal"
              value={maximum}
              onChange={(event) => setMaximum(event.target.value)}
              placeholder="5000.00"
            />
          </div>

          <div className="flex flex-col gap-space-4">
            <Label htmlFor="limit-branch">Branch (optional)</Label>
            <Select
              id="limit-branch"
              value={branchId}
              onChange={(event) => setBranchId(event.target.value)}
            >
              <option value="">Bank-wide</option>
              {(branchesQuery.data?.items ?? []).map((branch) => (
                <option key={branch.id} value={branch.id}>
                  {branch.branch_name}
                </option>
              ))}
            </Select>
          </div>
        </div>
      </Dialog>
    </div>
  );
}
