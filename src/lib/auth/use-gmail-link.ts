"use client";

import { useCallback, useEffect, useState } from "react";
import { useAccount } from "wagmi";
import {
  fetchGoogleSession,
  type GoogleSessionDto,
} from "@/lib/auth/google-client";

const EMPTY_SESSION: GoogleSessionDto = {
  configured: false,
  signedIn: false,
  gmail: false,
  email: null,
  userId: null,
  linkedWallet: null,
  walletLinked: false,
};

export function gmailLinkMessage(session: GoogleSessionDto | null): string {
  if (!session) return "Checking Gmail link…";
  if (!session.configured) {
    return "Google sign-in is not configured on this deployment.";
  }
  if (!session.signedIn) {
    return "Sign in with Gmail and link this wallet in Settings.";
  }
  if (!session.gmail) {
    return "Use a @gmail.com Google account, then link this wallet in Settings.";
  }
  if (!session.walletLinked) {
    return "Link this wallet to your Gmail account in Settings.";
  }
  return "";
}

export function useGmailWalletLink() {
  const { address } = useAccount();
  const [session, setSession] = useState<GoogleSessionDto | null>(null);

  const refresh = useCallback(async () => {
    const next = await fetchGoogleSession(address);
    setSession(next);
    return next;
  }, [address]);

  useEffect(() => {
    void refresh().catch(() => setSession(EMPTY_SESSION));
  }, [refresh]);

  return {
    session,
    loading: session == null,
    linked: Boolean(session?.walletLinked),
    message: gmailLinkMessage(session),
    refresh,
  };
}
