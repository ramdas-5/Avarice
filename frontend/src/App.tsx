import { lazy, Suspense } from "react";
import { Route, Routes } from "react-router-dom";

import { BrandMark } from "@/components/brand";
import { PublicOnly, RequireAuth, RequireRole } from "@/components/route-guards";
import AppLayout from "@/layouts/AppLayout";

const LoginPage = lazy(() => import("@/pages/LoginPage"));
const LandingPage = lazy(() => import("@/pages/LandingPage"));
const ChangePasswordPage = lazy(() => import("@/pages/ChangePasswordPage"));
const DashboardPage = lazy(() => import("@/pages/DashboardPage"));
const AccountsPage = lazy(() => import("@/pages/AccountsPage"));
const AccountDetailPage = lazy(() => import("@/pages/AccountDetailPage"));
const TransactionsPage = lazy(() => import("@/pages/TransactionsPage"));
const LoansPage = lazy(() => import("@/pages/LoansPage"));
const ApprovalsPage = lazy(() => import("@/pages/ApprovalsPage"));
const UsersPage = lazy(() => import("@/pages/UsersPage"));
const AuditPage = lazy(() => import("@/pages/AuditPage"));
const SettingsPage = lazy(() => import("@/pages/SettingsPage"));
const ProfilePage = lazy(() => import("@/pages/ProfilePage"));
const NotFoundPage = lazy(() => import("@/pages/NotFoundPage"));

function RouteFallback() {
  return (
    <div className="flex min-h-[60vh] w-full items-center justify-center" role="status">
      <div className="flex flex-col items-center gap-space-6">
        <BrandMark className="animate-pulse" />
        <p className="text-xs text-ink-tertiary">Loading workspace…</p>
      </div>
    </div>
  );
}

export default function App() {
  return (
    <Suspense fallback={<RouteFallback />}>
      <Routes>
        <Route element={<PublicOnly />}>
          <Route path="/" element={<LandingPage />} />
          <Route path="/login" element={<LoginPage />} />
        </Route>

        <Route element={<RequireAuth allowPasswordChange />}>
          <Route path="/change-password" element={<ChangePasswordPage />} />
        </Route>

        <Route element={<RequireAuth />}>
          <Route element={<AppLayout />}>
            <Route path="/dashboard" element={<DashboardPage />} />
            <Route path="/accounts" element={<AccountsPage />} />
            <Route path="/accounts/:id" element={<AccountDetailPage />} />
            <Route path="/transactions" element={<TransactionsPage />} />
            <Route path="/loans" element={<LoansPage />} />
            <Route path="/profile" element={<ProfilePage />} />

            <Route element={<RequireRole roles={["ADMIN", "MANAGER", "STAFF"]} />}>
              <Route path="/approvals" element={<ApprovalsPage />} />
            </Route>

            <Route element={<RequireRole roles={["ADMIN", "MANAGER", "STAFF"]} />}>
              <Route path="/users" element={<UsersPage />} />
            </Route>

            <Route element={<RequireRole roles={["ADMIN"]} />}>
              <Route path="/audit" element={<AuditPage />} />
              <Route path="/settings" element={<SettingsPage />} />
            </Route>
          </Route>
        </Route>

        <Route path="*" element={<NotFoundPage />} />
      </Routes>
    </Suspense>
  );
}
