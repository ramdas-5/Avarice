import { useState } from "react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { Building2, Plus, RefreshCw } from "lucide-react";

import { PageHeader } from "@/components/page-header";
import { StatusBadge } from "@/components/status-badge";
import { Alert } from "@/components/ui/alert";
import { Button } from "@/components/ui/button";
import { Dialog } from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@/components/ui/table";
import { useToast } from "@/contexts/ToastContext";
import { ApiError, branchesApi, describeApiError } from "@/lib/api";
import type { Branch } from "@/lib/types";
import { formatDate } from "@/lib/utils";

export default function BranchesPage() {
  const { toast } = useToast();
  const queryClient = useQueryClient();
  const [open, setOpen] = useState(false);
  const [name, setName] = useState("");
  const [code, setCode] = useState("");
  const [address, setAddress] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);
  const [busyId, setBusyId] = useState<string | null>(null);

  const query = useQuery({
    queryKey: ["branches"],
    queryFn: () => branchesApi.list({ page_size: 100 }),
  });

  async function create() {
    if (name.trim().length < 2 || code.trim().length < 2) {
      setError("Enter a branch name and a code of at least 2 characters.");
      return;
    }
    setSaving(true);
    setError(null);
    try {
      await branchesApi.create({
        branch_name: name.trim(),
        branch_code: code.trim(),
        address: address.trim() || null,
      });
      toast({ title: "Branch created", description: `${name} is now available.`, variant: "success" });
      await Promise.all([
        queryClient.invalidateQueries({ queryKey: ["branches"] }),
        queryClient.invalidateQueries({ queryKey: ["reports"] }),
      ]);
      setOpen(false);
      setName("");
      setCode("");
      setAddress("");
    } catch (caught) {
      setError(caught instanceof ApiError ? describeApiError(caught) : "Branch not created.");
    } finally {
      setSaving(false);
    }
  }

  async function toggle(branch: Branch) {
    setBusyId(branch.id);
    try {
      await branchesApi.update(branch.id, {
        status: branch.status === "ACTIVE" ? "INACTIVE" : "ACTIVE",
      });
      await queryClient.invalidateQueries({ queryKey: ["branches"] });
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
        title="Branches"
        description="Branches scope managers and staff to their own customers. Assign people to a branch from the People page."
        actions={
          <div className="flex flex-wrap items-center gap-space-4">
            <Button
              variant="outline"
              size="sm"
              onClick={() => query.refetch()}
              loading={query.isFetching}
            >
              <RefreshCw aria-hidden="true" className="size-4" />
              Refresh
            </Button>
            <Button size="sm" onClick={() => setOpen(true)}>
              <Plus aria-hidden="true" className="size-4" />
              New branch
            </Button>
          </div>
        }
      />

      {query.isError ? (
        <Alert variant="error" title="Branches unavailable">
          The branch list could not be loaded.
        </Alert>
      ) : (
        <div className="overflow-hidden rounded-lg border border-border bg-card">
          <Table>
            <caption className="sr-only">Branches</caption>
            <TableHeader>
              <TableRow className="hover:bg-transparent">
                <TableHead>Branch</TableHead>
                <TableHead>Code</TableHead>
                <TableHead>Address</TableHead>
                <TableHead>Created</TableHead>
                <TableHead>Status</TableHead>
                <TableHead>Actions</TableHead>
              </TableRow>
            </TableHeader>
            <TableBody>
              {(query.data?.items ?? []).map((branch) => (
                <TableRow key={branch.id}>
                  <TableCell>
                    <div className="flex items-center gap-space-4">
                      <Building2 aria-hidden="true" className="size-4 text-brand-accent" />
                      <span className="text-sm">{branch.branch_name}</span>
                    </div>
                  </TableCell>
                  <TableCell className="font-mono text-xs">{branch.branch_code}</TableCell>
                  <TableCell className="text-sm text-ink-tertiary">
                    {branch.address ?? "—"}
                  </TableCell>
                  <TableCell className="text-xs">{formatDate(branch.created_at)}</TableCell>
                  <TableCell>
                    <StatusBadge value={branch.status} />
                  </TableCell>
                  <TableCell>
                    <Button
                      size="sm"
                      variant="outline"
                      onClick={() => toggle(branch)}
                      loading={busyId === branch.id}
                    >
                      {branch.status === "ACTIVE" ? "Deactivate" : "Activate"}
                    </Button>
                  </TableCell>
                </TableRow>
              ))}
              {(query.data?.items ?? []).length === 0 ? (
                <TableRow>
                  <TableCell colSpan={6} className="text-center text-sm text-ink-tertiary">
                    {query.isLoading ? "Loading branches…" : "No branches yet."}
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
        title="New branch"
        description="Branch codes are uppercase and unique, for example DOWNTOWN."
        size="sm"
        footer={
          <>
            <Button variant="outline" onClick={() => setOpen(false)} disabled={saving}>
              Cancel
            </Button>
            <Button onClick={create} loading={saving}>
              Create branch
            </Button>
          </>
        }
      >
        <div className="flex flex-col gap-space-7">
          {error ? (
            <Alert variant="error" title="Branch not created">
              {error}
            </Alert>
          ) : null}
          <div className="flex flex-col gap-space-4">
            <Label htmlFor="branch-name">Branch name</Label>
            <Input
              id="branch-name"
              value={name}
              onChange={(event) => setName(event.target.value)}
              maxLength={120}
              placeholder="Downtown branch"
            />
          </div>
          <div className="flex flex-col gap-space-4">
            <Label htmlFor="branch-code">Branch code</Label>
            <Input
              id="branch-code"
              value={code}
              onChange={(event) => setCode(event.target.value.toUpperCase())}
              maxLength={12}
              placeholder="DOWNTOWN"
            />
          </div>
          <div className="flex flex-col gap-space-4">
            <Label htmlFor="branch-address">Address (optional)</Label>
            <Input
              id="branch-address"
              value={address}
              onChange={(event) => setAddress(event.target.value)}
              maxLength={255}
            />
          </div>
        </div>
      </Dialog>
    </div>
  );
}
