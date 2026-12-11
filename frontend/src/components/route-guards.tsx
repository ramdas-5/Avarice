import { Navigate, Outlet, useLocation } from "react-router-dom";

import { BrandMark } from "@/components/brand";
import { useAuth } from "@/contexts/AuthContext";
import type { Role } from "@/lib/types";

function LoadingScreen() {
  return (
    <div className="flex min-h-screen items-center justify-center bg-background" role="status">
      <div className="flex flex-col items-center gap-space-6">
        <BrandMark className="size-11 animate-pulse" />
        <p className="text-sm text-ink-tertiary">Restoring your secure session…</p>
      </div>
    </div>
  );
}

export function RequireAuth({ allowPasswordChange = false }: { allowPasswordChange?: boolean }) {
  const { user, status } = useAuth();
  const location = useLocation();

  if (status === "loading") return <LoadingScreen />;
  if (!user) {
    return <Navigate to="/login" replace state={{ from: location.pathname }} />;
  }
  if (user.must_change_password && !allowPasswordChange) {
    return <Navigate to="/change-password" replace />;
  }
  return <Outlet />;
}

export function PublicOnly() {
  const { user, status } = useAuth();
  if (status === "loading") return <LoadingScreen />;
  if (user) {
    return <Navigate to={user.must_change_password ? "/change-password" : "/dashboard"} replace />;
  }
  return <Outlet />;
}

export function RequireRole({ roles }: { roles: Role[] }) {
  const { user } = useAuth();
  if (!user || !roles.includes(user.role)) {
    return <Navigate to="/dashboard" replace />;
  }
  return <Outlet />;
}
