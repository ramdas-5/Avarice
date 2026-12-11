import { useEffect, useMemo, useRef, useState } from "react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { zodResolver } from "@hookform/resolvers/zod";
import { AlertCircle, ArrowRight, CheckCircle2, Search } from "lucide-react";
import { useForm } from "react-hook-form";
import { z } from "zod";

import { Alert } from "@/components/ui/alert";
import { Button } from "@/components/ui/button";
import { Dialog } from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Select } from "@/components/ui/select";
import { Textarea } from "@/components/ui/textarea";
import { useAuth } from "@/contexts/AuthContext";
import { useToast } from "@/contexts/ToastContext";
import { useDebouncedValue } from "@/hooks/useDebouncedValue";
import { accountsApi, ApiError, transactionsApi } from "@/lib/api";
import type { Transaction } from "@/lib/types";
import { formatMoney, humanize } from "@/lib/utils";

const transferSchema = z
  .object({
    from_account_id: z.string().min(1, "Choose a source account."),
    to_account_number: z
      .string()
      .min(6, "Enter a destination account number.")
      .max(20, "Account numbers are at most 20 characters."),
    amount: z
      .string()
      .min(1, "Enter an amount.")
      .refine((value) => Number(value) > 0, "Amount must be greater than zero."),
    description: z.string().max(500, "Keep the description under 500 characters.").optional(),
  })
  .refine((values) => Number.isFinite(Number(values.amount)), {
    path: ["amount"],
    message: "Enter a valid amount.",
  });

type TransferValues = z.infer<typeof transferSchema>;

export function TransferDialog({
  open,
  onOpenChange,
  defaultFromAccountId,
}: {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  defaultFromAccountId?: string;
}) {
  const { user } = useAuth();
  const { toast } = useToast();
  const queryClient = useQueryClient();
  const [apiError, setApiError] = useState<string | null>(null);
  const idempotencyKey = useRef<string>(crypto.randomUUID());

  const accountsQuery = useQuery({
    queryKey: ["accounts", "transfer-options"],
    queryFn: () => accountsApi.list({ page_size: 100, status: "ACTIVE" }),
    enabled: open,
  });

  const {
    register,
    handleSubmit,
    reset,
    watch,
    formState: { errors, isSubmitting },
  } = useForm<TransferValues>({
    resolver: zodResolver(transferSchema),
    defaultValues: {
      from_account_id: defaultFromAccountId ?? "",
      to_account_number: "",
      amount: "",
      description: "",
    },
  });

  const fromAccountId = watch("from_account_id");
  const destinationInput = watch("to_account_number");
  const debouncedDestination = useDebouncedValue(
    destinationInput?.trim().toUpperCase() ?? "",
    400,
  );

  const sourceAccount = accountsQuery.data?.items.find(
    (account) => account.id === fromAccountId,
  );

  const lookupQuery = useQuery({
    queryKey: ["account-lookup", debouncedDestination],
    queryFn: () => accountsApi.lookup(debouncedDestination),
    enabled:
      open &&
      debouncedDestination.length >= 6 &&
      debouncedDestination !== sourceAccount?.account_number,
    retry: false,
  });

  useEffect(() => {
    if (!open) return;
    idempotencyKey.current = crypto.randomUUID();
    setApiError(null);
    const first = defaultFromAccountId ?? accountsQuery.data?.items[0]?.id ?? "";
    reset({
      from_account_id: first,
      to_account_number: "",
      amount: "",
      description: "",
    });
  }, [open, defaultFromAccountId, accountsQuery.data, reset]);

  const destination = lookupQuery.data;
  const sameAccount = destination && destination.id === fromAccountId;
  const destinationError = lookupQuery.isError
    ? lookupQuery.error instanceof ApiError
      ? lookupQuery.error.message
      : "Could not verify that account."
    : sameAccount
      ? "Source and destination accounts must differ."
      : null;

  const amountValue = Number(watch("amount"));
  const insufficient =
    sourceAccount && Number.isFinite(amountValue) && amountValue > Number(sourceAccount.balance);

  const balances = useMemo(
    () =>
      accountsQuery.data?.items.map((account) => ({
        id: account.id,
        label: `${account.account_number} · ${formatMoney(account.balance, account.currency)}`,
      })) ?? [],
    [accountsQuery.data],
  );

  async function onSubmit(values: TransferValues) {
    setApiError(null);
    if (!destination) {
      setApiError("Verify the destination account number before sending.");
      return;
    }
    if (destination.id === values.from_account_id) {
      setApiError("Source and destination accounts must differ.");
      return;
    }
    try {
      const transaction = await transactionsApi.transfer({
        from_account_id: values.from_account_id,
        to_account_id: destination.id,
        amount: values.amount,
        description: values.description || undefined,
        idempotency_key: idempotencyKey.current,
      });
      toast({
        title:
          transaction.status === "PENDING"
            ? "Transfer submitted for approval"
            : "Transfer completed",
        description:
          transaction.status === "PENDING"
            ? `Reference ${transaction.reference_id}. A manager must approve this high-value transfer.`
            : `Reference ${transaction.reference_id}.`,
        variant: transaction.status === "PENDING" ? "warning" : "success",
      });
      await Promise.all([
        queryClient.invalidateQueries({ queryKey: ["accounts"] }),
        queryClient.invalidateQueries({ queryKey: ["transactions"] }),
        queryClient.invalidateQueries({ queryKey: ["dashboard"] }),
        queryClient.invalidateQueries({ queryKey: ["audit"] }),
      ]);
      onOpenChange(false);
    } catch (caught) {
      setApiError(
        caught instanceof ApiError ? caught.message : "The transfer could not be completed.",
      );
    }
  }

  return (
    <Dialog
      open={open}
      onOpenChange={onOpenChange}
      title="Send a transfer"
      description="Move funds between accounts. High-value transfers may require manager approval."
      footer={
        <>
          <Button type="button" variant="outline" onClick={() => onOpenChange(false)} disabled={isSubmitting}>
            Cancel
          </Button>
          <Button type="submit" form="transfer-form" loading={isSubmitting}>
            <ArrowRight aria-hidden="true" className="size-4" />
            {isSubmitting ? "Sending…" : "Send transfer"}
          </Button>
        </>
      }
    >
      <form id="transfer-form" onSubmit={handleSubmit(onSubmit)} noValidate className="flex flex-col gap-space-7">
        {apiError ? (
          <Alert variant="error" title="Transfer not completed">
            {apiError}
          </Alert>
        ) : null}

        <div className="flex flex-col gap-space-4">
          <Label htmlFor="from_account_id">From account</Label>
          <Select
            id="from_account_id"
            aria-invalid={Boolean(errors.from_account_id) || undefined}
            {...register("from_account_id")}
            disabled={accountsQuery.isLoading}
          >
            <option value="">Select an account</option>
            {balances.map((account) => (
              <option key={account.id} value={account.id}>
                {account.label}
              </option>
            ))}
          </Select>
          {errors.from_account_id ? (
            <p className="text-xs text-destructive">{errors.from_account_id.message}</p>
          ) : null}
          {sourceAccount ? (
            <p className="text-xs text-ink-tertiary">
              Available balance: {formatMoney(sourceAccount.balance, sourceAccount.currency)} ·
              Daily limit: {formatMoney(sourceAccount.daily_transfer_limit, sourceAccount.currency)}
            </p>
          ) : null}
        </div>

        <div className="flex flex-col gap-space-4">
          <Label htmlFor="to_account_number">Destination account number</Label>
          <div className="relative">
            <Input
              id="to_account_number"
              autoComplete="off"
              placeholder="AV000000000000"
              className="pr-10 uppercase"
              aria-invalid={Boolean(errors.to_account_number || destinationError) || undefined}
              {...register("to_account_number")}
            />
            <span className="absolute right-space-4 top-1/2 -translate-y-1/2 text-ink-tertiary">
              {lookupQuery.isFetching ? (
                <Search aria-hidden="true" className="size-4 animate-pulse" />
              ) : destination && !destinationError ? (
                <CheckCircle2 aria-hidden="true" className="size-4 text-success" />
              ) : null}
            </span>
          </div>
          {errors.to_account_number ? (
            <p className="text-xs text-destructive">{errors.to_account_number.message}</p>
          ) : null}
          {destinationError ? (
            <p className="inline-flex items-center gap-space-3 text-xs text-warning">
              <AlertCircle aria-hidden="true" className="size-3.5" />
              {destinationError}
            </p>
          ) : null}
          {destination && !destinationError ? (
            <div className="rounded-md border border-success/25 bg-success/5 p-space-6 text-xs">
              <p className="font-semibold text-ink-secondary">{destination.owner_name}</p>
              <p className="mt-space-2 text-ink-tertiary">
                {destination.account_number} · {humanize(destination.status)} ·{" "}
                {destination.currency}
              </p>
            </div>
          ) : null}
        </div>

        <div className="grid gap-space-6 sm:grid-cols-2">
          <div className="flex flex-col gap-space-4">
            <Label htmlFor="amount">Amount</Label>
            <Input
              id="amount"
              type="number"
              inputMode="decimal"
              min="0"
              step="0.01"
              placeholder="0.00"
              aria-invalid={Boolean(errors.amount || insufficient) || undefined}
              {...register("amount")}
            />
            {errors.amount ? (
              <p className="text-xs text-destructive">{errors.amount.message}</p>
            ) : null}
            {insufficient ? (
              <p className="text-xs text-warning">Amount exceeds the available balance.</p>
            ) : null}
          </div>
          <div className="flex flex-col gap-space-4">
            <Label htmlFor="description">Note (optional)</Label>
            <Textarea
              id="description"
              rows={1}
              placeholder="Rent, invoice, family…"
              className="min-h-10 resize-none"
              {...register("description")}
            />
          </div>
        </div>

        {user?.role === "CONSUMER" ? (
          <p className="text-[11px] leading-relaxed text-ink-tertiary">
            Transfers above the bank's high-value threshold are held for manager
            approval. Your daily transfer limit applies to all outgoing activity.
          </p>
        ) : null}
      </form>
    </Dialog>
  );
}

const cashSchema = z.object({
  account_id: z.string().min(1, "Choose an account."),
  amount: z
    .string()
    .min(1, "Enter an amount.")
    .refine((value) => Number(value) > 0, "Amount must be greater than zero."),
  description: z.string().max(500).optional(),
});

type CashValues = z.infer<typeof cashSchema>;

export function CashDialog({
  open,
  onOpenChange,
  mode,
  defaultAccountId,
}: {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  mode: "deposit" | "withdraw";
  defaultAccountId?: string;
}) {
  const { toast } = useToast();
  const queryClient = useQueryClient();
  const [apiError, setApiError] = useState<string | null>(null);
  const idempotencyKey = useRef<string>(crypto.randomUUID());

  const accountsQuery = useQuery({
    queryKey: ["accounts", "cash-options"],
    queryFn: () => accountsApi.list({ page_size: 100 }),
    enabled: open,
  });

  const {
    register,
    handleSubmit,
    reset,
    watch,
    formState: { errors, isSubmitting },
  } = useForm<CashValues>({
    resolver: zodResolver(cashSchema),
    defaultValues: { account_id: defaultAccountId ?? "", amount: "", description: "" },
  });

  const accountId = watch("account_id");
  const account = accountsQuery.data?.items.find((item) => item.id === accountId);

  useEffect(() => {
    if (!open) return;
    idempotencyKey.current = crypto.randomUUID();
    setApiError(null);
    reset({
      account_id: defaultAccountId ?? accountsQuery.data?.items[0]?.id ?? "",
      amount: "",
      description: "",
    });
  }, [open, defaultAccountId, accountsQuery.data, reset]);

  async function onSubmit(values: CashValues) {
    setApiError(null);
    try {
      const payload = {
        account_id: values.account_id,
        amount: values.amount,
        description: values.description || undefined,
        idempotency_key: idempotencyKey.current,
      };
      const transaction: Transaction =
        mode === "deposit"
          ? await transactionsApi.deposit(payload)
          : await transactionsApi.withdraw(payload);
      toast({
        title:
          transaction.status === "PENDING"
            ? `${mode === "deposit" ? "Deposit" : "Withdrawal"} pending approval`
            : `${mode === "deposit" ? "Deposit" : "Withdrawal"} completed`,
        description:
          transaction.status === "PENDING"
            ? `Reference ${transaction.reference_id}. A manager must approve it.`
            : `Reference ${transaction.reference_id}.`,
        variant: transaction.status === "PENDING" ? "warning" : "success",
      });
      await Promise.all([
        queryClient.invalidateQueries({ queryKey: ["accounts"] }),
        queryClient.invalidateQueries({ queryKey: ["transactions"] }),
        queryClient.invalidateQueries({ queryKey: ["dashboard"] }),
        queryClient.invalidateQueries({ queryKey: ["audit"] }),
      ]);
      onOpenChange(false);
    } catch (caught) {
      setApiError(
        caught instanceof ApiError
          ? caught.message
          : `The ${mode} could not be completed.`,
      );
    }
  }

  const label = mode === "deposit" ? "Deposit cash" : "Withdraw cash";

  return (
    <Dialog
      open={open}
      onOpenChange={onOpenChange}
      title={label}
      description={
        mode === "deposit"
          ? "Credit an account from an over-the-counter cash deposit."
          : "Debit an account for an over-the-counter cash withdrawal."
      }
      footer={
        <>
          <Button type="button" variant="outline" onClick={() => onOpenChange(false)} disabled={isSubmitting}>
            Cancel
          </Button>
          <Button type="submit" form="cash-form" loading={isSubmitting}>
            {mode === "deposit" ? "Post deposit" : "Post withdrawal"}
          </Button>
        </>
      }
    >
      <form id="cash-form" onSubmit={handleSubmit(onSubmit)} noValidate className="flex flex-col gap-space-7">
        {apiError ? (
          <Alert variant="error" title={`${label} not completed`}>
            {apiError}
          </Alert>
        ) : null}

        <div className="flex flex-col gap-space-4">
          <Label htmlFor="cash_account_id">Account</Label>
          <Select id="cash_account_id" {...register("account_id")} aria-invalid={Boolean(errors.account_id) || undefined}>
            <option value="">Select an account</option>
            {accountsQuery.data?.items.map((item) => (
              <option key={item.id} value={item.id}>
                {item.account_number} · {item.user?.full_name ?? "Account holder"} ·{" "}
                {formatMoney(item.balance, item.currency)}
              </option>
            ))}
          </Select>
          {errors.account_id ? (
            <p className="text-xs text-destructive">{errors.account_id.message}</p>
          ) : null}
          {account ? (
            <p className="text-xs text-ink-tertiary">
              Balance {formatMoney(account.balance, account.currency)} · Status{" "}
              {humanize(account.status)} · Daily limit{" "}
              {formatMoney(account.daily_transfer_limit, account.currency)}
            </p>
          ) : null}
        </div>

        <div className="grid gap-space-6 sm:grid-cols-2">
          <div className="flex flex-col gap-space-4">
            <Label htmlFor="cash_amount">Amount</Label>
            <Input
              id="cash_amount"
              type="number"
              inputMode="decimal"
              min="0"
              step="0.01"
              placeholder="0.00"
              aria-invalid={Boolean(errors.amount) || undefined}
              {...register("amount")}
            />
            {errors.amount ? (
              <p className="text-xs text-destructive">{errors.amount.message}</p>
            ) : null}
          </div>
          <div className="flex flex-col gap-space-4">
            <Label htmlFor="cash_description">Note (optional)</Label>
            <Textarea
              id="cash_description"
              rows={1}
              placeholder="Cash deposit reference…"
              className="min-h-10 resize-none"
              {...register("description")}
            />
          </div>
        </div>

        <p className="text-[11px] leading-relaxed text-ink-tertiary">
          Amounts above the bank's high-value threshold are submitted for manager
          approval before balances change.
        </p>
      </form>
    </Dialog>
  );
}

export function CashRequestDialog({
  open,
  onOpenChange,
  mode,
  defaultAccountId,
}: {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  mode: "deposit" | "withdraw";
  defaultAccountId?: string;
}) {
  const { toast } = useToast();
  const queryClient = useQueryClient();
  const [apiError, setApiError] = useState<string | null>(null);
  const idempotencyKey = useRef<string>(crypto.randomUUID());

  const accountsQuery = useQuery({
    queryKey: ["accounts", "request-options"],
    queryFn: () => accountsApi.list({ page_size: 100, status: "ACTIVE" }),
    enabled: open,
  });

  const {
    register,
    handleSubmit,
    reset,
    watch,
    formState: { errors, isSubmitting },
  } = useForm<CashValues>({
    resolver: zodResolver(cashSchema),
    defaultValues: { account_id: defaultAccountId ?? "", amount: "", description: "" },
  });

  const accountId = watch("account_id");
  const account = accountsQuery.data?.items.find((item) => item.id === accountId);

  useEffect(() => {
    if (!open) return;
    idempotencyKey.current = crypto.randomUUID();
    setApiError(null);
    reset({
      account_id: defaultAccountId ?? accountsQuery.data?.items[0]?.id ?? "",
      amount: "",
      description: "",
    });
  }, [open, defaultAccountId, accountsQuery.data, reset]);

  async function onSubmit(values: CashValues) {
    setApiError(null);
    try {
      const payload = {
        account_id: values.account_id,
        amount: values.amount,
        description: values.description || undefined,
        idempotency_key: idempotencyKey.current,
      };
      const transaction: Transaction =
        mode === "deposit"
          ? await transactionsApi.requestDeposit(payload)
          : await transactionsApi.requestWithdrawal(payload);
      toast({
        title: `${mode === "deposit" ? "Deposit" : "Withdrawal"} request submitted`,
        description: `Reference ${transaction.reference_id}. Staff or a manager must approve it before cash ${mode === "deposit" ? "is credited" : "is paid out"}.`,
        variant: "warning",
      });
      await Promise.all([
        queryClient.invalidateQueries({ queryKey: ["accounts"] }),
        queryClient.invalidateQueries({ queryKey: ["transactions"] }),
        queryClient.invalidateQueries({ queryKey: ["dashboard"] }),
      ]);
      onOpenChange(false);
    } catch (caught) {
      setApiError(
        caught instanceof ApiError
          ? caught.message
          : `The ${mode} request could not be submitted.`,
      );
    }
  }

  const label = mode === "deposit" ? "Request a deposit" : "Request a withdrawal";

  return (
    <Dialog
      open={open}
      onOpenChange={onOpenChange}
      title={label}
      description={
        mode === "deposit"
          ? "Ask your branch to accept a cash deposit into one of your accounts."
          : "Ask your branch to pay out cash from one of your accounts."
      }
      footer={
        <>
          <Button type="button" variant="outline" onClick={() => onOpenChange(false)} disabled={isSubmitting}>
            Cancel
          </Button>
          <Button type="submit" form="cash-request-form" loading={isSubmitting}>
            Submit request
          </Button>
        </>
      }
    >
      <form id="cash-request-form" onSubmit={handleSubmit(onSubmit)} noValidate className="flex flex-col gap-space-7">
        {apiError ? (
          <Alert variant="error" title="Request not submitted">
            {apiError}
          </Alert>
        ) : null}

        <div className="flex flex-col gap-space-4">
          <Label htmlFor="request_account_id">Account</Label>
          <Select
            id="request_account_id"
            {...register("account_id")}
            aria-invalid={Boolean(errors.account_id) || undefined}
            disabled={accountsQuery.isLoading}
          >
            <option value="">Select an account</option>
            {accountsQuery.data?.items.map((item) => (
              <option key={item.id} value={item.id}>
                {item.account_number} · {formatMoney(item.balance, item.currency)}
              </option>
            ))}
          </Select>
          {errors.account_id ? (
            <p className="text-xs text-destructive">{errors.account_id.message}</p>
          ) : null}
          {account ? (
            <p className="text-xs text-ink-tertiary">
              Balance {formatMoney(account.balance, account.currency)} · Daily limit{" "}
              {formatMoney(account.daily_transfer_limit, account.currency)}
            </p>
          ) : null}
        </div>

        <div className="grid gap-space-6 sm:grid-cols-2">
          <div className="flex flex-col gap-space-4">
            <Label htmlFor="request_amount">Amount</Label>
            <Input
              id="request_amount"
              type="number"
              inputMode="decimal"
              min="0"
              step="0.01"
              placeholder="0.00"
              aria-invalid={Boolean(errors.amount) || undefined}
              {...register("amount")}
            />
            {errors.amount ? (
              <p className="text-xs text-destructive">{errors.amount.message}</p>
            ) : null}
          </div>
          <div className="flex flex-col gap-space-4">
            <Label htmlFor="request_description">Note (optional)</Label>
            <Textarea
              id="request_description"
              rows={1}
              placeholder="Salary, rent, cash pickup…"
              className="min-h-10 resize-none"
              {...register("description")}
            />
          </div>
        </div>

        <p className="text-[11px] leading-relaxed text-ink-tertiary">
          Requests post nothing until a staff member or manager approves them. Staff can decide
          deposit and withdrawal requests; managers can also review anything staff submit.
        </p>
      </form>
    </Dialog>
  );
}
