"use client";

import { useCallback, useEffect, useState } from "react";
import { useSearchParams } from "next/navigation";
import { useAccount, useSignMessage, useWalletClient } from "wagmi";
import {
  matchboxMismatchNotifyBody,
  useMatchboxWalletGate,
} from "@/lib/auth/matchbox-wallet";
import { REFERRAL_COOKIE } from "@/lib/growth/config";
import { notify } from "@/lib/notifications";
import { buildGrowthAttributeMessage } from "@/lib/storage/wallet-auth";
import { getAppChain } from "@/lib/web3/chains";
import { shortAddress } from "@/lib/web3/format";
import { useUserDrawer } from "../UserDrawerContext";

const STORAGE_KEY = "mz_ref_code";

function persistCode(code: string) {
  const normalized = code.trim().toUpperCase().replace(/[^A-Z0-9]/g, "");
  if (normalized.length < 6 || normalized.length > 12) return null;
  try {
    window.localStorage.setItem(STORAGE_KEY, normalized);
  } catch {
    // ignore
  }
  document.cookie = `${REFERRAL_COOKIE}=${encodeURIComponent(normalized)}; Path=/; Max-Age=${60 * 60 * 24 * 30}; SameSite=Lax`;
  return normalized;
}

function readPendingCode(): string | null {
  if (typeof window === "undefined") return null;
  try {
    const fromStorage = window.localStorage.getItem(STORAGE_KEY)?.trim();
    if (fromStorage) return fromStorage.toUpperCase();
  } catch {
    // ignore
  }
  const match = document.cookie
    .split(";")
    .map((part) => part.trim())
    .find((part) => part.startsWith(`${REFERRAL_COOKIE}=`));
  if (!match) return null;
  return decodeURIComponent(match.split("=")[1] ?? "").trim().toUpperCase() || null;
}

function clearPendingCode() {
  try {
    window.localStorage.removeItem(STORAGE_KEY);
  } catch {
    // ignore
  }
  document.cookie = `${REFERRAL_COOKIE}=; Path=/; Max-Age=0; SameSite=Lax`;
}

/**
 * If a referral code is pending and the connected wallet is new, prompt a
 * signature to lock attribution once.
 */
export function ReferralCapture() {
  const chain = getAppChain();
  const searchParams = useSearchParams();
  const { address, isConnected } = useAccount();
  const { data: walletClient } = useWalletClient({ chainId: chain.id });
  const { signMessageAsync } = useSignMessage();
  const { isMismatch, matchboxWallet } = useMatchboxWalletGate();
  const { openDrawer } = useUserDrawer();
  const [pendingCode, setPendingCode] = useState<string | null>(null);
  const [status, setStatus] = useState<
    "idle" | "ready" | "working" | "done" | "error" | "skipped"
  >("idle");
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    const fromQuery = searchParams.get("ref");
    if (fromQuery) {
      const saved = persistCode(fromQuery);
      if (saved) {
        setPendingCode(saved);
        return;
      }
    }
    setPendingCode(readPendingCode());
  }, [searchParams]);

  useEffect(() => {
    if (!pendingCode || !address) return;
    let cancelled = false;
    (async () => {
      try {
        const res = await fetch(
          `/api/growth/attribute?chainId=${chain.id}&wallet=${address}`,
          { cache: "no-store" },
        );
        const json = (await res.json()) as { referral?: unknown };
        if (cancelled) return;
        if (json.referral) {
          clearPendingCode();
          setPendingCode(null);
          setStatus("done");
          return;
        }
        setStatus("ready");
      } catch {
        if (!cancelled) setStatus("ready");
      }
    })();
    return () => {
      cancelled = true;
    };
  }, [address, chain.id, pendingCode]);

  const attribute = useCallback(async () => {
    if (!pendingCode) return;
    if (!isConnected || !address || !walletClient) {
      openDrawer();
      return;
    }
    if (isMismatch && matchboxWallet) {
      openDrawer();
      notify.info(
        "Wallet must match Matchbox",
        matchboxMismatchNotifyBody(shortAddress(matchboxWallet)),
      );
      return;
    }
    setStatus("working");
    setError(null);
    try {
      const at = new Date().toISOString();
      const message = buildGrowthAttributeMessage({
        chainId: chain.id,
        code: pendingCode,
        wallet: address,
        at,
      });
      const signature = await signMessageAsync({ message });
      const res = await fetch("/api/growth/attribute", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({
          chainId: chain.id,
          code: pendingCode,
          address,
          at,
          message,
          signature,
        }),
      });
      const json = (await res.json()) as { error?: string };
      if (!res.ok) throw new Error(json.error || "Attribution failed");
      clearPendingCode();
      setPendingCode(null);
      setStatus("done");
    } catch (err) {
      const message =
        err instanceof Error ? err.message : "Attribution failed";
      if (
        message.includes("Only new") ||
        message.includes("already attributed")
      ) {
        clearPendingCode();
        setPendingCode(null);
        setStatus("skipped");
        setError(message);
        return;
      }
      setStatus("error");
      setError(message);
    }
  }, [
    address,
    chain.id,
    isConnected,
    isMismatch,
    matchboxWallet,
    openDrawer,
    pendingCode,
    signMessageAsync,
    walletClient,
  ]);

  if (!pendingCode || status === "done" || status === "skipped") {
    return null;
  }

  return (
    <div className="mb-4 rounded-2xl border border-sage/40 bg-sage/15 px-4 py-3 flex flex-col sm:flex-row sm:items-center gap-3">
      <div className="min-w-0 flex-1">
        <p className="m-0 text-sm font-semibold text-forest">
          Referral invite {pendingCode}
        </p>
        <p className="m-0 mt-0.5 text-xs text-mute">
          Sign once to lock this referral for your wallet. Only new Mezucate
          users qualify.
        </p>
        {error ? (
          <p className="m-0 mt-1 text-xs text-red-700 break-words">{error}</p>
        ) : null}
      </div>
      <button
        type="button"
        disabled={status === "working"}
        onClick={() => {
          if (isMismatch) {
            openDrawer();
            return;
          }
          void attribute();
        }}
        className="inline-flex shrink-0 items-center justify-center min-h-10 px-4 rounded-full bg-forest text-cream text-[12px] font-semibold disabled:opacity-60"
      >
        {status === "working"
          ? "Signing…"
          : isMismatch
            ? "Switch wallet"
            : "Confirm referral"}
      </button>
    </div>
  );
}
