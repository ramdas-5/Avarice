import { useState } from "react";
import { zodResolver } from "@hookform/resolvers/zod";
import {
  Check,
  Eye,
  EyeOff,
  KeyRound,
  LogOut,
  ShieldAlert,
  ShieldCheck,
  X,
} from "lucide-react";
import { useForm } from "react-hook-form";
import { useNavigate } from "react-router-dom";
import { z } from "zod";

import { Brand } from "@/components/brand";
import { Alert } from "@/components/ui/alert";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { useAuth } from "@/contexts/AuthContext";
import { useToast } from "@/contexts/ToastContext";
import { ApiError } from "@/lib/api";

const SPECIAL_CHARACTERS = /[!@#$%^&*()\-_=+[\]{};:,.?/]/;

const schema = z
  .object({
    current_password: z.string().min(1, "Enter your current password."),
    new_password: z
      .string()
      .min(12, "Use at least 12 characters.")
      .regex(/[A-Z]/, "Add an uppercase letter.")
      .regex(/[a-z]/, "Add a lowercase letter.")
      .regex(/\d/, "Add a number.")
      .regex(SPECIAL_CHARACTERS, "Add a special character."),
    confirm_password: z.string().min(1, "Confirm the new password."),
  })
  .refine((values) => values.new_password === values.confirm_password, {
    path: ["confirm_password"],
    message: "Passwords do not match.",
  })
  .refine((values) => values.new_password !== values.current_password, {
    path: ["new_password"],
    message: "Choose a password different from the current one.",
  });

type FormValues = z.infer<typeof schema>;

const RULES = [
  { label: "At least 12 characters", test: (value: string) => value.length >= 12 },
  { label: "Uppercase letter", test: (value: string) => /[A-Z]/.test(value) },
  { label: "Lowercase letter", test: (value: string) => /[a-z]/.test(value) },
  { label: "Number", test: (value: string) => /\d/.test(value) },
  { label: "Special character", test: (value: string) => SPECIAL_CHARACTERS.test(value) },
];

export default function ChangePasswordPage() {
  const { user, changePassword, logout } = useAuth();
  const { toast } = useToast();
  const navigate = useNavigate();
  const [showPasswords, setShowPasswords] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const {
    register,
    handleSubmit,
    watch,
    formState: { errors, isSubmitting },
  } = useForm<FormValues>({
    resolver: zodResolver(schema),
    defaultValues: { current_password: "", new_password: "", confirm_password: "" },
  });

  const newPassword = watch("new_password");

  async function onSubmit(values: FormValues) {
    setError(null);
    try {
      await changePassword(values.current_password, values.new_password);
      toast({
        title: "Password updated",
        description: "Your session was rotated and all prior tokens were revoked.",
        variant: "success",
      });
      navigate("/dashboard", { replace: true });
    } catch (caught) {
      setError(
        caught instanceof ApiError
          ? caught.message
          : "Could not update the password. Try again.",
      );
    }
  }

  async function handleSignOut() {
    await logout();
    navigate("/login", { replace: true });
  }

  return (
    <div className="relative min-h-screen overflow-hidden bg-background text-foreground">
      <div aria-hidden="true" className="pointer-events-none absolute inset-0 app-atmosphere" />
      <div aria-hidden="true" className="pointer-events-none absolute inset-0 surface-grid opacity-70" />

      <div className="relative z-10 mx-auto flex min-h-screen w-full max-w-3xl flex-col justify-center gap-8 px-4 py-10 lg:px-8">
        <div className="flex items-center justify-between gap-space-6">
          <Brand />
          <Button variant="ghost" size="sm" onClick={handleSignOut}>
            <LogOut aria-hidden="true" className="size-4" />
            Sign out
          </Button>
        </div>

        <div className="rounded-xl border border-border bg-card/90 p-space-8 shadow-1 backdrop-blur">
          <div className="flex flex-col gap-space-4 border-b border-border pb-space-8">
            <span className="inline-flex w-fit items-center gap-space-3 rounded-sm border border-warning/30 bg-warning/10 px-space-6 py-space-3 text-xs font-semibold uppercase tracking-[0.14em] text-warning">
              <ShieldAlert aria-hidden="true" className="size-3.5" />
              {user?.must_change_password ? "Password rotation required" : "Credential update"}
            </span>
            <h1 className="text-4xl font-semibold tracking-tight text-ink-secondary">
              {user?.must_change_password ? "Replace your temporary password" : "Update your password"}
            </h1>
            <p className="max-w-xl text-sm leading-relaxed text-ink-tertiary">
              {user?.must_change_password
                ? `Welcome, ${user.full_name}. For security, the temporary credential issued by your administrator cannot be used for banking operations. Set a private password to continue.`
                : "Choose a strong password. All other active sessions will be revoked when you save."}
            </p>
          </div>

          <form onSubmit={handleSubmit(onSubmit)} noValidate className="mt-space-8 grid gap-space-7">
            {error ? (
              <Alert variant="error" title="Password not updated">
                {error}
              </Alert>
            ) : null}

            <div className="flex flex-col gap-space-4">
              <Label htmlFor="current_password">Current password</Label>
              <Input
                id="current_password"
                type={showPasswords ? "text" : "password"}
                autoComplete="current-password"
                aria-invalid={Boolean(errors.current_password) || undefined}
                {...register("current_password")}
              />
              {errors.current_password ? (
                <p className="text-xs text-destructive">{errors.current_password.message}</p>
              ) : null}
            </div>

            <div className="grid gap-space-6 sm:grid-cols-2">
              <div className="flex flex-col gap-space-4">
                <Label htmlFor="new_password">New password</Label>
                <Input
                  id="new_password"
                  type={showPasswords ? "text" : "password"}
                  autoComplete="new-password"
                  aria-invalid={Boolean(errors.new_password) || undefined}
                  {...register("new_password")}
                />
                {errors.new_password ? (
                  <p className="text-xs text-destructive">{errors.new_password.message}</p>
                ) : null}
              </div>
              <div className="flex flex-col gap-space-4">
                <Label htmlFor="confirm_password">Confirm new password</Label>
                <Input
                  id="confirm_password"
                  type={showPasswords ? "text" : "password"}
                  autoComplete="new-password"
                  aria-invalid={Boolean(errors.confirm_password) || undefined}
                  {...register("confirm_password")}
                />
                {errors.confirm_password ? (
                  <p className="text-xs text-destructive">{errors.confirm_password.message}</p>
                ) : null}
              </div>
            </div>

            <button
              type="button"
              onClick={() => setShowPasswords((visible) => !visible)}
              aria-pressed={showPasswords}
              className="inline-flex w-fit items-center gap-space-3 rounded-sm text-xs font-medium text-ink-tertiary transition-colors duration-fast hover:text-ink-secondary focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
            >
              {showPasswords ? (
                <EyeOff aria-hidden="true" className="size-3.5" />
              ) : (
                <Eye aria-hidden="true" className="size-3.5" />
              )}
              {showPasswords ? "Hide passwords" : "Show passwords"}
            </button>

            <div className="rounded-md border border-border bg-surface-base/40 p-space-6">
              <p className="text-xs font-semibold uppercase tracking-[0.08em] text-ink-tertiary">
                Password requirements
              </p>
              <ul className="mt-space-6 grid gap-space-4 sm:grid-cols-2">
                {RULES.map((rule) => {
                  const passed = rule.test(newPassword ?? "");
                  return (
                    <li key={rule.label} className="flex items-center gap-space-4 text-xs">
                      <span
                        aria-hidden="true"
                        className={
                          passed
                            ? "inline-flex size-4 items-center justify-center rounded-full bg-success/15 text-success"
                            : "inline-flex size-4 items-center justify-center rounded-full bg-surface-muted/10 text-ink-tertiary"
                        }
                      >
                        {passed ? <Check className="size-3" /> : <X className="size-3" />}
                      </span>
                      <span className={passed ? "text-ink-secondary" : "text-ink-tertiary"}>
                        {rule.label}
                      </span>
                    </li>
                  );
                })}
              </ul>
            </div>

            <div className="flex flex-col gap-space-6 sm:flex-row sm:items-center sm:justify-between">
              <div className="inline-flex items-center gap-space-4 text-xs text-ink-tertiary">
                <ShieldCheck aria-hidden="true" className="size-3.5 text-brand-accent" />
                Argon2id hashing · session rotation · replay detection
              </div>
              <Button type="submit" size="lg" loading={isSubmitting}>
                <KeyRound aria-hidden="true" className="size-4" />
                {isSubmitting ? "Saving…" : "Save new password"}
              </Button>
            </div>
          </form>
        </div>
      </div>
    </div>
  );
}
