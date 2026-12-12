import { useEffect, useState } from "react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { zodResolver } from "@hookform/resolvers/zod";
import {
  BadgeCheck,
  CheckCircle2,
  Copy,
  Fingerprint,
  KeyRound,
  LogOut,
  ShieldAlert,
  UserPlus,
  UserRoundCheck,
  UserRoundX,
  XCircle,
} from "lucide-react";
import { useForm } from "react-hook-form";
import { z } from "zod";

import { StatusBadge } from "@/components/status-badge";
import { Alert } from "@/components/ui/alert";
import { Button } from "@/components/ui/button";
import { Dialog } from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Select } from "@/components/ui/select";
import { useAuth } from "@/contexts/AuthContext";
import { useToast } from "@/contexts/ToastContext";
import { ApiError, branchesApi, describeApiError, usersApi } from "@/lib/api";
import type { Role, UserPublic } from "@/lib/types";
import { copyToClipboard, formatDate, formatDateTime, humanize, initials } from "@/lib/utils";

function canManage(actor: UserPublic, target: UserPublic): boolean {
  if (actor.id === target.id) return false;
  if (actor.role === "ADMIN") return target.role !== "ADMIN";
  if (actor.role === "MANAGER") {
    return target.role === "STAFF" || target.role === "CONSUMER";
  }
  return false;
}

const provisionSchema = z.object({
  email: z.string().email("Enter a valid email address."),
  full_name: z.string().min(1, "Enter the person's full name.").max(255),
  phone: z.string().max(32).optional(),
  role: z.enum(["MANAGER", "STAFF", "CONSUMER"]),
  branch_id: z.string().optional(),
  temporary_password: z
    .string()
    .optional()
    .refine((value) => !value || value.length >= 12, "Use at least 12 characters.")
    .refine((value) => !value || /[A-Z]/.test(value), "Include an uppercase letter.")
    .refine((value) => !value || /[a-z]/.test(value), "Include a lowercase letter.")
    .refine((value) => !value || /\d/.test(value), "Include a digit.")
    .refine(
      (value) => !value || /[^A-Za-z0-9]/.test(value),
      "Include a special character (for example ! @ # $).",
    ),
});

type ProvisionValues = z.infer<typeof provisionSchema>;

function TemporaryPasswordPanel({
  email,
  password,
}: {
  email: string;
  password: string;
}) {
  const { toast } = useToast();
  const [copied, setCopied] = useState(false);

  async function handleCopy() {
    try {
      await copyToClipboard(password);
      setCopied(true);
      window.setTimeout(() => setCopied(false), 2500);
    } catch {
      toast({
        title: "Copy unavailable",
        description: "Select the password and copy it manually.",
        variant: "warning",
      });
    }
  }

  return (
    <div className="flex flex-col gap-space-6 rounded-md border border-warning/30 bg-warning/5 p-space-8">
      <div className="flex items-start gap-space-5">
        <KeyRound aria-hidden="true" className="mt-space-1 size-4 shrink-0 text-warning" />
        <div>
          <p className="text-sm font-semibold text-ink-secondary">Temporary credential</p>
          <p className="mt-space-2 text-xs leading-relaxed text-ink-tertiary">
            Share this with {email}. It is shown only once and must be changed at first sign-in.
          </p>
        </div>
      </div>
      <div className="flex items-center gap-space-5 rounded-sm border border-border bg-surface-raised px-space-6 py-space-5">
        <code className="min-w-0 flex-1 break-all font-mono text-sm text-ink-secondary">
          {password}
        </code>
        <Button type="button" variant="outline" size="sm" onClick={handleCopy}>
          {copied ? (
            <CheckCircle2 aria-hidden="true" className="size-3.5 text-success" />
          ) : (
            <Copy aria-hidden="true" className="size-3.5" />
          )}
          {copied ? "Copied" : "Copy"}
        </Button>
      </div>
    </div>
  );
}

export function ProvisionUserDialog({
  open,
  onOpenChange,
}: {
  open: boolean;
  onOpenChange: (open: boolean) => void;
}) {
  const { user } = useAuth();
  const { toast } = useToast();
  const queryClient = useQueryClient();
  const [apiError, setApiError] = useState<string | null>(null);
  const [result, setResult] = useState<{ email: string; temporaryPassword: string } | null>(
    null,
  );

  const creatableRoles: Role[] =
    user?.role === "ADMIN" ? ["MANAGER", "STAFF", "CONSUMER"] : ["STAFF", "CONSUMER"];

  const branchesQuery = useQuery({
    queryKey: ["branches", "options"],
    queryFn: () => branchesApi.list({ page_size: 100 }),
    enabled: open,
  });

  const {
    register,
    handleSubmit,
    reset,
    formState: { errors, isSubmitting },
  } = useForm<ProvisionValues>({
    resolver: zodResolver(provisionSchema),
    defaultValues: {
      email: "",
      full_name: "",
      phone: "",
      role: "CONSUMER",
      branch_id: "",
      temporary_password: "",
    },
  });

  useEffect(() => {
    if (!open) return;
    setApiError(null);
    setResult(null);
    reset({
      email: "",
      full_name: "",
      phone: "",
      role: "CONSUMER",
      branch_id: "",
      temporary_password: "",
    });
  }, [open, reset]);

  async function onSubmit(values: ProvisionValues) {
    setApiError(null);
    try {
      const response = await usersApi.create({
        email: values.email,
        full_name: values.full_name,
        phone: values.phone || null,
        role: values.role,
        branch_id: values.branch_id || undefined,
        temporary_password: values.temporary_password || undefined,
      });
      toast({
        title: "Person provisioned",
        description: `${response.user.full_name} can now sign in with the issued credential.`,
        variant: "success",
      });
      await Promise.all([
        queryClient.invalidateQueries({ queryKey: ["users"] }),
        queryClient.invalidateQueries({ queryKey: ["dashboard"] }),
        queryClient.invalidateQueries({ queryKey: ["audit"] }),
      ]);
      if (response.temporary_password) {
        setResult({
          email: response.user.email,
          temporaryPassword: response.temporary_password,
        });
      } else {
        onOpenChange(false);
      }
    } catch (caught) {
      setApiError(
        caught instanceof ApiError
          ? describeApiError(caught)
          : "The person could not be provisioned.",
      );
    }
  }

  return (
    <Dialog
      open={open}
      onOpenChange={onOpenChange}
      title={result ? "Credential issued" : "Provision a person"}
      description={
        result
          ? "Hand over the temporary password through a secure channel."
          : "There is no public signup. Every identity is created here by an authorized operator."
      }
      footer={
        result ? (
          <Button type="button" onClick={() => onOpenChange(false)}>
            Done
          </Button>
        ) : (
          <>
            <Button
              type="button"
              variant="outline"
              onClick={() => onOpenChange(false)}
              disabled={isSubmitting}
            >
              Cancel
            </Button>
            <Button type="submit" form="provision-form" loading={isSubmitting}>
              <UserPlus aria-hidden="true" className="size-4" />
              {isSubmitting ? "Provisioning…" : "Provision person"}
            </Button>
          </>
        )
      }
    >
      {result ? (
        <TemporaryPasswordPanel email={result.email} password={result.temporaryPassword} />
      ) : (
        <form
          id="provision-form"
          onSubmit={handleSubmit(onSubmit)}
          noValidate
          className="flex flex-col gap-space-7"
        >
          {apiError ? (
            <Alert variant="error" title="Provisioning failed">
              {apiError}
            </Alert>
          ) : null}

          <div className="grid gap-space-6 sm:grid-cols-2">
            <div className="flex flex-col gap-space-4">
              <Label htmlFor="full_name">Full name</Label>
              <Input
                id="full_name"
                autoComplete="name"
                aria-invalid={Boolean(errors.full_name) || undefined}
                {...register("full_name")}
              />
              {errors.full_name ? (
                <p className="text-xs text-destructive">{errors.full_name.message}</p>
              ) : null}
            </div>
            <div className="flex flex-col gap-space-4">
              <Label htmlFor="phone">Phone (optional)</Label>
              <Input id="phone" autoComplete="tel" {...register("phone")} />
            </div>
          </div>

          <div className="flex flex-col gap-space-4">
            <Label htmlFor="provision_email">Email address</Label>
            <Input
              id="provision_email"
              type="email"
              autoComplete="email"
              aria-invalid={Boolean(errors.email) || undefined}
              {...register("email")}
            />
            {errors.email ? (
              <p className="text-xs text-destructive">{errors.email.message}</p>
            ) : null}
          </div>

          <div className="flex flex-col gap-space-4">
            <Label htmlFor="provision_branch">Branch (optional)</Label>
            <Select id="provision_branch" {...register("branch_id")}>
              <option value="">No branch</option>
              {(branchesQuery.data?.items ?? []).map((branch) => (
                <option key={branch.id} value={branch.id}>
                  {branch.branch_name} ({branch.branch_code})
                </option>
              ))}
            </Select>
            <p className="text-xs leading-relaxed text-ink-tertiary">
              A branch scopes managers and staff to their own customers. Administrators create
              branches first.
            </p>
          </div>

          <div className="grid gap-space-6 sm:grid-cols-2">
            <div className="flex flex-col gap-space-4">
              <Label htmlFor="provision_role">Role</Label>
              <Select id="provision_role" {...register("role")}>
                {creatableRoles.map((role) => (
                  <option key={role} value={role}>
                    {humanize(role)}
                  </option>
                ))}
              </Select>
              <p className="text-xs leading-relaxed text-ink-tertiary">
                Managers can create staff and consumers. Only administrators can create managers.
              </p>
            </div>
            <div className="flex flex-col gap-space-4">
              <Label htmlFor="temporary_password">Initial password (optional)</Label>
              <Input
                id="temporary_password"
                type="password"
                autoComplete="new-password"
                placeholder="Generated automatically"
                aria-invalid={Boolean(errors.temporary_password) || undefined}
                {...register("temporary_password")}
              />
              {errors.temporary_password ? (
                <p className="text-xs text-destructive">
                  {errors.temporary_password.message}
                </p>
              ) : (
                <p className="text-xs leading-relaxed text-ink-tertiary">
                  Leave blank to generate a strong password. Otherwise use 12+ characters with
                  upper case, lower case, a digit, and a symbol.
                </p>
              )}
            </div>
          </div>

          <div className="flex items-start gap-space-6 rounded-md border border-border bg-surface-muted p-space-7 text-xs leading-relaxed text-ink-tertiary">
            <Fingerprint aria-hidden="true" className="mt-space-1 size-4 shrink-0 text-brand-accent" />
            <p>
              Consumers start with KYC pending. Staff are verified automatically. All provisioned
              users must rotate their password at first sign-in.
            </p>
          </div>
        </form>
      )}
    </Dialog>
  );
}

export function UserDetailDialog({
  target,
  open,
  onOpenChange,
}: {
  target: UserPublic | null;
  open: boolean;
  onOpenChange: (open: boolean) => void;
}) {
  const { user: actor } = useAuth();
  const { toast } = useToast();
  const queryClient = useQueryClient();
  const [current, setCurrent] = useState<UserPublic | null>(target);
  const [busy, setBusy] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [tempPassword, setTempPassword] = useState<string | null>(null);
  const [nextRole, setNextRole] = useState<Role>("CONSUMER");

  useEffect(() => {
    if (!open) return;
    setCurrent(target);
    setError(null);
    setTempPassword(null);
    if (target) setNextRole(target.role);
  }, [open, target]);

  if (!current) return null;

  const manageable = actor ? canManage(actor, current) : false;
  const canChangeRole =
    manageable && actor?.role === "ADMIN" && current.role !== "ADMIN";
  const isConsumerOrStaff = current.role === "CONSUMER" || current.role === "STAFF";

  async function refresh() {
    await Promise.all([
      queryClient.invalidateQueries({ queryKey: ["users"] }),
      queryClient.invalidateQueries({ queryKey: ["dashboard"] }),
      queryClient.invalidateQueries({ queryKey: ["audit"] }),
    ]);
  }

  async function runAction(
    key: string,
    action: () => Promise<UserPublic>,
  ): Promise<boolean> {
    setBusy(key);
    setError(null);
    try {
      const updated = await action();
      setCurrent(updated);
      await refresh();
      return true;
    } catch (caught) {
      setError(
        caught instanceof ApiError
          ? describeApiError(caught)
          : "The action could not be completed.",
      );
      return false;
    } finally {
      setBusy(null);
    }
  }

  async function handleKyc(status: "VERIFIED" | "REJECTED") {
    const ok = await runAction(`kyc-${status}`, () =>
      usersApi.updateKyc(current!.id, status),
    );
    if (!ok) return;
    toast({
      title: status === "VERIFIED" ? "KYC verified" : "KYC rejected",
      description:
        status === "VERIFIED"
          ? "The customer can now open accounts and send money."
          : "The customer cannot transact until verification succeeds.",
      variant: status === "VERIFIED" ? "success" : "warning",
    });
  }

  async function handleActivation() {
    const wasActive = current!.is_active;
    const ok = await runAction("activation", () =>
      usersApi.update(current!.id, { is_active: !wasActive }),
    );
    if (!ok) return;
    toast({
      title: wasActive ? "User deactivated" : "User reactivated",
      description: wasActive
        ? "All active sessions were revoked immediately."
        : "The user can sign in again with a valid credential.",
      variant: wasActive ? "warning" : "success",
    });
  }

  async function handleRoleChange() {
    const ok = await runAction("role", () => usersApi.update(current!.id, { role: nextRole }));
    if (!ok) return;
    toast({
      title: "Role updated",
      description: `The account now has ${humanize(nextRole).toLowerCase()} privileges.`,
      variant: "success",
    });
  }

  async function handleResetPassword() {
    setBusy("reset");
    setError(null);
    try {
      const response = await usersApi.resetPassword(current!.id);
      setTempPassword(response.temporary_password);
      setCurrent({ ...current!, must_change_password: true });
      await refresh();
      toast({
        title: "Password reset",
        description: "All existing sessions were revoked.",
        variant: "success",
      });
    } catch (caught) {
      setError(
        caught instanceof ApiError
          ? describeApiError(caught)
          : "The password could not be reset.",
      );
    } finally {
      setBusy(null);
    }
  }

  async function handleForceLogout() {
    setBusy("logout");
    setError(null);
    try {
      await usersApi.forceLogout(current!.id);
      toast({
        title: "Sessions revoked",
        description: "Every refresh token for this user has been invalidated.",
        variant: "success",
      });
      await refresh();
    } catch (caught) {
      setError(
        caught instanceof ApiError
          ? describeApiError(caught)
          : "Sessions could not be revoked.",
      );
    } finally {
      setBusy(null);
    }
  }

  return (
    <Dialog
      open={open}
      onOpenChange={onOpenChange}
      title="Person record"
      description={`Created ${formatDate(current.created_at)}`}
      footer={
        <Button type="button" variant="outline" onClick={() => onOpenChange(false)}>
          Close
        </Button>
      }
    >
      <div className="flex flex-col gap-space-8">
        {error ? (
          <Alert variant="error" title="Action failed">
            {error}
          </Alert>
        ) : null}

        <div className="flex items-center gap-space-7">
          <span className="inline-flex size-12 items-center justify-center rounded-lg bg-brand-accent/15 text-sm font-bold text-brand-accent">
            {initials(current.full_name)}
          </span>
          <div className="min-w-0 flex-1">
            <p className="truncate text-2xl font-semibold text-ink-secondary">
              {current.full_name}
            </p>
            <p className="truncate text-xs text-ink-tertiary">{current.email}</p>
          </div>
          <div className="flex flex-col items-end gap-space-3">
            <StatusBadge value={current.role} />
            <StatusBadge value={current.kyc_status} />
          </div>
        </div>

        {tempPassword ? (
          <TemporaryPasswordPanel email={current.email} password={tempPassword} />
        ) : null}

        <dl className="grid gap-space-6 sm:grid-cols-2">
          <div className="rounded-md border border-border bg-surface-muted p-space-6">
            <dt className="text-xs uppercase tracking-[0.08em] text-ink-tertiary">Phone</dt>
            <dd className="mt-space-3 text-sm text-ink-secondary">{current.phone ?? "—"}</dd>
          </div>
          <div className="rounded-md border border-border bg-surface-muted p-space-6">
            <dt className="text-xs uppercase tracking-[0.08em] text-ink-tertiary">
              Account status
            </dt>
            <dd className="mt-space-3">
              <StatusBadge value={current.is_active ? "ACTIVE" : "SUSPENDED"} />
            </dd>
          </div>
          <div className="rounded-md border border-border bg-surface-muted p-space-6">
            <dt className="text-xs uppercase tracking-[0.08em] text-ink-tertiary">
              KYC verified at
            </dt>
            <dd className="mt-space-3 text-sm text-ink-secondary">
              {current.kyc_verified_at ? formatDateTime(current.kyc_verified_at) : "Not verified"}
            </dd>
          </div>
          <div className="rounded-md border border-border bg-surface-muted p-space-6">
            <dt className="text-xs uppercase tracking-[0.08em] text-ink-tertiary">
              Must change password
            </dt>
            <dd className="mt-space-3 text-sm text-ink-secondary">
              {current.must_change_password ? "Yes" : "No"}
            </dd>
          </div>
        </dl>

        {manageable ? (
          <div className="flex flex-col gap-space-6 border-t border-border pt-space-8">
            <p className="text-xs font-semibold uppercase tracking-[0.1em] text-ink-tertiary">
              Administrative actions
            </p>

            {isConsumerOrStaff ? (
              <div className="flex flex-wrap gap-space-4">
                <Button
                  size="sm"
                  variant="success"
                  onClick={() => handleKyc("VERIFIED")}
                  loading={busy === "kyc-VERIFIED"}
                  disabled={current.kyc_status === "VERIFIED"}
                >
                  <BadgeCheck aria-hidden="true" className="size-4" />
                  Verify KYC
                </Button>
                <Button
                  size="sm"
                  variant="outline"
                  onClick={() => handleKyc("REJECTED")}
                  loading={busy === "kyc-REJECTED"}
                  disabled={current.kyc_status === "REJECTED"}
                >
                  <XCircle aria-hidden="true" className="size-4" />
                  Reject KYC
                </Button>
              </div>
            ) : null}

            <div className="flex flex-wrap gap-space-4">
              <Button
                size="sm"
                variant="outline"
                onClick={handleResetPassword}
                loading={busy === "reset"}
              >
                <KeyRound aria-hidden="true" className="size-4" />
                Reset password
              </Button>
              <Button
                size="sm"
                variant="outline"
                onClick={handleForceLogout}
                loading={busy === "logout"}
              >
                <LogOut aria-hidden="true" className="size-4" />
                Revoke sessions
              </Button>
              <Button
                size="sm"
                variant={current.is_active ? "destructive" : "success"}
                onClick={handleActivation}
                loading={busy === "activation"}
              >
                {current.is_active ? (
                  <UserRoundX aria-hidden="true" className="size-4" />
                ) : (
                  <UserRoundCheck aria-hidden="true" className="size-4" />
                )}
                {current.is_active ? "Deactivate" : "Reactivate"}
              </Button>
            </div>

            {canChangeRole ? (
              <div className="flex flex-col gap-space-4 rounded-md border border-border bg-surface-muted p-space-7 sm:flex-row sm:items-end">
                <div className="flex flex-1 flex-col gap-space-4">
                  <Label htmlFor="next_role">Change role</Label>
                  <Select
                    id="next_role"
                    value={nextRole}
                    onChange={(event) => setNextRole(event.target.value as Role)}
                  >
                    <option value="MANAGER">Manager</option>
                    <option value="STAFF">Staff</option>
                    <option value="CONSUMER">Consumer</option>
                  </Select>
                </div>
                <Button
                  size="sm"
                  onClick={handleRoleChange}
                  loading={busy === "role"}
                  disabled={nextRole === current.role}
                >
                  Apply role
                </Button>
              </div>
            ) : null}

            {current.is_active ? (
              <p className="flex items-center gap-space-3 text-xs text-ink-tertiary">
                <ShieldAlert aria-hidden="true" className="size-3.5 text-warning" />
                Deactivating or changing the role of a user revokes every active session.
              </p>
            ) : null}
          </div>
        ) : (
          <p className="flex items-center gap-space-3 border-t border-border pt-space-7 text-xs text-ink-tertiary">
            <ShieldAlert aria-hidden="true" className="size-3.5" />
            This record is read-only for your role.
          </p>
        )}
      </div>
    </Dialog>
  );
}
