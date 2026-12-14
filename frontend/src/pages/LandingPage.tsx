import { Link } from "react-router-dom";
import {
  ArrowLeftRight,
  ArrowRight,
  Banknote,
  Building2,
  CheckCircle2,
  ClipboardCheck,
  Fingerprint,
  KeyRound,
  Landmark,
  LockKeyhole,
  ScrollText,
  ShieldCheck,
  Users,
  Wallet,
  type LucideIcon,
} from "lucide-react";

import { Brand, BrandFooter } from "@/components/brand";
import { Button } from "@/components/ui/button";

interface Feature {
  icon: LucideIcon;
  title: string;
  body: string;
}

const FEATURES: Feature[] = [
  {
    icon: Wallet,
    title: "Personal accounts",
    body: "Checking and savings products with transparent daily limits, balances, and statements in one place.",
  },
  {
    icon: Building2,
    title: "Branch operations",
    body: "Staff can process verified deposits and withdrawals while every movement flows through the ledger.",
  },
  {
    icon: ClipboardCheck,
    title: "Layered approvals",
    body: "High-value requests route to a senior approver. Nobody can decide their own entry unless they are an admin.",
  },
  {
    icon: Banknote,
    title: "Consumer loans",
    body: "Apply in the console and follow a clear staff, manager, and admin review before the principal is credited.",
  },
];

const SECURITY: Feature[] = [
  {
    icon: Fingerprint,
    title: "Provisioned identities",
    body: "There is no anonymous self-service signup. Access is issued by an administrator and checked on every request.",
  },
  {
    icon: KeyRound,
    title: "Rotating sessions",
    body: "Short-lived access tokens pair with HttpOnly refresh cookies, rotation, and replay detection.",
  },
  {
    icon: ScrollText,
    title: "Immutable records",
    body: "Every financial movement creates a ledger entry and an append-only audit record that cannot be erased.",
  },
];

const STEPS = [
  {
    title: "Visit your branch",
    body: "Ask your branch to open a checking or savings account for you.",
    icon: Users,
  },
  {
    title: "Verify your identity",
    body: "Complete KYC in person with a government-issued ID.",
    icon: ShieldCheck,
  },
  {
    title: "Receive credentials",
    body: "An administrator provisions your account and issues a temporary password.",
    icon: LockKeyhole,
  },
] as const;

function MockConsole() {
  return (
    <div
      aria-hidden="true"
      className="relative w-full max-w-md overflow-hidden rounded-lg border border-border bg-card p-space-8 shadow-1"
    >
      <div className="flex items-start justify-between gap-space-6">
        <div>
          <p className="text-xs font-semibold uppercase tracking-[0.12em] text-ink-tertiary">
            Total position
          </p>
          <p className="mt-space-2 text-4xl font-semibold tracking-tight text-ink-secondary">
            $248,320.00
          </p>
        </div>
        <span className="inline-flex items-center gap-space-3 rounded-sm border border-success/30 bg-success/10 px-space-6 py-space-3 text-xs font-semibold text-success">
          <CheckCircle2 className="size-3.5" />
          Active
        </span>
      </div>

      <div className="mt-space-8 grid grid-cols-1 gap-space-6 min-[420px]:grid-cols-2">
        <div className="rounded-md border border-border bg-surface-muted p-space-7">
          <p className="flex items-center gap-space-3 text-xs text-ink-tertiary">
            <Landmark className="size-3.5" />
            Checking
          </p>
          <p className="mt-space-2 text-sm font-semibold text-ink-secondary">
            $142,800.00
          </p>
        </div>
        <div className="rounded-md border border-border bg-surface-muted p-space-7">
          <p className="flex items-center gap-space-3 text-xs text-ink-tertiary">
            <Banknote className="size-3.5" />
            Savings
          </p>
          <p className="mt-space-2 text-sm font-semibold text-ink-secondary">
            $105,520.00
          </p>
        </div>
      </div>

      <div className="mt-space-6 rounded-md border border-border bg-surface-muted p-space-7">
        <div className="flex items-center justify-between gap-space-6">
          <p className="flex items-center gap-space-3 text-xs font-semibold text-ink-secondary">
            <ArrowLeftRight className="size-3.5 text-brand-accent" />
            Pending approval
          </p>
          <span className="rounded-sm border border-warning/30 bg-warning/10 px-space-6 py-space-3 text-xs font-semibold text-warning">
            Manager review
          </span>
        </div>
        <div className="mt-space-6 flex items-center justify-between gap-space-6 border-t border-border pt-space-6">
          <div>
            <p className="text-sm font-medium text-ink-secondary">
              Transfer · $18,400.00
            </p>
            <p className="mt-space-2 text-xs text-ink-tertiary">
              Elevates to a senior decision automatically.
            </p>
          </div>
          <span className="inline-flex size-8 shrink-0 items-center justify-center rounded-sm bg-brand-accent/10 text-brand-accent">
            <ArrowRight className="size-4" />
          </span>
        </div>
      </div>

      <div className="mt-space-6 flex items-center justify-between gap-space-6 border-t border-border pt-space-6 text-xs text-ink-tertiary">
        <span className="inline-flex items-center gap-space-3">
          <ShieldCheck className="size-3.5 text-brand-accent" />
          Session verified
        </span>
        <span className="inline-flex items-center gap-space-3">
          <ScrollText className="size-3.5 text-brand-accent" />
          Audit recorded
        </span>
      </div>
    </div>
  );
}

export default function LandingPage() {
  return (
    <div className="relative min-h-screen overflow-x-clip bg-background text-foreground">
      <a
        href="#landing-main"
        className="sr-only focus:not-sr-only focus:fixed focus:left-4 focus:top-4 focus:z-[120] focus:rounded-md focus:bg-surface-strong focus:px-space-8 focus:py-space-6 focus:text-sm focus:font-semibold focus:text-primary-foreground"
      >
        Skip to main content
      </a>

      <div aria-hidden="true" className="pointer-events-none absolute inset-0 app-atmosphere" />
      <div aria-hidden="true" className="pointer-events-none absolute inset-0 surface-grid opacity-60" />

      <header className="sticky top-0 z-40 border-b border-border bg-background/85 backdrop-blur">
        <div className="relative z-10 mx-auto flex w-full max-w-6xl items-center justify-between gap-space-6 px-4 py-space-6 sm:px-6 lg:px-8">
          <Brand to="/" />

          <nav
            aria-label="Landing sections"
            className="hidden items-center gap-space-8 md:flex"
          >
            <a
              href="#products"
              className="rounded-sm text-sm font-medium text-ink-tertiary transition-colors duration-fast hover:text-ink-secondary focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
            >
              Products
            </a>
            <a
              href="#security"
              className="rounded-sm text-sm font-medium text-ink-tertiary transition-colors duration-fast hover:text-ink-secondary focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
            >
              Security
            </a>
            <a
              href="#how-it-works"
              className="rounded-sm text-sm font-medium text-ink-tertiary transition-colors duration-fast hover:text-ink-secondary focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
            >
              How it works
            </a>
          </nav>

          <Button asChild size="sm">
            <Link to="/login">
              Sign in
              <ArrowRight aria-hidden="true" className="size-4" />
            </Link>
          </Button>
        </div>
      </header>

      <main id="landing-main" className="relative z-10">
        <section className="mx-auto grid w-full max-w-6xl grid-cols-1 items-center gap-8 px-4 py-12 sm:px-6 sm:py-16 lg:grid-cols-[1.1fr_1fr] lg:gap-16 lg:px-8 lg:py-24">
          <div className="flex flex-col items-start gap-space-8">
            <span className="inline-flex w-fit items-center gap-space-3 rounded-sm border border-brand-accent/30 bg-brand-accent/10 px-space-6 py-space-3 text-xs font-semibold uppercase tracking-[0.14em] text-brand-accent">
              <ShieldCheck aria-hidden="true" className="size-3.5" />
              Accountable banking operations
            </span>

            <h1 className="max-w-2xl text-balance text-5xl font-semibold leading-tight tracking-tight text-ink-secondary lg:text-6xl">
              Banking that keeps every decision{" "}
              <span className="text-brand-accent">accountable.</span>
            </h1>

            <p className="max-w-xl text-base leading-relaxed text-ink-tertiary">
              Avarice 2.O brings balances, approvals, and the audit trail into one
              role-aware console. Accounts are opened at a branch and access is issued
              by your administrator.
            </p>

            <div className="flex w-full flex-col gap-space-6 sm:w-auto sm:flex-row sm:flex-wrap sm:items-center">
              <Button asChild size="lg" className="w-full sm:w-auto">
                <Link to="/login">
                  Sign in to your console
                  <ArrowRight aria-hidden="true" className="size-4" />
                </Link>
              </Button>
              <Button asChild variant="outline" size="lg" className="w-full sm:w-auto">
                <a href="#how-it-works">How access works</a>
              </Button>
            </div>

            <dl className="grid w-full gap-space-6 border-t border-border pt-space-8 sm:grid-cols-3">
              <div className="flex flex-col gap-space-2">
                <dt className="text-2xl font-semibold text-ink-secondary">4 roles</dt>
                <dd className="text-xs text-ink-tertiary">
                  Consumer, staff, manager, admin
                </dd>
              </div>
              <div className="flex flex-col gap-space-2">
                <dt className="text-2xl font-semibold text-ink-secondary">100%</dt>
                <dd className="text-xs text-ink-tertiary">
                  Actions captured in the audit log
                </dd>
              </div>
              <div className="flex flex-col gap-space-2">
                <dt className="text-2xl font-semibold text-ink-secondary">15 min</dt>
                <dd className="text-xs text-ink-tertiary">
                  Short-lived access tokens
                </dd>
              </div>
            </dl>
          </div>

          <div className="flex justify-center lg:justify-end">
            <MockConsole />
          </div>
        </section>

        <section
          id="products"
          aria-labelledby="products-heading"
          className="border-y border-border bg-surface-raised/60"
        >
          <div className="mx-auto w-full max-w-6xl px-4 py-16 sm:px-6 lg:px-8">
            <div className="flex max-w-2xl flex-col gap-space-6">
              <p className="text-xs font-semibold uppercase tracking-[0.18em] text-brand-accent">
                Products
              </p>
              <h2
                id="products-heading"
                className="text-4xl font-semibold tracking-tight text-ink-secondary sm:text-5xl"
              >
                One console for the whole relationship.
              </h2>
              <p className="text-sm leading-relaxed text-ink-tertiary sm:text-base">
                Designed for customers and the branch teams who support them, with
                permissions that follow strict seniority.
              </p>
            </div>

            <div className="mt-8 grid gap-space-6 sm:grid-cols-2">
              {FEATURES.map(({ icon: Icon, title, body }) => (
                <article
                  key={title}
                  className="flex flex-col gap-space-6 rounded-lg border border-border bg-surface-muted p-space-8"
                >
                  <span className="inline-flex size-10 items-center justify-center rounded-sm bg-brand-accent/10 text-brand-accent">
                    <Icon aria-hidden="true" className="size-5" />
                  </span>
                  <div className="flex flex-col gap-space-3">
                    <h3 className="text-xl font-semibold text-ink-secondary">
                      {title}
                    </h3>
                    <p className="text-sm leading-relaxed text-ink-tertiary">
                      {body}
                    </p>
                  </div>
                </article>
              ))}
            </div>
          </div>
        </section>

        <section
          id="security"
          aria-labelledby="security-heading"
          className="mx-auto w-full max-w-6xl px-4 py-16 sm:px-6 lg:px-8"
        >
          <div className="grid gap-8 lg:grid-cols-[0.9fr_1.1fr] lg:items-start">
            <div className="flex flex-col gap-space-6">
              <p className="text-xs font-semibold uppercase tracking-[0.18em] text-brand-accent">
                Security
              </p>
              <h2
                id="security-heading"
                className="text-4xl font-semibold tracking-tight text-ink-secondary sm:text-5xl"
              >
                Access is earned, then verified at every step.
              </h2>
              <p className="text-sm leading-relaxed text-ink-tertiary sm:text-base">
                Branches provision accounts after identity checks. Sessions, approvals,
                and ledger entries are enforced by the backend — not by hiding a button.
              </p>
              <div className="flex items-start gap-space-6 rounded-lg border border-border bg-card p-space-8">
                <span className="inline-flex size-10 shrink-0 items-center justify-center rounded-sm bg-brand-accent/10 text-brand-accent">
                  <LockKeyhole aria-hidden="true" className="size-5" />
                </span>
                <div>
                  <p className="text-sm font-semibold text-ink-secondary">
                    No public registration
                  </p>
                  <p className="mt-space-2 text-xs leading-relaxed text-ink-tertiary">
                    There is no anonymous signup. A branch administrator creates your
                    account, and you rotate the temporary password on first sign in.
                  </p>
                </div>
              </div>
            </div>

            <div className="grid gap-space-6 sm:grid-cols-2">
              {SECURITY.map(({ icon: Icon, title, body }) => (
                <article
                  key={title}
                  className="flex flex-col gap-space-6 rounded-lg border border-border bg-surface-muted p-space-8"
                >
                  <span className="inline-flex size-10 items-center justify-center rounded-sm bg-surface-raised text-brand-accent">
                    <Icon aria-hidden="true" className="size-5" />
                  </span>
                  <div className="flex flex-col gap-space-3">
                    <h3 className="text-lg font-semibold text-ink-secondary">{title}</h3>
                    <p className="text-sm leading-relaxed text-ink-tertiary">{body}</p>
                  </div>
                </article>
              ))}
            </div>
          </div>
        </section>

        <section
          id="how-it-works"
          aria-labelledby="how-heading"
          className="border-y border-border bg-surface-raised/60"
        >
          <div className="mx-auto w-full max-w-6xl px-4 py-16 sm:px-6 lg:px-8">
            <div className="flex max-w-2xl flex-col gap-space-6">
              <p className="text-xs font-semibold uppercase tracking-[0.18em] text-brand-accent">
                How it works
              </p>
              <h2
                id="how-heading"
                className="text-4xl font-semibold tracking-tight text-ink-secondary sm:text-5xl"
              >
                From branch visit to first sign in.
              </h2>
            </div>

            <ol className="mt-8 grid gap-space-6 md:grid-cols-3">
              {STEPS.map(({ title, body, icon: Icon }, index) => (
                <li
                  key={title}
                  className="flex flex-col gap-space-6 rounded-lg border border-border bg-surface-muted p-space-8"
                >
                  <div className="flex items-center justify-between gap-space-6">
                    <span className="inline-flex size-10 items-center justify-center rounded-sm bg-brand-accent/10 text-brand-accent">
                      <Icon aria-hidden="true" className="size-5" />
                    </span>
                    <span className="text-xs font-semibold uppercase tracking-[0.14em] text-ink-tertiary">
                      Step {index + 1}
                    </span>
                  </div>
                  <div className="flex flex-col gap-space-3">
                    <h3 className="text-lg font-semibold text-ink-secondary">{title}</h3>
                    <p className="text-sm leading-relaxed text-ink-tertiary">{body}</p>
                  </div>
                </li>
              ))}
            </ol>

            <div className="mt-8 flex w-full flex-col gap-space-6 sm:w-auto sm:flex-row sm:flex-wrap sm:items-center">
              <Button asChild className="w-full sm:w-auto">
                <Link to="/login">
                  Sign in to your console
                  <ArrowRight aria-hidden="true" className="size-4" />
                </Link>
              </Button>
              <Button asChild variant="outline" className="w-full sm:w-auto">
                <a href="#security">Read about security</a>
              </Button>
            </div>
          </div>
        </section>

        <section className="mx-auto w-full max-w-6xl px-4 py-16 sm:px-6 lg:px-8">
          <div className="flex flex-col items-start justify-between gap-space-8 rounded-lg bg-surface-strong p-space-8 text-primary-foreground sm:flex-row sm:items-center lg:p-12">
            <div className="flex flex-col gap-space-3">
              <h2 className="text-4xl font-semibold tracking-tight sm:text-5xl">
                Ready to bank with clarity?
              </h2>
              <p className="max-w-xl text-sm leading-relaxed">
                Sign in with the credentials issued by your branch administrator.
              </p>
            </div>
            <Button
              asChild
              size="lg"
              className="w-full bg-surface-base text-surface-muted hover:bg-surface-base/90 active:bg-surface-base/80 sm:w-auto"
            >
              <Link to="/login">Sign in</Link>
            </Button>
          </div>
        </section>
      </main>

      <footer className="relative z-10 border-t border-border">
        <div className="mx-auto flex w-full max-w-6xl flex-col gap-space-8 px-4 py-10 sm:px-6 lg:flex-row lg:items-center lg:justify-between lg:px-8">
          <div className="flex flex-col gap-space-4">
            <Brand to="/" />
            <BrandFooter />
          </div>
          <nav aria-label="Footer" className="flex flex-wrap items-center gap-space-6">
            <Link
              to="/login"
              className="rounded-sm text-xs font-medium text-ink-tertiary transition-colors duration-fast hover:text-ink-secondary focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
            >
              Sign in
            </Link>
            <a
              href="#landing-main"
              className="rounded-sm text-xs font-medium text-ink-tertiary transition-colors duration-fast hover:text-ink-secondary focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
            >
              Back to top
            </a>
          </nav>
        </div>
      </footer>
    </div>
  );
}
