"use client";

import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useState,
  type ReactNode,
} from "react";
import type { MatchboxUser, PublicAuthSession } from "./types";

type AuthContextValue = {
  user: MatchboxUser | null;
  authenticated: boolean;
  configured: boolean;
  matchboxProofGate: boolean;
  loading: boolean;
  refresh: () => Promise<PublicAuthSession | null>;
  loginHref: (returnTo?: string) => string;
  logoutHref: (returnTo?: string) => string;
};

const AuthContext = createContext<AuthContextValue | null>(null);

function loginHref(returnTo = "/") {
  const params = new URLSearchParams();
  if (returnTo && returnTo !== "/") params.set("returnTo", returnTo);
  const q = params.toString();
  return q ? `/api/auth/login?${q}` : "/api/auth/login";
}

function logoutHref(returnTo = "/") {
  const params = new URLSearchParams();
  if (returnTo && returnTo !== "/") params.set("returnTo", returnTo);
  const q = params.toString();
  return q ? `/api/auth/logout?${q}` : "/api/auth/logout";
}

export function AuthProvider({ children }: { children: ReactNode }) {
  const [user, setUser] = useState<MatchboxUser | null>(null);
  const [authenticated, setAuthenticated] = useState(false);
  const [configured, setConfigured] = useState(false);
  const [matchboxProofGate, setMatchboxProofGate] = useState(false);
  const [loading, setLoading] = useState(true);

  const refresh = useCallback(async () => {
    try {
      const res = await fetch("/api/auth/session", {
        method: "GET",
        credentials: "same-origin",
        cache: "no-store",
      });
      if (!res.ok) {
        setUser(null);
        setAuthenticated(false);
        setConfigured(false);
        setMatchboxProofGate(false);
        return null;
      }
      const data = (await res.json()) as PublicAuthSession;
      setUser(data.user);
      setAuthenticated(data.authenticated);
      setConfigured(data.configured);
      setMatchboxProofGate(Boolean(data.matchboxProofGate));
      return data;
    } catch {
      setUser(null);
      setAuthenticated(false);
      setMatchboxProofGate(false);
      return null;
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    void refresh();
  }, [refresh]);

  // Query clearing for ?auth= is handled by AuthStatusBanner (keeps the message visible).

  const value = useMemo<AuthContextValue>(
    () => ({
      user,
      authenticated,
      configured,
      matchboxProofGate,
      loading,
      refresh,
      loginHref,
      logoutHref,
    }),
    [user, authenticated, configured, matchboxProofGate, loading, refresh],
  );

  return <AuthContext.Provider value={value}>{children}</AuthContext.Provider>;
}

export function useAuth() {
  const ctx = useContext(AuthContext);
  if (!ctx) {
    throw new Error("useAuth must be used within AuthProvider");
  }
  return ctx;
}
