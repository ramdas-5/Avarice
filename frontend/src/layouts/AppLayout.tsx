import { useEffect, useState } from "react";
import { useQuery } from "@tanstack/react-query";
import {
  ArrowLeftRight,
  Banknote,
  BarChart3,
  Bell,
  Building2,
  CalendarClock,
  ChevronDown,
  ClipboardCheck,
  ClipboardList,
  CreditCard,
  Gauge,
  LayoutDashboard,
  LogOut,
  Menu,
  PiggyBank,
  ScrollText,
  Settings,
  ShieldCheck,
  UserRound,
  UserRoundPlus,
  Users,
  Wallet,
  X,
  type LucideIcon,
} from "lucide-react";
import { NavLink, Outlet, useLocation, useNavigate } from "react-router-dom";

import { Brand, BrandFooter } from "@/components/brand";
import { Button } from "@/components/ui/button";
import { useAuth } from "@/contexts/AuthContext";
import { useToast } from "@/contexts/ToastContext";
import { notificationsApi } from "@/lib/api";
import type { Role } from "@/lib/types";
import { cn, humanize, initials } from "@/lib/utils";

interface NavItem {
  to: string;
  label: string;
  icon: LucideIcon;
  roles: Role[];
}

const NAV_SECTIONS: Array<{ label: string; items: NavItem[] }> = [
  {
    label: "Overview",
    items: [
      {
        to: "/dashboard",
        label: "Dashboard",
        icon: LayoutDashboard,
        roles: ["ADMIN", "MANAGER", "STAFF", "CONSUMER"],
      },
    ],
  },
  {
    label: "Banking",
    items: [
      {
        to: "/accounts",
        label: "Accounts",
        icon: Wallet,
        roles: ["ADMIN", "MANAGER", "STAFF", "CONSUMER"],
      },
      {
        to: "/transactions",
        label: "Transactions",
        icon: ArrowLeftRight,
        roles: ["ADMIN", "MANAGER", "STAFF", "CONSUMER"],
      },
      {
        to: "/loans",
        label: "Loans",
        icon: Banknote,
        roles: ["ADMIN", "MANAGER", "STAFF", "CONSUMER"],
      },
      {
        to: "/deposits",
        label: "Term deposits",
        icon: PiggyBank,
        roles: ["ADMIN", "MANAGER", "STAFF", "CONSUMER"],
      },
      {
        to: "/cards",
        label: "Cards",
        icon: CreditCard,
        roles: ["ADMIN", "MANAGER", "STAFF", "CONSUMER"],
      },
      {
        to: "/scheduled-transfers",
        label: "Scheduled transfers",
        icon: CalendarClock,
        roles: ["ADMIN", "MANAGER", "STAFF", "CONSUMER"],
      },
    ],
  },
  {
    label: "Service desk",
    items: [
      {
        to: "/requests",
        label: "Requests",
        icon: ClipboardList,
        roles: ["ADMIN", "MANAGER", "STAFF", "CONSUMER"],
      },
      {
        to: "/notifications",
        label: "Notifications",
        icon: Bell,
        roles: ["ADMIN", "MANAGER", "STAFF", "CONSUMER"],
      },
      {
        to: "/beneficiaries",
        label: "Payees",
        icon: UserRoundPlus,
        roles: ["ADMIN", "MANAGER", "STAFF", "CONSUMER"],
      },
      {
        to: "/kyc",
        label: "KYC",
        icon: ShieldCheck,
        roles: ["ADMIN", "MANAGER", "STAFF", "CONSUMER"],
      },
    ],
  },
  {
    label: "Operations",
    items: [
      {
        to: "/approvals",
        label: "Approvals",
        icon: ClipboardCheck,
        roles: ["ADMIN", "MANAGER", "STAFF"],
      },
      {
        to: "/users",
        label: "People",
        icon: Users,
        roles: ["ADMIN", "MANAGER", "STAFF"],
      },
    ],
  },
  {
    label: "Administration",
    items: [
      {
        to: "/reports",
        label: "Reports",
        icon: BarChart3,
        roles: ["ADMIN", "MANAGER"],
      },
      {
        to: "/branches",
        label: "Branches",
        icon: Building2,
        roles: ["ADMIN"],
      },
      {
        to: "/approval-limits",
        label: "Approval limits",
        icon: Gauge,
        roles: ["ADMIN"],
      },
      {
        to: "/audit",
        label: "Audit log",
        icon: ScrollText,
        roles: ["ADMIN"],
      },
      {
        to: "/settings",
        label: "Bank settings",
        icon: Settings,
        roles: ["ADMIN"],
      },
    ],
  },
  {
    label: "Account",
    items: [
      {
        to: "/profile",
        label: "My profile",
        icon: UserRound,
        roles: ["ADMIN", "MANAGER", "STAFF", "CONSUMER"],
      },
    ],
  },
];

export default function AppLayout() {
  const { user, logout } = useAuth();
  const { toast } = useToast();
  const navigate = useNavigate();
  const location = useLocation();
  const [mobileOpen, setMobileOpen] = useState(false);
  const [loggingOut, setLoggingOut] = useState(false);

  const unreadQuery = useQuery({
    queryKey: ["notifications", "unread"],
    queryFn: () => notificationsApi.unreadCount(),
    refetchInterval: 60_000,
    enabled: Boolean(user),
  });
  const unread = unreadQuery.data?.unread ?? 0;

  // Close the mobile drawer after every route change.
  useEffect(() => {
    setMobileOpen(false);
  }, [location.pathname]);

  useEffect(() => {
    function handleResize() {
      if (window.innerWidth >= 1024) setMobileOpen(false);
    }
    window.addEventListener("resize", handleResize);
    return () => window.removeEventListener("resize", handleResize);
  }, []);

  // While the drawer is open: lock page scroll and let Escape close it.
  useEffect(() => {
    if (!mobileOpen) return;
    const previousOverflow = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    function handleKeyDown(event: KeyboardEvent) {
      if (event.key === "Escape") setMobileOpen(false);
    }
    document.addEventListener("keydown", handleKeyDown);
    return () => {
      document.body.style.overflow = previousOverflow;
      document.removeEventListener("keydown", handleKeyDown);
    };
  }, [mobileOpen]);

  if (!user) return null;

  async function handleLogout() {
    setLoggingOut(true);
    try {
      await logout();
      navigate("/login", { replace: true });
    } catch {
      toast({ title: "Signed out locally", description: "The server could not be reached.", variant: "warning" });
      navigate("/login", { replace: true });
    } finally {
      setLoggingOut(false);
    }
  }

  const sections = NAV_SECTIONS.map((section) => ({
    ...section,
    items: section.items.filter((item) => item.roles.includes(user.role)),
  })).filter((section) => section.items.length > 0);

  return (
    <div className="min-h-screen bg-background text-foreground">
      <a
        href="#main-content"
        className="sr-only focus:not-sr-only focus:fixed focus:left-4 focus:top-4 focus:z-[120] focus:rounded-md focus:bg-surface-strong focus:px-space-8 focus:py-space-6 focus:text-sm focus:font-semibold focus:text-primary-foreground"
      >
        Skip to main content
      </a>

      <div
        aria-hidden="true"
        className="pointer-events-none fixed inset-0 app-atmosphere"
      />
      <div
        aria-hidden="true"
        className="pointer-events-none fixed inset-0 surface-grid opacity-60"
      />

      {/* Mobile top bar */}
      <div className="sticky top-0 z-40 flex items-center justify-between gap-space-4 border-b border-border bg-background/85 px-4 py-space-5 backdrop-blur lg:hidden">
        <Brand />
        <Button
          variant="outline"
          size="icon"
          aria-label={mobileOpen ? "Close navigation" : "Open navigation"}
          aria-expanded={mobileOpen}
          aria-controls="app-sidebar"
          onClick={() => setMobileOpen((open) => !open)}
        >
          {mobileOpen ? <X aria-hidden="true" className="size-4" /> : <Menu aria-hidden="true" className="size-4" />}
        </Button>
      </div>

      <div className="relative z-10 mx-auto flex w-full max-w-[1600px]">
        {/* The overlay sits inside this stacking context so the drawer (z-50)
            stays above it and its links stay tappable on small screens. */}
        {mobileOpen ? (
          <button
            type="button"
            aria-label="Close navigation overlay"
            onClick={() => setMobileOpen(false)}
            className="fixed inset-0 z-40 bg-black/60 backdrop-blur-sm lg:hidden"
          />
        ) : null}

        <aside
          id="app-sidebar"
          className={cn(
            "fixed inset-y-0 left-0 z-50 flex w-[min(18rem,85vw)] max-w-full flex-col border-r border-border bg-surface-raised/95 backdrop-blur transition-transform duration-normal lg:sticky lg:top-0 lg:h-screen lg:w-64 lg:translate-x-0",
            mobileOpen ? "translate-x-0" : "-translate-x-full",
          )}
        >
          <div className="flex items-center justify-between border-b border-border px-4 py-space-6">
            <Brand />
            <Button
              variant="ghost"
              size="icon-sm"
              className="lg:hidden"
              aria-label="Close navigation"
              onClick={() => setMobileOpen(false)}
            >
              <X aria-hidden="true" className="size-4" />
            </Button>
          </div>

          <nav aria-label="Primary" className="scrollbar-thin flex-1 overflow-y-auto px-3 py-space-8">
            <div className="flex flex-col gap-space-8">
              {sections.map((section) => (
                <div key={section.label} className="flex flex-col gap-space-3">
                  <p className="px-space-6 text-xs font-semibold uppercase tracking-[0.18em] text-ink-tertiary">
                    {section.label}
                  </p>
                  {section.items.map((item) => {
                    const Icon = item.icon;
                    return (
                      <NavLink
                        key={item.to}
                        to={item.to}
                        className={({ isActive }) =>
                          cn(
                            "group flex items-center gap-space-6 rounded-sm border border-transparent px-space-6 py-space-6 text-sm font-medium text-ink-tertiary transition-colors duration-fast",
                            "hover:bg-foreground/[0.04] hover:text-ink-secondary",
                            "focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring",
                            isActive &&
                              "border-brand-accent/25 bg-brand-accent/[0.08] text-ink-secondary",
                          )
                        }
                      >
                        {({ isActive }) => (
                          <>
                            <Icon
                              aria-hidden="true"
                              className={cn("size-4", isActive ? "text-brand-accent" : "text-ink-tertiary")}
                            />
                            <span className="flex-1">{item.label}</span>
                            {item.to === "/notifications" && unread > 0 ? (
                              <span className="rounded-sm bg-brand-accent/20 px-space-3 py-0.5 text-[10px] font-semibold text-brand-accent">
                                {unread > 99 ? "99+" : unread}
                              </span>
                            ) : null}
                            {isActive ? (
                              <span aria-hidden="true" className="size-1.5 rounded-full bg-brand-accent" />
                            ) : null}
                          </>
                        )}
                      </NavLink>
                    );
                  })}
                </div>
              ))}
            </div>
          </nav>

          <div className="border-t border-border p-3 pb-[max(0.75rem,env(safe-area-inset-bottom))]">
            <div className="flex items-center gap-space-6 rounded-md border border-border bg-surface-muted p-space-6">
              <span
                aria-hidden="true"
                className="inline-flex size-9 shrink-0 items-center justify-center rounded-md bg-brand-accent/15 text-xs font-bold text-brand-accent"
              >
                {initials(user.full_name)}
              </span>
              <div className="min-w-0 flex-1">
                <p className="truncate text-sm font-semibold text-ink-secondary">{user.full_name}</p>
                <p className="flex items-center gap-space-3 truncate text-xs uppercase tracking-[0.12em] text-ink-tertiary">
                  <ShieldCheck aria-hidden="true" className="size-3 text-brand-accent" />
                  {humanize(user.role)}
                </p>
              </div>
              <div className="relative">
                <details className="group">
                  <summary
                    className="flex cursor-pointer list-none items-center rounded-sm p-space-3 text-ink-tertiary transition-colors duration-fast hover:bg-foreground/10 hover:text-ink-secondary focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring [&::-webkit-details-marker]:hidden"
                    aria-label="Account menu"
                  >
                    <ChevronDown aria-hidden="true" className="size-4" />
                  </summary>
                  <div className="absolute bottom-full right-0 mb-space-3 w-48 rounded-md border border-border bg-surface-muted p-space-3 shadow-1">
                    <NavLink
                      to="/profile"
                      className="flex items-center gap-space-6 rounded-sm px-space-6 py-space-5 text-sm text-ink-secondary transition-colors duration-fast hover:bg-foreground/5"
                    >
                      <UserRound aria-hidden="true" className="size-4" />
                      My profile
                    </NavLink>
                    <button
                      type="button"
                      onClick={handleLogout}
                      disabled={loggingOut}
                      className="flex w-full items-center gap-space-6 rounded-sm px-space-6 py-space-5 text-left text-sm text-destructive transition-colors duration-fast hover:bg-destructive/10 disabled:opacity-50"
                    >
                      <LogOut aria-hidden="true" className="size-4" />
                      {loggingOut ? "Signing out…" : "Sign out"}
                    </button>
                  </div>
                </details>
              </div>
            </div>
            <div className="mt-space-6 px-space-3">
              <BrandFooter />
            </div>
          </div>
        </aside>

        <main id="main-content" className="min-w-0 flex-1">
          <div className="mx-auto w-full max-w-7xl px-4 py-6 sm:px-6 lg:px-8 lg:py-8">
            <Outlet />
          </div>
        </main>
      </div>
    </div>
  );
}
