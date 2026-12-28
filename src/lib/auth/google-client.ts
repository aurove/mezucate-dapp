"use client";

import { getBlockchainISOString } from "@/lib/web3/blockchain-time";
import { getAddress, type Address, type WalletClient } from "viem";
import { createClient } from "@/lib/supabase/client";
import { isSupabaseAuthConfigured } from "@/lib/supabase/env";

export type GoogleSessionDto = {
  configured: boolean;
  signedIn: boolean;
  gmail: boolean;
  email: string | null;
  userId: string | null;
  linkedWallet: string | null;
  walletLinked: boolean;
};

export async function fetchGoogleSession(
  wallet?: string | null,
): Promise<GoogleSessionDto> {
  const qs = wallet ? `?wallet=${encodeURIComponent(wallet)}` : "";
  const res = await fetch(`/api/auth/google/session${qs}`, {
    cache: "no-store",
  });
  if (!res.ok) {
    throw new Error("Failed to load Google session");
  }
  return res.json();
}

export async function signInWithGoogle(next = "/app/settings") {
  if (!isSupabaseAuthConfigured()) {
    throw new Error("Google sign-in is not configured");
  }
  const supabase = createClient();
  const redirectTo = `${window.location.origin}/auth/callback?next=${encodeURIComponent(next)}`;
  const { error } = await supabase.auth.signInWithOAuth({
    provider: "google",
    options: { redirectTo },
  });
  if (error) throw error;
}

export async function signOutGoogle() {
  if (!isSupabaseAuthConfigured()) return;
  const supabase = createClient();
  await supabase.auth.signOut();
}

export async function linkGoogleWallet(input: {
  walletClient: WalletClient;
  account: Address;
  chainId: number;
  email: string;
}) {
  const at = await getBlockchainISOString();
  const wallet = getAddress(input.account);
  const message = [
    "Mezucate Google wallet link",
    `Chain: ${input.chainId}`,
    `Wallet: ${wallet}`,
    `Email: ${input.email.trim().toLowerCase()}`,
    `At: ${at}`,
  ].join("\n");
  const signature = await input.walletClient.signMessage({
    account: input.account,
    message,
  });
  const res = await fetch("/api/auth/google/link", {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify({
      chainId: input.chainId,
      address: wallet,
      signature,
      message,
      at,
    }),
  });
  const data = (await res.json()) as { error?: string; linkedWallet?: string };
  if (!res.ok) throw new Error(data.error || "Failed to link wallet");
  return data;
}

export async function unlinkGoogleWallet() {
  const res = await fetch("/api/auth/google/link", { method: "DELETE" });
  const data = (await res.json()) as { error?: string };
  if (!res.ok) throw new Error(data.error || "Failed to unlink wallet");
}

const FAUCET_CACHE_PREFIX = "mz:faucet:";

export type FaucetCache = {
  nextEligibleAt: string;
  txHash?: string | null;
};

export function readFaucetCache(userId: string): FaucetCache | null {
  if (typeof window === "undefined") return null;
  try {
    const raw = window.localStorage.getItem(`${FAUCET_CACHE_PREFIX}${userId}`);
    if (!raw) return null;
    const parsed = JSON.parse(raw) as FaucetCache;
    if (!parsed?.nextEligibleAt) return null;
    return parsed;
  } catch {
    return null;
  }
}

export function writeFaucetCache(userId: string, value: FaucetCache) {
  if (typeof window === "undefined") return;
  window.localStorage.setItem(
    `${FAUCET_CACHE_PREFIX}${userId}`,
    JSON.stringify(value),
  );
}

export async function fetchFaucetStatus() {
  const res = await fetch("/api/faucet", { cache: "no-store" });
  if (!res.ok) throw new Error("Failed to load faucet");
  return res.json() as Promise<{
    enabled: boolean;
    amountBtc: string;
    nextEligibleAt: string | null;
    lastTxHash?: string | null;
  }>;
}

export async function requestFaucetDrip() {
  const res = await fetch("/api/faucet", { method: "POST" });
  const data = (await res.json()) as {
    error?: string;
    txHash?: string;
    nextEligibleAt?: string;
    amountBtc?: string;
  };
  if (!res.ok) {
    const error = new Error(data.error || "Faucet request failed") as Error & {
      nextEligibleAt?: string;
    };
    error.nextEligibleAt = data.nextEligibleAt;
    throw error;
  }
  return data;
}
