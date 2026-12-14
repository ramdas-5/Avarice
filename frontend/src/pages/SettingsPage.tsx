import { useEffect, useState } from "react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import {
  AlertTriangle,
  Gauge,
  LockKeyhole,
  Percent,
  Save,
  Snowflake,
  Unlock,
} from "lucide-react";

import { PageHeader } from "@/components/page-header";
import { Alert } from "@/components/ui/alert";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Skeleton } from "@/components/ui/skeleton";
import { Switch } from "@/components/ui/switch";
import { useToast } from "@/contexts/ToastContext";
import { ApiError, settingsApi } from "@/lib/api";
import { formatMoney, percentFromRate } from "@/lib/utils";

export default function SettingsPage() {
  const { toast } = useToast();
  const queryClient = useQueryClient();
  const [threshold, setThreshold] = useState("");
  const [limit, setLimit] = useState("");
  const [withdrawalLimit, setWithdrawalLimit] = useState("");
  const [depositLimit, setDepositLimit] = useState("");
  const [interest, setInterest] = useState("");
  const [frozen, setFrozen] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);

  const settingsQuery = useQuery({
    queryKey: ["settings"],
    queryFn: settingsApi.get,
  });

  useEffect(() => {
    if (!settingsQuery.data) return;
    setThreshold(settingsQuery.data.high_value_threshold);
    setLimit(settingsQuery.data.default_daily_transfer_limit);
    setWithdrawalLimit(settingsQuery.data.default_daily_withdrawal_limit);
    setDepositLimit(settingsQuery.data.default_daily_deposit_limit);
    setInterest(percentFromRate(settingsQuery.data.interest_rate));
    setFrozen(settingsQuery.data.system_frozen);
  }, [settingsQuery.data]);

  const dirty =
    settingsQuery.data !== undefined &&
    (threshold !== settingsQuery.data.high_value_threshold ||
      limit !== settingsQuery.data.default_daily_transfer_limit ||
      withdrawalLimit !== settingsQuery.data.default_daily_withdrawal_limit ||
      depositLimit !== settingsQuery.data.default_daily_deposit_limit ||
      interest !== percentFromRate(settingsQuery.data.interest_rate) ||
      frozen !== settingsQuery.data.system_frozen);

  async function handleSave() {
    setError(null);
    const thresholdValue = Number(threshold);
    const limitValue = Number(limit);
    const withdrawalLimitValue = Number(withdrawalLimit);
    const depositLimitValue = Number(depositLimit);
    const interestValue = Number(interest);

    if (!Number.isFinite(thresholdValue) || thresholdValue < 0) {
      setError("The high-value threshold must be zero or greater.");
      return;
    }
    if (!Number.isFinite(limitValue) || limitValue <= 0) {
      setError("The default daily transfer limit must be greater than zero.");
      return;
    }
    if (!Number.isFinite(withdrawalLimitValue) || withdrawalLimitValue <= 0) {
      setError("The default daily withdrawal limit must be greater than zero.");
      return;
    }
    if (!Number.isFinite(depositLimitValue) || depositLimitValue <= 0) {
      setError("The default daily deposit limit must be greater than zero.");
      return;
    }
    if (!Number.isFinite(interestValue) || interestValue < 0 || interestValue > 100) {
      setError("The interest rate must be between 0 and 100 percent.");
      return;
    }

    setSaving(true);
    try {
      const updated = await settingsApi.update({
        high_value_threshold: thresholdValue.toFixed(4),
        default_daily_transfer_limit: limitValue.toFixed(4),
        default_daily_withdrawal_limit: withdrawalLimitValue.toFixed(4),
        default_daily_deposit_limit: depositLimitValue.toFixed(4),
        interest_rate: (interestValue / 100).toFixed(4),
        system_frozen: frozen,
      });
      setThreshold(updated.high_value_threshold);
      setLimit(updated.default_daily_transfer_limit);
      setWithdrawalLimit(updated.default_daily_withdrawal_limit);
      setDepositLimit(updated.default_daily_deposit_limit);
      setInterest(percentFromRate(updated.interest_rate));
      setFrozen(updated.system_frozen);
      toast({
        title: "Bank settings saved",
        description: "The new controls apply to every subsequent operation.",
        variant: "success",
      });
      await Promise.all([
        queryClient.invalidateQueries({ queryKey: ["settings"] }),
        queryClient.invalidateQueries({ queryKey: ["audit"] }),
        queryClient.invalidateQueries({ queryKey: ["dashboard"] }),
      ]);
    } catch (caught) {
      setError(
        caught instanceof ApiError ? caught.message : "The settings could not be saved.",
      );
    } finally {
      setSaving(false);
    }
  }

  if (settingsQuery.isError) {
    return (
      <div className="flex flex-col gap-8">
        <PageHeader eyebrow="Administration" title="Bank settings" />
        <Alert variant="error" title="Settings unavailable">
          The bank configuration could not be loaded. Refresh the page to try again.
        </Alert>
      </div>
    );
  }

  return (
    <div className="flex flex-col gap-8">
      <PageHeader
        eyebrow="Administration"
        title="Bank settings"
        description="Global controls that govern approval thresholds, transfer ceilings, and system availability."
        actions={
          <Button onClick={handleSave} loading={saving} disabled={!dirty}>
            <Save aria-hidden="true" className="size-4" />
            {saving ? "Saving…" : "Save settings"}
          </Button>
        }
      />

      {frozen ? (
        <Alert variant="warning" title="System is frozen">
          New deposits, withdrawals, and transfers are blocked immediately. Approvals and reversals
          remain available so operations can be wound down safely.
        </Alert>
      ) : null}

      {error ? (
        <Alert variant="error" title="Check the values">
          {error}
        </Alert>
      ) : null}

      <div className="grid gap-8 lg:grid-cols-[1.4fr_1fr]">
        <Card>
          <CardHeader>
            <CardTitle>Financial controls</CardTitle>
            <p className="text-sm text-ink-tertiary">
              Values are stored as precise decimal amounts, never floating point.
            </p>
          </CardHeader>
          <CardContent className="flex flex-col gap-space-8">
            {settingsQuery.isLoading ? (
              <>
                <Skeleton className="h-16 w-full" />
                <Skeleton className="h-16 w-full" />
                <Skeleton className="h-16 w-full" />
                <Skeleton className="h-16 w-full" />
                <Skeleton className="h-16 w-full" />
                <Skeleton className="h-16 w-full" />
              </>
            ) : (
              <>
                <div className="flex flex-col gap-space-4">
                  <Label htmlFor="threshold">High-value approval threshold</Label>
                  <div className="relative">
                    <Gauge
                      aria-hidden="true"
                      className="pointer-events-none absolute left-space-7 top-1/2 size-4 -translate-y-1/2 text-ink-tertiary"
                    />
                    <Input
                      id="threshold"
                      type="number"
                      inputMode="decimal"
                      min="0"
                      step="0.01"
                      value={threshold}
                      onChange={(event) => setThreshold(event.target.value)}
                      className="pl-10"
                    />
                  </div>
                  <p className="text-xs leading-relaxed text-ink-tertiary">
                    Staff and consumer transactions at or above this amount are held as pending
                    until a manager approves them. Currently{" "}
                    {formatMoney(Number(threshold) || 0)}.
                  </p>
                </div>

                <div className="flex flex-col gap-space-4">
                  <Label htmlFor="default_limit">Default daily transfer limit</Label>
                  <div className="relative">
                    <LockKeyhole
                      aria-hidden="true"
                      className="pointer-events-none absolute left-space-7 top-1/2 size-4 -translate-y-1/2 text-ink-tertiary"
                    />
                    <Input
                      id="default_limit"
                      type="number"
                      inputMode="decimal"
                      min="0"
                      step="0.01"
                      value={limit}
                      onChange={(event) => setLimit(event.target.value)}
                      className="pl-10"
                    />
                  </div>
                  <p className="text-xs leading-relaxed text-ink-tertiary">
                    Applied to new accounts. Existing accounts keep their negotiated limits until a
                    manager adjusts them. Currently {formatMoney(Number(limit) || 0)}.
                  </p>
                </div>

                <div className="flex flex-col gap-space-4">
                  <Label htmlFor="withdrawal_limit">Default daily withdrawal limit</Label>
                  <div className="relative">
                    <LockKeyhole
                      aria-hidden="true"
                      className="pointer-events-none absolute left-space-7 top-1/2 size-4 -translate-y-1/2 text-ink-tertiary"
                    />
                    <Input
                      id="withdrawal_limit"
                      type="number"
                      inputMode="decimal"
                      min="0"
                      step="0.01"
                      value={withdrawalLimit}
                      onChange={(event) => setWithdrawalLimit(event.target.value)}
                      className="pl-10"
                    />
                  </div>
                  <p className="text-xs leading-relaxed text-ink-tertiary">
                    Applied to new accounts. Existing accounts keep their negotiated limits until a
                    manager adjusts them. Currently {formatMoney(Number(withdrawalLimit) || 0)}.
                  </p>
                </div>

                <div className="flex flex-col gap-space-4">
                  <Label htmlFor="deposit_limit">Default daily deposit limit</Label>
                  <div className="relative">
                    <LockKeyhole
                      aria-hidden="true"
                      className="pointer-events-none absolute left-space-7 top-1/2 size-4 -translate-y-1/2 text-ink-tertiary"
                    />
                    <Input
                      id="deposit_limit"
                      type="number"
                      inputMode="decimal"
                      min="0"
                      step="0.01"
                      value={depositLimit}
                      onChange={(event) => setDepositLimit(event.target.value)}
                      className="pl-10"
                    />
                  </div>
                  <p className="text-xs leading-relaxed text-ink-tertiary">
                    Applied to new accounts. Existing accounts keep their negotiated limits until a
                    manager adjusts them. Currently {formatMoney(Number(depositLimit) || 0)}.
                  </p>
                </div>

                <div className="flex flex-col gap-space-4">
                  <Label htmlFor="interest">Annual interest rate</Label>
                  <div className="relative">
                    <Percent
                      aria-hidden="true"
                      className="pointer-events-none absolute left-space-7 top-1/2 size-4 -translate-y-1/2 text-ink-tertiary"
                    />
                    <Input
                      id="interest"
                      type="number"
                      inputMode="decimal"
                      min="0"
                      max="100"
                      step="0.01"
                      value={interest}
                      onChange={(event) => setInterest(event.target.value)}
                      className="pl-10"
                    />
                  </div>
                  <p className="text-xs leading-relaxed text-ink-tertiary">
                    Stored as a decimal rate (for example 5% is saved as 0.0500) for exact
                    calculation.
                  </p>
                </div>
              </>
            )}
          </CardContent>
        </Card>

        <div className="flex flex-col gap-8">
          <Card>
            <CardHeader>
              <CardTitle>System availability</CardTitle>
              <p className="text-sm text-ink-tertiary">
                Freeze the bank instantly during an incident or scheduled maintenance.
              </p>
            </CardHeader>
            <CardContent className="flex flex-col gap-space-7">
              {settingsQuery.isLoading ? (
                <Skeleton className="h-16 w-full" />
              ) : (
                <>
                  <div className="flex items-center gap-space-6 rounded-md border border-border bg-surface-muted p-space-7">
                    <span
                      className={
                        frozen
                          ? "inline-flex size-9 items-center justify-center rounded-md bg-warning/10 text-warning"
                          : "inline-flex size-9 items-center justify-center rounded-md bg-success/10 text-success"
                      }
                    >
                      {frozen ? (
                        <Snowflake aria-hidden="true" className="size-4" />
                      ) : (
                        <Unlock aria-hidden="true" className="size-4" />
                      )}
                    </span>
                    <div>
                      <p className="text-sm font-semibold text-ink-secondary">
                        {frozen ? "Operations frozen" : "Operations live"}
                      </p>
                      <p className="mt-space-2 text-xs text-ink-tertiary">
                        {frozen
                          ? "Money movement is blocked bank-wide."
                          : "Deposits, withdrawals, and transfers are permitted."}
                      </p>
                    </div>
                  </div>
                  <Switch
                    id="system_frozen"
                    checked={frozen}
                    onCheckedChange={setFrozen}
                    label="Freeze system"
                    description="Blocks new deposits, withdrawals, and transfers without disabling the console."
                  />
                </>
              )}
            </CardContent>
          </Card>

          <Card>
            <CardHeader>
              <CardTitle>Change control</CardTitle>
            </CardHeader>
            <CardContent className="flex flex-col gap-space-6 text-xs leading-relaxed text-ink-tertiary">
              <p className="flex items-start gap-space-4">
                <AlertTriangle aria-hidden="true" className="mt-space-1 size-3.5 shrink-0 text-warning" />
                Settings changes are written to the audit log with the administrator identity.
              </p>
              <p className="flex items-start gap-space-4">
                <Gauge aria-hidden="true" className="mt-space-1 size-3.5 shrink-0 text-brand-accent" />
                Lowering the threshold immediately routes more activity to the approval queue.
              </p>
              <p className="flex items-start gap-space-4">
                <Snowflake aria-hidden="true" className="mt-space-1 size-3.5 shrink-0 text-brand-accent" />
                Freezing the system does not prevent managers from approving or reversing existing
                entries.
              </p>
            </CardContent>
          </Card>
        </div>
      </div>
    </div>
  );
}
