import { useMemo, useState } from "react";
import { keepPreviousData, useQuery, useQueryClient } from "@tanstack/react-query";
import { CalendarClock, Play, Plus, RefreshCw } from "lucide-react";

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
import { useAuth } from "@/contexts/AuthContext";
import { useToast } from "@/contexts/ToastContext";
import {
  accountsApi,
  ApiError,
  describeApiError,
  scheduledApi,
} from "@/lib/api";
import type { Account, ScheduleFrequency, ScheduledTransfer } from "@/lib/types";
import { formatDateTime, formatMoney, humanize } from "@/lib/utils";

const FREQUENCIES: ScheduleFrequency[] = ["ONCE", "DAILY", "WEEKLY", "MONTHLY"];

export default function ScheduledTransfersPage() {
  const { user } = useAuth();
  const { toast } = useToast();
  const queryClient = useQueryClient();
  const isConsumer = user?.role === "CONSUMER";
  const isOfficer = Boolean(user && user.role !== "CONSUMER");

  const [open, setOpen] = useState(false);
  const [senderAccountId, setSenderAccountId] = useState("");
  const [receiverNumber, setReceiverNumber] = useState("");
  const [receiverAccountId, setReceiverAccountId] = useState("");
  const [receiverName, setReceiverName] = useState<string | null>(null);
  const [amount, setAmount] = useState("");
  const [when, setWhen] = useState("");
  const [frequency, setFrequency] = useState<ScheduleFrequency>("ONCE");
  const [description, setDescription] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);
  const [running, setRunning] = useState(false);
  const [busyId, setBusyId] = useState<string | null>(null);

  const listQuery = useQuery({
    queryKey: ["scheduled-transfers"],
    queryFn: () => scheduledApi.list({ page_size: 50 }),
    placeholderData: keepPreviousData,
    refetchInterval: 30_000,
  });

  const accountsQuery = useQuery({
    queryKey: ["accounts", "schedule-options", user?.id],
    queryFn: () => accountsApi.list({ page_size: 100, status: "ACTIVE" }),
    enabled: open,
  });

  const accounts = useMemo<Account[]>(
    () =>
      (accountsQuery.data?.items ?? []).filter(
        (account) => !user || account.user_id === user.id,
      ),
    [accountsQuery.data, user],
  );

  async function verifyReceiver() {
    if (receiverNumber.trim().length < 4) {
      setError("Enter an account number of at least 4 characters.");
      return;
    }
    try {
      const found = await accountsApi.lookup(receiverNumber.trim().toUpperCase());
      setReceiverAccountId(found.id);
      setReceiverName(`${found.owner_name} · ${found.account_number}`);
      setError(null);
    } catch (caught) {
      setReceiverAccountId("");
      setReceiverName(null);
      setError(caught instanceof ApiError ? describeApiError(caught) : "Lookup failed.");
    }
  }

  async function create() {
    const sender = senderAccountId || accounts[0]?.id;
    if (!sender) {
      setError("Open an active account before scheduling a transfer.");
      return;
    }
    if (!receiverAccountId || !amount || !when) {
      setError("Verify the receiver, then enter the amount and the date.");
      return;
    }
    setSaving(true);
    setError(null);
    try {
      await scheduledApi.create({
        sender_account_id: sender,
        receiver_account_id: receiverAccountId,
        amount,
        scheduled_at: new Date(when).toISOString(),
        frequency,
        description: description.trim() || undefined,
      });
      toast({
        title: "Transfer scheduled",
        description: "It will run when the date arrives.",
        variant: "success",
      });
      await queryClient.invalidateQueries({ queryKey: ["scheduled-transfers"] });
      setOpen(false);
      setReceiverNumber("");
      setReceiverAccountId("");
      setReceiverName(null);
      setAmount("");
      setWhen("");
      setDescription("");
    } catch (caught) {
      setError(caught instanceof ApiError ? describeApiError(caught) : "Schedule failed.");
    } finally {
      setSaving(false);
    }
  }

  async function cancel(schedule: ScheduledTransfer) {
    setBusyId(schedule.id);
    try {
      await scheduledApi.cancel(schedule.id);
      toast({ title: "Schedule cancelled", description: schedule.reference_id, variant: "warning" });
      await queryClient.invalidateQueries({ queryKey: ["scheduled-transfers"] });
    } catch (caught) {
      toast({
        title: "Cancel failed",
        description: caught instanceof ApiError ? describeApiError(caught) : "Try again later.",
        variant: "error",
      });
    } finally {
      setBusyId(null);
    }
  }

  async function runDue() {
    setRunning(true);
    try {
      const executed = await scheduledApi.run();
      toast({
        title: executed.length ? "Schedules executed" : "Nothing due",
        description: executed.length
          ? `${executed.length} transfer(s) were created: ${executed.join(", ")}.`
          : "No scheduled transfer is due yet.",
        variant: executed.length ? "success" : "warning",
      });
      await Promise.all([
        queryClient.invalidateQueries({ queryKey: ["scheduled-transfers"] }),
        queryClient.invalidateQueries({ queryKey: ["transactions"] }),
        queryClient.invalidateQueries({ queryKey: ["accounts"] }),
      ]);
    } catch (caught) {
      toast({
        title: "Run failed",
        description: caught instanceof ApiError ? describeApiError(caught) : "Try again later.",
        variant: "error",
      });
    } finally {
      setRunning(false);
    }
  }

  return (
    <div className="flex flex-col gap-8">
      <PageHeader
        eyebrow="Automation"
        title="Scheduled transfers"
        description="Plan a transfer for a future date. Each execution creates a normal ledger transfer, so approval rules still apply. Officers run due schedules from this page or an external scheduler can call the endpoint."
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
              <Button size="sm" onClick={() => setOpen(true)}>
                <Plus aria-hidden="true" className="size-4" />
                New schedule
              </Button>
            ) : null}
            {isOfficer ? (
              <Button size="sm" variant="outline" onClick={runDue} loading={running}>
                <Play aria-hidden="true" className="size-4" />
                Run due
              </Button>
            ) : null}
          </div>
        }
      />

      {listQuery.isError ? (
        <Alert variant="error" title="Schedules unavailable">
          The schedule list could not be loaded.
        </Alert>
      ) : (
        <div className="overflow-hidden rounded-lg border border-border bg-card">
          <Table>
            <caption className="sr-only">Scheduled transfers</caption>
            <TableHeader>
              <TableRow className="hover:bg-transparent">
                <TableHead>Reference</TableHead>
                <TableHead>From</TableHead>
                <TableHead>To</TableHead>
                <TableHead>Amount</TableHead>
                <TableHead>Scheduled</TableHead>
                <TableHead>Frequency</TableHead>
                <TableHead>Status</TableHead>
                <TableHead>Actions</TableHead>
              </TableRow>
            </TableHeader>
            <TableBody>
              {(listQuery.data?.items ?? []).map((schedule) => (
                <TableRow key={schedule.id}>
                  <TableCell className="font-mono text-xs">{schedule.reference_id}</TableCell>
                  <TableCell className="font-mono text-xs">
                    {schedule.sender_account?.account_number ?? "—"}
                  </TableCell>
                  <TableCell className="font-mono text-xs">
                    {schedule.receiver_account?.account_number ?? "—"}
                  </TableCell>
                  <TableCell>{formatMoney(schedule.amount)}</TableCell>
                  <TableCell className="text-xs">
                    <div className="flex items-center gap-space-3">
                      <CalendarClock aria-hidden="true" className="size-3.5 text-brand-accent" />
                      {formatDateTime(schedule.scheduled_at)}
                    </div>
                  </TableCell>
                  <TableCell className="text-xs">{humanize(schedule.frequency)}</TableCell>
                  <TableCell>
                    <StatusBadge value={schedule.status} />
                  </TableCell>
                  <TableCell>
                    {isConsumer && schedule.status === "SCHEDULED" ? (
                      <Button
                        size="sm"
                        variant="outline"
                        onClick={() => cancel(schedule)}
                        loading={busyId === schedule.id}
                      >
                        Cancel
                      </Button>
                    ) : (
                      <span className="text-xs text-ink-tertiary">
                        {schedule.last_run_at
                          ? `Last run ${formatDateTime(schedule.last_run_at)}`
                          : "—"}
                      </span>
                    )}
                  </TableCell>
                </TableRow>
              ))}
              {(listQuery.data?.items ?? []).length === 0 ? (
                <TableRow>
                  <TableCell colSpan={8} className="text-center text-sm text-ink-tertiary">
                    {listQuery.isLoading ? "Loading schedules…" : "No scheduled transfers yet."}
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
        title="Schedule a transfer"
        description="The transfer runs once on the chosen date, or repeats at the selected frequency."
        footer={
          <>
            <Button variant="outline" onClick={() => setOpen(false)} disabled={saving}>
              Cancel
            </Button>
            <Button onClick={create} loading={saving}>
              Schedule
            </Button>
          </>
        }
      >
        <div className="flex flex-col gap-space-7">
          {error ? (
            <Alert variant="error" title="Schedule not saved">
              {error}
            </Alert>
          ) : null}

          <div className="flex flex-col gap-space-4">
            <Label htmlFor="schedule-sender">Send from</Label>
            <Select
              id="schedule-sender"
              value={senderAccountId || accounts[0]?.id || ""}
              onChange={(event) => setSenderAccountId(event.target.value)}
              disabled={accounts.length === 0}
            >
              {accounts.length === 0 ? <option value="">No active accounts</option> : null}
              {accounts.map((account) => (
                <option key={account.id} value={account.id}>
                  {account.account_number} · {formatMoney(account.balance)}
                </option>
              ))}
            </Select>
          </div>

          <div className="flex flex-col gap-space-4">
            <Label htmlFor="schedule-receiver">Receiver account number</Label>
            <div className="flex gap-space-4">
              <Input
                id="schedule-receiver"
                value={receiverNumber}
                onChange={(event) => setReceiverNumber(event.target.value)}
                maxLength={20}
              />
              <Button type="button" variant="outline" onClick={verifyReceiver}>
                Verify
              </Button>
            </div>
            {receiverName ? (
              <p className="text-xs text-ink-tertiary">Receiver: {receiverName}</p>
            ) : null}
          </div>

          <div className="grid gap-space-6 sm:grid-cols-2">
            <div className="flex flex-col gap-space-4">
              <Label htmlFor="schedule-amount">Amount (USD)</Label>
              <Input
                id="schedule-amount"
                inputMode="decimal"
                value={amount}
                onChange={(event) => setAmount(event.target.value)}
                placeholder="250.00"
              />
            </div>
            <div className="flex flex-col gap-space-4">
              <Label htmlFor="schedule-when">Date and time</Label>
              <Input
                id="schedule-when"
                type="datetime-local"
                value={when}
                onChange={(event) => setWhen(event.target.value)}
              />
            </div>
          </div>

          <div className="grid gap-space-6 sm:grid-cols-2">
            <div className="flex flex-col gap-space-4">
              <Label htmlFor="schedule-frequency">Frequency</Label>
              <Select
                id="schedule-frequency"
                value={frequency}
                onChange={(event) => setFrequency(event.target.value as ScheduleFrequency)}
              >
                {FREQUENCIES.map((item) => (
                  <option key={item} value={item}>
                    {humanize(item)}
                  </option>
                ))}
              </Select>
            </div>
            <div className="flex flex-col gap-space-4">
              <Label htmlFor="schedule-description">Note (optional)</Label>
              <Input
                id="schedule-description"
                value={description}
                onChange={(event) => setDescription(event.target.value)}
                maxLength={255}
              />
            </div>
          </div>
        </div>
      </Dialog>
    </div>
  );
}
