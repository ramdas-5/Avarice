import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useState,
  type ReactNode,
} from "react";

import {
  authApi,
  refreshSession,
  setAccessToken,
  setUnauthorizedHandler,
} from "@/lib/api";
import type { TokenResponse, UserPublic } from "@/lib/types";
import { useToast } from "@/contexts/ToastContext";

type AuthStatus = "loading" | "authenticated" | "unauthenticated";

interface AuthContextValue {
  user: UserPublic | null;
  status: AuthStatus;
  login: (email: string, password: string) => Promise<TokenResponse>;
  logout: (allSessions?: boolean) => Promise<void>;
  changePassword: (
    currentPassword: string,
    newPassword: string,
  ) => Promise<TokenResponse>;
  refreshUser: () => Promise<void>;
  setUser: (user: UserPublic) => void;
}

const AuthContext = createContext<AuthContextValue | null>(null);

export function AuthProvider({ children }: { children: ReactNode }) {
  const [user, setUserState] = useState<UserPublic | null>(null);
  const [status, setStatus] = useState<AuthStatus>("loading");
  const { toast } = useToast();

  const clear = useCallback(() => {
    setAccessToken(null);
    setUserState(null);
    setStatus("unauthenticated");
  }, []);

  useEffect(() => {
    let cancelled = false;

    setUnauthorizedHandler(() => {
      clear();
      toast({
        title: "Session ended",
        description: "Please sign in again to continue.",
        variant: "warning",
      });
    });

    refreshSession()
      .then((data) => {
        if (cancelled) return;
        if (data) {
          setUserState(data.user);
          setStatus("authenticated");
        } else {
          setStatus("unauthenticated");
        }
      })
      .catch(() => {
        if (!cancelled) setStatus("unauthenticated");
      });

    return () => {
      cancelled = true;
      setUnauthorizedHandler(null);
    };
  }, [clear, toast]);

  const login = useCallback(async (email: string, password: string) => {
    const data = await authApi.login(email, password);
    setUserState(data.user);
    setStatus("authenticated");
    return data;
  }, []);

  const logout = useCallback(
    async (allSessions = false) => {
      try {
        await authApi.logout(allSessions);
      } finally {
        clear();
      }
    },
    [clear],
  );

  const changePassword = useCallback(
    async (currentPassword: string, newPassword: string) => {
      const data = await authApi.changePassword(currentPassword, newPassword);
      setUserState(data.user);
      setStatus("authenticated");
      return data;
    },
    [],
  );

  const refreshUser = useCallback(async () => {
    const fresh = await authApi.me();
    setUserState(fresh);
  }, []);

  const setUser = useCallback((nextUser: UserPublic) => {
    setUserState(nextUser);
  }, []);

  const value = useMemo<AuthContextValue>(
    () => ({
      user,
      status,
      login,
      logout,
      changePassword,
      refreshUser,
      setUser,
    }),
    [user, status, login, logout, changePassword, refreshUser, setUser],
  );

  return <AuthContext.Provider value={value}>{children}</AuthContext.Provider>;
}

export function useAuth(): AuthContextValue {
  const context = useContext(AuthContext);
  if (!context) {
    throw new Error("useAuth must be used inside AuthProvider.");
  }
  return context;
}
