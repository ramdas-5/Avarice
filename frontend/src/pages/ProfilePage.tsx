import { useEffect, useState } from "react";
import { zodResolver } from "@hookform/resolvers/zod";
import {
  BadgeCheck,
  CalendarDays,
  KeyRound,
  LogOut,
  Mail,
  Phone,
  ShieldCheck,
  UserRound,
} from "lucide-react";
import { useForm } from "react-hook-form";
import { Link, useNavigate } from "react-router-dom";
import { z } from "zod";

import { PageHeader } from "@/components/page-header";
import { StatusBadge } from "@/components/status-badge";
import { Alert } from "@/components/ui/alert";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { useAuth } from "@/contexts/AuthContext";
import { useToast } from "@/contexts/ToastContext";
import { ApiError, authApi } from "@/lib/api";
import { formatDate, formatDateTime, humanize, initials } from "@/lib/utils";

const schema = z.object({
  full_name: z.string().min(1, "Enter your full name.").max(255),
  phone: z.string().max(32).optional(),
});

type FormValues = z.infer<typeof schema>;

export default function ProfilePage() {
  const { user, setUser, logout } = useAuth();
  const { toast } = useToast();
  const navigate = useNavigate();
  const [error, setError] = useState<string | null>(null);
  const [signingOut, setSigningOut] = useState(false);

  const {
    register,
    handleSubmit,
    reset,
    formState: { errors, isSubmitting, isDirty },
  } = useForm<FormValues>({
    resolver: zodResolver(schema),
    defaultValues: {
      full_name: user?.full_name ?? "",
      phone: user?.phone ?? "",
    },
  });

  useEffect(() => {
    reset({
      full_name: user?.full_name ?? "",
      phone: user?.phone ?? "",
    });
  }, [user?.full_name, user?.phone, reset]);

  if (!user) return null;

  async function onSubmit(values: FormValues) {
    setError(null);
    try {
      const updated = await authApi.updateProfile({
        full_name: values.full_name,
        phone: values.phone || null,
      });
      setUser(updated);
      toast({
        title: "Profile saved",
        description: "Your contact details were updated and audited.",
        variant: "success",
      });
    } catch (caught) {
      setError(
        caught instanceof ApiError ? caught.message : "The profile could not be saved.",
      );
    }
  }

  async function handleSignOutAll() {
    setSigningOut(true);
    try {
      await logout(true);
      navigate("/login", { replace: true });
    } finally {
      setSigningOut(false);
    }
  }

  return (
    <div className="flex flex-col gap-8">
      <PageHeader
        eyebrow="Account"
        title="My profile"
        description="Your identity, contact details, and session posture."
      />

      <div className="grid gap-8 lg:grid-cols-[1fr_1.2fr]">
        <Card className="relative overflow-hidden">
          <span aria-hidden="true" className="absolute inset-x-0 top-0 h-px bg-brand-accent/60" />
          <CardContent className="flex flex-col gap-space-8 p-space-8">
            <div className="flex items-center gap-space-7">
              <span className="inline-flex size-14 items-center justify-center rounded-lg bg-brand-accent/15 text-base font-bold text-brand-accent">
                {initials(user.full_name)}
              </span>
              <div className="min-w-0">
                <p className="truncate text-2xl font-semibold text-ink-secondary">
                  {user.full_name}
                </p>
                <p className="truncate text-xs text-ink-tertiary">{user.email}</p>
              </div>
            </div>

            <div className="flex flex-wrap gap-space-4">
              <StatusBadge value={user.role} />
              <StatusBadge value={user.kyc_status} />
              <StatusBadge value={user.is_active ? "ACTIVE" : "SUSPENDED"} />
            </div>

            <dl className="flex flex-col gap-space-6 border-t border-border pt-space-7">
              <div className="flex items-center justify-between gap-space-6">
                <dt className="inline-flex shrink-0 items-center gap-space-4 text-xs text-ink-tertiary">
                  <Mail aria-hidden="true" className="size-3.5" />
                  Email
                </dt>
                <dd className="min-w-0 truncate text-right text-xs text-ink-secondary">
                  {user.email}
                </dd>
              </div>
              <div className="flex items-center justify-between gap-space-6">
                <dt className="inline-flex shrink-0 items-center gap-space-4 text-xs text-ink-tertiary">
                  <Phone aria-hidden="true" className="size-3.5" />
                  Phone
                </dt>
                <dd className="min-w-0 truncate text-right text-xs text-ink-secondary">
                  {user.phone ?? "Not set"}
                </dd>
              </div>
              <div className="flex items-center justify-between gap-space-6">
                <dt className="inline-flex shrink-0 items-center gap-space-4 text-xs text-ink-tertiary">
                  <CalendarDays aria-hidden="true" className="size-3.5" />
                  Member since
                </dt>
                <dd className="min-w-0 text-right text-xs text-ink-secondary">
                  {formatDate(user.created_at)}
                </dd>
              </div>
              <div className="flex items-center justify-between gap-space-6">
                <dt className="inline-flex shrink-0 items-center gap-space-4 text-xs text-ink-tertiary">
                  <BadgeCheck aria-hidden="true" className="size-3.5" />
                  KYC verified
                </dt>
                <dd className="min-w-0 text-right text-xs text-ink-secondary">
                  {user.kyc_verified_at ? formatDateTime(user.kyc_verified_at) : "Not verified"}
                </dd>
              </div>
            </dl>
          </CardContent>
        </Card>

        <Card>
          <CardHeader>
            <CardTitle>Contact details</CardTitle>
            <p className="text-sm text-ink-tertiary">
              Keep these current so branch staff can reach you about account activity.
            </p>
          </CardHeader>
          <CardContent>
            <form onSubmit={handleSubmit(onSubmit)} noValidate className="flex flex-col gap-space-7">
              {error ? (
                <Alert variant="error" title="Profile not saved">
                  {error}
                </Alert>
              ) : null}

              <div className="flex flex-col gap-space-4">
                <Label htmlFor="profile_name">Full name</Label>
                <div className="relative">
                  <UserRound
                    aria-hidden="true"
                    className="pointer-events-none absolute left-space-7 top-1/2 size-4 -translate-y-1/2 text-ink-tertiary"
                  />
                  <Input
                    id="profile_name"
                    autoComplete="name"
                    className="pl-10"
                    aria-invalid={Boolean(errors.full_name) || undefined}
                    {...register("full_name")}
                  />
                </div>
                {errors.full_name ? (
                  <p className="text-xs text-destructive">{errors.full_name.message}</p>
                ) : null}
              </div>

              <div className="flex flex-col gap-space-4">
                <Label htmlFor="profile_phone">Phone number</Label>
                <div className="relative">
                  <Phone
                    aria-hidden="true"
                    className="pointer-events-none absolute left-space-7 top-1/2 size-4 -translate-y-1/2 text-ink-tertiary"
                  />
                  <Input
                    id="profile_phone"
                    autoComplete="tel"
                    className="pl-10"
                    aria-invalid={Boolean(errors.phone) || undefined}
                    {...register("phone")}
                  />
                </div>
                {errors.phone ? (
                  <p className="text-xs text-destructive">{errors.phone.message}</p>
                ) : null}
              </div>

              <div className="flex justify-end">
                <Button type="submit" loading={isSubmitting} disabled={!isDirty}>
                  Save profile
                </Button>
              </div>
            </form>
          </CardContent>
        </Card>
      </div>

      <div className="grid gap-8 lg:grid-cols-2">
        <Card>
          <CardHeader>
            <CardTitle>Security</CardTitle>
            <p className="text-sm text-ink-tertiary">
              Credentials and sessions are controlled here.
            </p>
          </CardHeader>
          <CardContent className="flex flex-col gap-space-6">
            <div className="flex items-start gap-space-6 rounded-md border border-border bg-surface-muted p-space-7">
              <span className="inline-flex size-9 shrink-0 items-center justify-center rounded-md bg-brand-accent/10 text-brand-accent">
                <KeyRound aria-hidden="true" className="size-4" />
              </span>
              <div className="flex-1">
                <p className="text-sm font-semibold text-ink-secondary">Password</p>
                <p className="mt-space-2 text-xs leading-relaxed text-ink-tertiary">
                  Changing your password revokes every other refresh token, including sessions on
                  other devices.
                </p>
              </div>
              <Button asChild variant="outline" size="sm">
                <Link to="/change-password">Change</Link>
              </Button>
            </div>

            <div className="flex items-start gap-space-6 rounded-md border border-border bg-surface-muted p-space-7">
              <span className="inline-flex size-9 shrink-0 items-center justify-center rounded-md bg-warning/10 text-warning">
                <LogOut aria-hidden="true" className="size-4" />
              </span>
              <div className="flex-1">
                <p className="text-sm font-semibold text-ink-secondary">All sessions</p>
                <p className="mt-space-2 text-xs leading-relaxed text-ink-tertiary">
                  Sign out of every device and invalidate all refresh tokens tied to this identity.
                </p>
              </div>
              <Button
                variant="outline"
                size="sm"
                onClick={handleSignOutAll}
                loading={signingOut}
              >
                Sign out all
              </Button>
            </div>

            {user.must_change_password ? (
              <Alert variant="warning" title="Password rotation pending">
                Banking operations remain blocked until you replace your temporary password.
              </Alert>
            ) : null}
          </CardContent>
        </Card>

        <Card>
          <CardHeader>
            <CardTitle>Session posture</CardTitle>
            <p className="text-sm text-ink-tertiary">
              How this console keeps your session safe.
            </p>
          </CardHeader>
          <CardContent className="flex flex-col gap-space-6 text-xs leading-relaxed text-ink-tertiary">
            <div className="flex items-start gap-space-5">
              <ShieldCheck aria-hidden="true" className="mt-space-1 size-4 shrink-0 text-brand-accent" />
              <p>
                Access tokens live only in memory for 15 minutes. They are never written to local
                storage or JavaScript-accessible cookies.
              </p>
            </div>
            <div className="flex items-start gap-space-5">
              <ShieldCheck aria-hidden="true" className="mt-space-1 size-4 shrink-0 text-brand-accent" />
              <p>
                Refresh credentials use HttpOnly, SameSite=Strict cookies and rotate on every use.
                Reuse of a rotated token revokes the entire session family.
              </p>
            </div>
            <div className="flex items-start gap-space-5">
              <ShieldCheck aria-hidden="true" className="mt-space-1 size-4 shrink-0 text-brand-accent" />
              <p>
                Your role is <span className="text-ink-secondary">{humanize(user.role)}</span>.
                Role guards are enforced by the API on every request, not by the interface alone.
              </p>
            </div>
          </CardContent>
        </Card>
      </div>
    </div>
  );
}
