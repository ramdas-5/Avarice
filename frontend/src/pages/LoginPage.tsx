import { useState } from "react";
import { zodResolver } from "@hookform/resolvers/zod";
import {
  ArrowLeft,
  ArrowRight,
  Eye,
  EyeOff,
  Fingerprint,
  KeyRound,
  LockKeyhole,
  ShieldCheck,
  UserCheck,
} from "lucide-react";
import { useForm } from "react-hook-form";
import { Link, useLocation, useNavigate, type Location } from "react-router-dom";
import { z } from "zod";

import { Brand } from "@/components/brand";
import { Alert } from "@/components/ui/alert";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { useAuth } from "@/contexts/AuthContext";
import { useToast } from "@/contexts/ToastContext";
import { ApiError } from "@/lib/api";

const schema = z.object({
  email: z.string().email("Enter a valid work email address."),
  password: z.string().min(1, "Enter your password."),
});

type FormValues = z.infer<typeof schema>;

const FEATURES = [
  {
    icon: Fingerprint,
    title: "Provisioned identities",
    body: "No public signup. Access is issued by an administrator and verified against role guards on every request.",
  },
  {
    icon: KeyRound,
    title: "Rotating sessions",
    body: "Short-lived access tokens pair with HttpOnly refresh cookies, rotation, and replay detection.",
  },
  {
    icon: ShieldCheck,
    title: "Immutable records",
    body: "Every financial movement produces a ledger entry and an append-only audit trail.",
  },
] as const;

export default function LoginPage() {
  const { login } = useAuth();
  const { toast } = useToast();
  const navigate = useNavigate();
  const location = useLocation() as Location<{ from?: string } | null>;
  const [showPassword, setShowPassword] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const {
    register,
    handleSubmit,
    formState: { errors, isSubmitting },
  } = useForm<FormValues>({
    resolver: zodResolver(schema),
    defaultValues: { email: "", password: "" },
  });

  async function onSubmit(values: FormValues) {
    setError(null);
    try {
      const data = await login(values.email, values.password);
      toast({
        title: "Welcome back",
        description: data.must_change_password
          ? "Your temporary password must be rotated before you continue."
          : "Your secure session is active.",
        variant: "success",
      });
      if (data.must_change_password) {
        navigate("/change-password", { replace: true });
      } else {
        const target = location.state?.from ?? "/dashboard";
        navigate(target.startsWith("/") ? target : "/dashboard", { replace: true });
      }
    } catch (caught) {
      setError(
        caught instanceof ApiError
          ? caught.message
          : "Unable to sign in right now. Try again shortly.",
      );
    }
  }

  return (
    <div className="relative min-h-screen overflow-x-clip bg-background text-foreground">
      <div aria-hidden="true" className="pointer-events-none absolute inset-0 app-atmosphere" />
      <div aria-hidden="true" className="pointer-events-none absolute inset-0 surface-grid opacity-70" />

      <div className="relative z-10 mx-auto grid min-h-screen w-full max-w-6xl grid-cols-1 gap-8 px-4 py-6 sm:py-8 lg:grid-cols-[1.1fr_1fr] lg:items-center lg:gap-16 lg:px-8">
        <section className="flex flex-col gap-space-8 lg:pr-8">
          <Brand to="/" />

          <div className="flex flex-col gap-space-6">
            <span className="inline-flex w-fit items-center gap-space-3 rounded-sm border border-brand-accent/30 bg-brand-accent/10 px-space-6 py-space-3 text-xs font-semibold uppercase tracking-[0.14em] text-brand-accent">
              <ShieldCheck aria-hidden="true" className="size-3.5" />
              Restricted banking console
            </span>
            <h1 className="max-w-xl text-balance text-4xl font-semibold leading-tight tracking-tight text-ink-secondary">
              Control every ledger movement with verified authority.
            </h1>
            <p className="max-w-lg text-sm leading-relaxed text-ink-tertiary sm:text-base">
              Avarice 2.O is a role-aware banking operations system. Sign in with
              the credentials issued by your administrator to manage accounts,
              approve high-value activity, and review the audit trail.
            </p>
          </div>

          <dl className="grid gap-space-6 sm:grid-cols-3">
            {FEATURES.map(({ icon: Icon, title, body }) => (
              <div key={title} className="flex flex-col gap-space-6 rounded-lg border border-border bg-card/70 p-space-8 backdrop-blur">
                <span className="inline-flex size-8 items-center justify-center rounded-sm bg-brand-accent/10 text-brand-accent">
                  <Icon aria-hidden="true" className="size-4" />
                </span>
                <div className="flex flex-col gap-space-3">
                  <dt className="text-sm font-semibold text-ink-secondary">{title}</dt>
                  <dd className="text-xs leading-relaxed text-ink-tertiary">{body}</dd>
                </div>
              </div>
            ))}
          </dl>

          <p className="text-xs text-ink-tertiary">
            Need access? Contact a branch administrator. Consumer self-registration
            does not exist by design.
          </p>
        </section>

        <section aria-labelledby="login-heading" className="w-full">
          <Link
            to="/"
            className="mb-space-6 inline-flex items-center gap-space-3 rounded-sm text-xs font-medium text-ink-tertiary transition-colors duration-fast hover:text-ink-secondary focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
          >
            <ArrowLeft aria-hidden="true" className="size-3.5" />
            Back to home
          </Link>
          <div className="mx-auto w-full max-w-md rounded-xl border border-border bg-card/90 p-space-8 shadow-1 backdrop-blur">
            <div className="flex flex-col gap-space-3 border-b border-border pb-space-8">
              <p className="text-xs font-semibold uppercase tracking-[0.18em] text-brand-accent">
                Secure sign in
              </p>
              <h2 id="login-heading" className="text-4xl font-semibold tracking-tight text-ink-secondary">
                Access your workspace
              </h2>
              <p className="text-sm leading-relaxed text-ink-tertiary">
                Use the email and temporary password provided by your bank
                administrator.
              </p>
            </div>

            <form onSubmit={handleSubmit(onSubmit)} noValidate className="mt-space-8 flex flex-col gap-space-7">
              {error ? (
                <Alert variant="error" title="Sign in failed">
                  {error}
                </Alert>
              ) : null}

              <div className="flex flex-col gap-space-4">
                <Label htmlFor="email">Email address</Label>
                <Input
                  id="email"
                  type="email"
                  autoComplete="username"
                  inputMode="email"
                  placeholder="you@bank.com"
                  aria-invalid={Boolean(errors.email) || undefined}
                  aria-describedby={errors.email ? "email-error" : undefined}
                  {...register("email")}
                />
                {errors.email ? (
                  <p id="email-error" className="text-xs text-destructive">
                    {errors.email.message}
                  </p>
                ) : null}
              </div>

              <div className="flex flex-col gap-space-4">
                <div className="flex items-center justify-between gap-space-6">
                  <Label htmlFor="password">Password</Label>
                  <span className="text-xs text-ink-tertiary">Case sensitive</span>
                </div>
                <div className="relative">
                  <Input
                    id="password"
                    type={showPassword ? "text" : "password"}
                    autoComplete="current-password"
                    placeholder="Enter your password"
                    className="pr-11"
                    aria-invalid={Boolean(errors.password) || undefined}
                    aria-describedby={errors.password ? "password-error" : undefined}
                    {...register("password")}
                  />
                  <button
                    type="button"
                    onClick={() => setShowPassword((visible) => !visible)}
                    aria-label={showPassword ? "Hide password" : "Show password"}
                    aria-pressed={showPassword}
                    className="absolute right-space-3 top-1/2 -translate-y-1/2 rounded-sm p-space-3 text-ink-tertiary transition-colors duration-fast hover:bg-foreground/10 hover:text-ink-secondary focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
                  >
                    {showPassword ? (
                      <EyeOff aria-hidden="true" className="size-4" />
                    ) : (
                      <Eye aria-hidden="true" className="size-4" />
                    )}
                  </button>
                </div>
                {errors.password ? (
                  <p id="password-error" className="text-xs text-destructive">
                    {errors.password.message}
                  </p>
                ) : null}
              </div>

              <Button type="submit" size="lg" loading={isSubmitting} className="w-full">
                {isSubmitting ? "Verifying…" : "Sign in securely"}
                {!isSubmitting ? <ArrowRight aria-hidden="true" className="size-4" /> : null}
              </Button>

              <div className="flex items-start gap-space-4 rounded-md border border-border bg-surface-muted p-space-6 text-xs leading-relaxed text-ink-tertiary">
                <LockKeyhole aria-hidden="true" className="mt-space-1 size-3.5 shrink-0 text-brand-accent" />
                <p>
                  Access tokens are held in memory. Refresh credentials are stored
                  in an HttpOnly, SameSite=Strict cookie and rotated on every use.
                </p>
              </div>
            </form>

            <div className="mt-space-8 flex flex-wrap items-center justify-between gap-space-4 border-t border-border pt-space-7 text-xs text-ink-tertiary">
              <span className="inline-flex items-center gap-space-3">
                <UserCheck aria-hidden="true" className="size-3.5" />
                Provisioned accounts only
              </span>
              <button
                type="button"
                onClick={() =>
                  toast({
                    title: "Access support",
                    description:
                      "Contact your branch administrator to have credentials reissued.",
                    variant: "info",
                  })
                }
                className="rounded-sm font-medium text-brand-accent transition-colors duration-fast hover:underline focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
              >
                Access help
              </button>
            </div>
          </div>

          <p className="mt-space-7 text-center text-xs leading-relaxed text-ink-tertiary">
            By continuing you agree that all activity is recorded in the
            immutable audit log.
          </p>
        </section>
      </div>
    </div>
  );
}
