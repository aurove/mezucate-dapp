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
        return null;
      }
      const data = (await res.json()) as PublicAuthSession;
      setUser(data.user);
      setAuthenticated(data.authenticated);
      setConfigured(data.configured);
      return data;
    } catch {
      setUser(null);
      setAuthenticated(false);
      return null;
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    void refresh();
  }, [refresh]);

  // Clear ?auth= query noise after a successful/failed callback without a full remount.
  useEffect(() => {
    if (typeof window === "undefined") return;
    const url = new URL(window.location.href);
    if (!url.searchParams.has("auth")) return;
    url.searchParams.delete("auth");
    window.history.replaceState({}, "", url.pathname + url.search + url.hash);
  }, []);

  const value = useMemo<AuthContextValue>(
    () => ({
      user,
      authenticated,
      configured,
      loading,
      refresh,
      loginHref,
      logoutHref,
    }),
    [user, authenticated, configured, loading, refresh],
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
