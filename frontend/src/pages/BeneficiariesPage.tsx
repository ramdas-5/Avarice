import { useState } from "react";
import { keepPreviousData, useQuery, useQueryClient } from "@tanstack/react-query";
import { Ban, Plus, RefreshCw, Trash2, UserRoundPlus } from "lucide-react";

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
import { useAuth } from "@/contexts/AuthContext";
import { useToast } from "@/contexts/ToastContext";
import { accountsApi, ApiError, beneficiariesApi, describeApiError } from "@/lib/api";
import type { Beneficiary } from "@/lib/types";
import { formatDate, humanize } from "@/lib/utils";

export default function BeneficiariesPage() {
  const { user } = useAuth();
  const { toast } = useToast();
  const queryClient = useQueryClient();
  const isConsumer = user?.role === "CONSUMER";

  const [addOpen, setAddOpen] = useState(false);
  const [name, setName] = useState("");
  const [accountNumber, setAccountNumber] = useState("");
  const [bankName, setBankName] = useState("Avarice Bank");
  const [error, setError] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);
  const [lookupState, setLookupState] = useState<string | null>(null);
  const [busyId, setBusyId] = useState<string | null>(null);

  const listQuery = useQuery({
    queryKey: ["beneficiaries"],
    queryFn: () => beneficiariesApi.list({ page_size: 50 }),
    placeholderData: keepPreviousData,
  });

  async function verifyAccount() {
    if (accountNumber.trim().length < 4) {
      setLookupState("Enter at least 4 characters of the account number.");
      return;
    }
    try {
      const found = await accountsApi.lookup(accountNumber.trim().toUpperCase());
      setName((current) => current || found.owner_name);
      setLookupState(`Matched ${found.owner_name} · ${humanize(found.status)}`);
    } catch (caught) {
      setLookupState(
        caught instanceof ApiError ? describeApiError(caught) : "Account lookup failed.",
      );
    }
  }

  async function handleAdd() {
    if (!name.trim() || !accountNumber.trim() || !bankName.trim()) {
      setError("Fill in the payee name, account number, and bank.");
      return;
    }
    setSaving(true);
    setError(null);
    try {
      await beneficiariesApi.create({
        beneficiary_name: name.trim(),
        account_number: accountNumber.trim().toUpperCase(),
        bank_name: bankName.trim(),
      });
      toast({ title: "Payee saved", description: `${name} was added.`, variant: "success" });
      await queryClient.invalidateQueries({ queryKey: ["beneficiaries"] });
      setAddOpen(false);
      setName("");
      setAccountNumber("");
      setLookupState(null);
    } catch (caught) {
      setError(caught instanceof ApiError ? describeApiError(caught) : "Payee not saved.");
    } finally {
      setSaving(false);
    }
  }

  async function toggle(beneficiary: Beneficiary) {
    setBusyId(beneficiary.id);
    try {
      await beneficiariesApi.update(beneficiary.id, {
        status: beneficiary.status === "ACTIVE" ? "INACTIVE" : "ACTIVE",
      });
      await queryClient.invalidateQueries({ queryKey: ["beneficiaries"] });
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

  async function remove(beneficiary: Beneficiary) {
    setBusyId(beneficiary.id);
    try {
      await beneficiariesApi.remove(beneficiary.id);
      toast({ title: "Payee removed", description: beneficiary.beneficiary_name, variant: "warning" });
      await queryClient.invalidateQueries({ queryKey: ["beneficiaries"] });
    } catch (caught) {
      toast({
        title: "Remove failed",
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
        eyebrow="Payees"
        title="Beneficiaries"
        description="Save the people and businesses you pay most often. The account number is checked against the bank's account directory before it is saved."
        actions={
          <div className="flex flex-wrap items-center gap-space-4">
            <Button
              variant="outline"
              size="sm"
              onClick={() => listQuery.refetch()}
              loading={listQuery.isFetching}
            >
              <RefreshCw aria-hidden="true" className="size-4" />
              Refresh
            </Button>
            {isConsumer ? (
              <Button size="sm" onClick={() => setAddOpen(true)}>
                <Plus aria-hidden="true" className="size-4" />
                Add payee
              </Button>
            ) : null}
          </div>
        }
      />

      {listQuery.isError ? (
        <Alert variant="error" title="Payees unavailable">
          The payee list could not be loaded.
        </Alert>
      ) : (
        <div className="overflow-hidden rounded-lg border border-border bg-card">
          <Table>
            <caption className="sr-only">Saved payees</caption>
            <TableHeader>
              <TableRow className="hover:bg-transparent">
                <TableHead>Payee</TableHead>
                <TableHead>Account number</TableHead>
                <TableHead>Bank</TableHead>
                <TableHead>Added</TableHead>
                <TableHead>Status</TableHead>
                {isConsumer ? <TableHead>Actions</TableHead> : null}
              </TableRow>
            </TableHeader>
            <TableBody>
              {(listQuery.data?.items ?? []).map((beneficiary) => (
                <TableRow key={beneficiary.id}>
                  <TableCell className="text-sm">{beneficiary.beneficiary_name}</TableCell>
                  <TableCell className="font-mono text-xs">{beneficiary.account_number}</TableCell>
                  <TableCell className="text-sm">{beneficiary.bank_name}</TableCell>
                  <TableCell className="text-xs">{formatDate(beneficiary.created_at)}</TableCell>
                  <TableCell>
                    <StatusBadge value={beneficiary.status} />
                  </TableCell>
                  {isConsumer ? (
                    <TableCell>
                      <div className="flex flex-wrap justify-end gap-space-3">
                        <Button
                          size="sm"
                          variant="outline"
                          onClick={() => toggle(beneficiary)}
                          loading={busyId === beneficiary.id}
                        >
                          <Ban aria-hidden="true" className="size-3.5" />
                          {beneficiary.status === "ACTIVE" ? "Deactivate" : "Activate"}
                        </Button>
                        <Button
                          size="sm"
                          variant="ghost"
                          onClick={() => remove(beneficiary)}
                          loading={busyId === beneficiary.id}
                          aria-label={`Remove ${beneficiary.beneficiary_name}`}
                        >
                          <Trash2 aria-hidden="true" className="size-3.5" />
                        </Button>
                      </div>
                    </TableCell>
                  ) : null}
                </TableRow>
              ))}
              {(listQuery.data?.items ?? []).length === 0 ? (
                <TableRow>
                  <TableCell
                    colSpan={isConsumer ? 6 : 5}
                    className="text-center text-sm text-ink-tertiary"
                  >
                    {listQuery.isLoading ? "Loading payees…" : "No payees saved yet."}
                  </TableCell>
                </TableRow>
              ) : null}
            </TableBody>
          </Table>
        </div>
      )}

      <Dialog
        open={addOpen}
        onOpenChange={setAddOpen}
        title="Add a payee"
        description="The payee is saved to your profile only. Funds still move through an approved transfer."
        size="sm"
        footer={
          <>
            <Button variant="outline" onClick={() => setAddOpen(false)} disabled={saving}>
              Cancel
            </Button>
            <Button onClick={handleAdd} loading={saving}>
              <UserRoundPlus aria-hidden="true" className="size-4" />
              Save payee
            </Button>
          </>
        }
      >
        <div className="flex flex-col gap-space-7">
          {error ? (
            <Alert variant="error" title="Payee not saved">
              {error}
            </Alert>
          ) : null}

          <div className="flex flex-col gap-space-4">
            <Label htmlFor="payee-account">Account number</Label>
            <div className="flex gap-space-4">
              <Input
                id="payee-account"
                value={accountNumber}
                onChange={(event) => setAccountNumber(event.target.value)}
                placeholder="AV000000000001"
                maxLength={20}
              />
              <Button type="button" variant="outline" onClick={verifyAccount}>
                Verify
              </Button>
            </div>
            {lookupState ? (
              <p className="text-xs text-ink-tertiary">{lookupState}</p>
            ) : null}
          </div>

          <div className="flex flex-col gap-space-4">
            <Label htmlFor="payee-name">Payee name</Label>
            <Input
              id="payee-name"
              value={name}
              onChange={(event) => setName(event.target.value)}
              maxLength={120}
            />
          </div>

          <div className="flex flex-col gap-space-4">
            <Label htmlFor="payee-bank">Bank</Label>
            <Input
              id="payee-bank"
              value={bankName}
              onChange={(event) => setBankName(event.target.value)}
              maxLength={120}
            />
          </div>
        </div>
      </Dialog>
    </div>
  );
}
