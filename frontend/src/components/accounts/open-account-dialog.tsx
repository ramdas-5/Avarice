import { useEffect, useState } from "react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { zodResolver } from "@hookform/resolvers/zod";
import { Landmark, Plus } from "lucide-react";
import { useForm } from "react-hook-form";
import { z } from "zod";

import { Alert } from "@/components/ui/alert";
import { Button } from "@/components/ui/button";
import { Dialog } from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Select } from "@/components/ui/select";
import { useAuth } from "@/contexts/AuthContext";
import { useToast } from "@/contexts/ToastContext";
import { accountsApi, ApiError, describeApiError, usersApi } from "@/lib/api";
import { formatMoney, humanize } from "@/lib/utils";

const schema = z.object({
  user_id: z.string().min(1, "Choose the account holder."),
  account_type: z.enum(["SAVINGS", "CHECKING"]),
  currency: z.string().length(3, "Use a three-letter currency code."),
  daily_transfer_limit: z
    .string()
    .optional()
    .refine(
      (value) => !value || (Number(value) > 0 && Number.isFinite(Number(value))),
      "Enter a positive limit or leave it blank.",
    ),
});

type FormValues = z.infer<typeof schema>;

export function OpenAccountDialog({
  open,
  onOpenChange,
  defaultUserId,
}: {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  defaultUserId?: string;
}) {
  const { user } = useAuth();
  const { toast } = useToast();
  const queryClient = useQueryClient();
  const [apiError, setApiError] = useState<string | null>(null);

  const usersQuery = useQuery({
    queryKey: ["users", "account-owners"],
    queryFn: () => usersApi.list({ page_size: 100, is_active: true }),
    enabled: open,
  });

  const {
    register,
    handleSubmit,
    reset,
    watch,
    formState: { errors, isSubmitting },
  } = useForm<FormValues>({
    resolver: zodResolver(schema),
    defaultValues: {
      user_id: defaultUserId ?? "",
      account_type: "SAVINGS",
      currency: "USD",
      daily_transfer_limit: "",
    },
  });

  const selectedUserId = watch("user_id");
  const owners = (usersQuery.data?.items ?? []).filter((candidate) => {
    if (candidate.role === "ADMIN") return false;
    if (user?.role === "STAFF") return candidate.role === "CONSUMER";
    if (user?.role === "MANAGER") {
      return candidate.role === "CONSUMER" || candidate.role === "STAFF";
    }
    return true;
  });
  const selectedOwner = owners.find((candidate) => candidate.id === selectedUserId);
  const kycBlocked =
    selectedOwner?.role === "CONSUMER" && selectedOwner.kyc_status !== "VERIFIED";

  useEffect(() => {
    if (!open) return;
    setApiError(null);
    reset({
      user_id: defaultUserId ?? "",
      account_type: "SAVINGS",
      currency: "USD",
      daily_transfer_limit: "",
    });
  }, [open, defaultUserId, reset]);

  async function onSubmit(values: FormValues) {
    setApiError(null);
    try {
      const account = await accountsApi.create({
        user_id: values.user_id,
        account_type: values.account_type,
        currency: values.currency.toUpperCase(),
        daily_transfer_limit: values.daily_transfer_limit || undefined,
      });
      toast({
        title: "Account opened",
        description: `${account.account_number} is ready with a ${formatMoney(
          account.daily_transfer_limit,
          account.currency,
        )} daily transfer limit.`,
        variant: "success",
      });
      await Promise.all([
        queryClient.invalidateQueries({ queryKey: ["accounts"] }),
        queryClient.invalidateQueries({ queryKey: ["dashboard"] }),
        queryClient.invalidateQueries({ queryKey: ["audit"] }),
      ]);
      onOpenChange(false);
    } catch (caught) {
      setApiError(
        caught instanceof ApiError
          ? describeApiError(caught)
          : "The account could not be opened.",
      );
    }
  }

  return (
    <Dialog
      open={open}
      onOpenChange={onOpenChange}
      title="Open a bank account"
      description="Accounts are provisioned by an administrator, manager, or staff member. Consumer accounts require verified KYC."
      footer={
        <>
          <Button
            type="button"
            variant="outline"
            onClick={() => onOpenChange(false)}
            disabled={isSubmitting}
          >
            Cancel
          </Button>
          <Button
            type="submit"
            form="open-account-form"
            loading={isSubmitting}
            disabled={kycBlocked}
          >
            <Plus aria-hidden="true" className="size-4" />
            {isSubmitting ? "Opening…" : "Open account"}
          </Button>
        </>
      }
    >
      <form
        id="open-account-form"
        onSubmit={handleSubmit(onSubmit)}
        noValidate
        className="flex flex-col gap-space-7"
      >
        {apiError ? (
          <Alert variant="error" title="Account not opened">
            {apiError}
          </Alert>
        ) : null}

        <div className="flex flex-col gap-space-4">
          <Label htmlFor="owner">Account holder</Label>
          <Select
            id="owner"
            aria-invalid={Boolean(errors.user_id) || undefined}
            {...register("user_id")}
            disabled={usersQuery.isLoading}
          >
            <option value="">
              {usersQuery.isLoading ? "Loading people…" : "Select a person"}
            </option>
            {owners.map((candidate) => (
              <option key={candidate.id} value={candidate.id}>
                {candidate.full_name} · {humanize(candidate.role)} · {humanize(candidate.kyc_status)}
              </option>
            ))}
          </Select>
          {errors.user_id ? (
            <p className="text-xs text-destructive">{errors.user_id.message}</p>
          ) : null}
          {kycBlocked ? (
            <p className="text-xs text-warning">
              This customer must complete KYC verification before an account can be opened.
            </p>
          ) : null}
        </div>

        <div className="grid gap-space-6 sm:grid-cols-2">
          <div className="flex flex-col gap-space-4">
            <Label htmlFor="account_type">Product</Label>
            <Select id="account_type" {...register("account_type")}>
              <option value="SAVINGS">Savings</option>
              <option value="CHECKING">Checking</option>
            </Select>
          </div>
          <div className="flex flex-col gap-space-4">
            <Label htmlFor="currency">Currency</Label>
            <Input
              id="currency"
              maxLength={3}
              placeholder="USD"
              className="uppercase"
              aria-invalid={Boolean(errors.currency) || undefined}
              {...register("currency")}
            />
            {errors.currency ? (
              <p className="text-xs text-destructive">{errors.currency.message}</p>
            ) : null}
          </div>
        </div>

        <div className="flex flex-col gap-space-4">
          <Label htmlFor="daily_transfer_limit">Daily transfer limit (optional)</Label>
          <Input
            id="daily_transfer_limit"
            type="number"
            inputMode="decimal"
            min="0"
            step="0.01"
            placeholder="Uses the bank default when blank"
            aria-invalid={Boolean(errors.daily_transfer_limit) || undefined}
            {...register("daily_transfer_limit")}
          />
          {errors.daily_transfer_limit ? (
            <p className="text-xs text-destructive">{errors.daily_transfer_limit.message}</p>
          ) : null}
        </div>

        <div className="flex items-start gap-space-6 rounded-md border border-border bg-surface-base/40 p-space-7 text-xs leading-relaxed text-ink-tertiary">
          <Landmark aria-hidden="true" className="mt-space-1 size-4 shrink-0 text-brand-accent" />
          <p>
            A unique account number is generated automatically and the opening event is written to
            the immutable audit log.
          </p>
        </div>
      </form>
    </Dialog>
  );
}
