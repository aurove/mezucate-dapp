"use client";

import { useCallback, useEffect, useMemo, useState } from "react";
import { useAccount, useChainId, useWalletClient } from "wagmi";
import {
  fetchFaucetStatus,
  fetchGoogleSession,
  linkGoogleWallet,
  readFaucetCache,
  requestFaucetDrip,
  signInWithGoogle,
  signOutGoogle,
  unlinkGoogleWallet,
  writeFaucetCache,
  type GoogleSessionDto,
} from "@/lib/auth/google-client";
import { notify } from "@/lib/notifications";
import { getAppChain } from "@/lib/web3/chains";
import { shortAddress } from "@/lib/web3/format";

function formatWhen(iso: string | null) {
  if (!iso) return "now";
  const date = new Date(iso);
  if (Number.isNaN(date.getTime())) return iso;
  return date.toLocaleString();
}

export function GoogleAccountPanel() {
  const { address, isConnected } = useAccount();
  const { data: walletClient } = useWalletClient();
  const chainId = useChainId();
  const appChain = getAppChain();
  const [session, setSession] = useState<GoogleSessionDto | null>(null);
  const [faucetEnabled, setFaucetEnabled] = useState(false);
  const [nextEligibleAt, setNextEligibleAt] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [now, setNow] = useState(() => Date.now());

  const refresh = useCallback(async () => {
    const next = await fetchGoogleSession(address);
    setSession(next);
    const faucet = await fetchFaucetStatus();
    setFaucetEnabled(faucet.enabled && appChain.id === 31611);
    if (next.userId) {
      const cached = readFaucetCache(next.userId);
      const cachedNext = cached?.nextEligibleAt ?? null;
      const serverNext = faucet.nextEligibleAt;
      const chosen =
        cachedNext && serverNext
          ? new Date(cachedNext) > new Date(serverNext)
            ? cachedNext
            : serverNext
          : (serverNext ?? cachedNext);
      setNextEligibleAt(chosen);
      if (chosen) {
        writeFaucetCache(next.userId, {
          nextEligibleAt: chosen,
          txHash: faucet.lastTxHash ?? cached?.txHash ?? null,
        });
      }
    } else {
      setNextEligibleAt(faucet.nextEligibleAt);
    }
  }, [address, appChain.id]);

  useEffect(() => {
    void refresh().catch(() => {
      setSession({
        configured: false,
        signedIn: false,
        gmail: false,
        email: null,
        userId: null,
        linkedWallet: null,
        walletLinked: false,
      });
    });
  }, [refresh]);

  useEffect(() => {
    const id = window.setInterval(() => setNow(Date.now()), 30_000);
    return () => window.clearInterval(id);
  }, []);

  const coolingDown = Boolean(
    nextEligibleAt && new Date(nextEligibleAt).getTime() > now,
  );

  const linkReady = Boolean(
    session?.gmail && isConnected && address && walletClient,
  );

  const onSignIn = async () => {
    setBusy(true);
    try {
      await signInWithGoogle("/app/settings");
    } catch (error) {
      notify.error(
        "Google sign-in failed",
        error instanceof Error ? error.message : "Request failed",
      );
      setBusy(false);
    }
  };

  const onLink = async () => {
    if (!walletClient || !address || !session?.email) return;
    setBusy(true);
    try {
      await linkGoogleWallet({
        walletClient,
        account: address,
        chainId,
        email: session.email,
      });
      notify.success("Wallet linked", shortAddress(address));
      await refresh();
    } catch (error) {
      notify.error(
        "Could not link wallet",
        error instanceof Error ? error.message : "Request failed",
      );
    } finally {
      setBusy(false);
    }
  };

  const onUnlink = async () => {
    setBusy(true);
    try {
      await unlinkGoogleWallet();
      await signOutGoogle();
      notify.success("Gmail unlinked");
      await refresh();
    } catch (error) {
      notify.error(
        "Could not unlink",
        error instanceof Error ? error.message : "Request failed",
      );
    } finally {
      setBusy(false);
    }
  };

  const onFaucet = async () => {
    if (!session?.userId) return;
    const cached = readFaucetCache(session.userId);
    if (
      cached?.nextEligibleAt &&
      new Date(cached.nextEligibleAt).getTime() > Date.now()
    ) {
      setNextEligibleAt(cached.nextEligibleAt);
      notify.info(
        "Faucet cooling down",
        `Next drip ${formatWhen(cached.nextEligibleAt)}`,
      );
      return;
    }
    setBusy(true);
    try {
      const result = await requestFaucetDrip();
      if (result.nextEligibleAt) {
        writeFaucetCache(session.userId, {
          nextEligibleAt: result.nextEligibleAt,
          txHash: result.txHash ?? null,
        });
        setNextEligibleAt(result.nextEligibleAt);
      }
      notify.success(
        "Faucet sent 0.001 BTC",
        result.txHash ? result.txHash.slice(0, 10) : undefined,
      );
    } catch (error) {
      const next =
        error instanceof Error && "nextEligibleAt" in error
          ? (error as Error & { nextEligibleAt?: string }).nextEligibleAt
          : undefined;
      if (next && session.userId) {
        writeFaucetCache(session.userId, { nextEligibleAt: next });
        setNextEligibleAt(next);
      }
      notify.error(
        "Faucet request failed",
        error instanceof Error ? error.message : "Request failed",
      );
    } finally {
      setBusy(false);
    }
  };

  const statusLine = useMemo(() => {
    if (!session) return "Checking Google link…";
    if (!session.configured) {
      return "Add NEXT_PUBLIC_SUPABASE_URL and a Supabase publishable key to enable Google sign-in.";
    }
    if (!session.signedIn) {
      return "Sign in with a Gmail Google account, then link the connected wallet.";
    }
    if (!session.gmail) {
      return "This Google account is not a Gmail address. Use a @gmail.com account.";
    }
    if (session.walletLinked) {
      return `Linked ${session.email} to ${shortAddress(session.linkedWallet ?? "")}.`;
    }
    if (session.linkedWallet) {
      return `This Gmail is linked to ${shortAddress(session.linkedWallet)}. Connect that wallet, or link the connected wallet to move the link.`;
    }
    return `${session.email} is signed in. Link the connected wallet to post proofs and create campaigns.`;
  }, [session]);

  return (
    <section className="rounded-2xl border border-forest/10 bg-white p-6 lg:col-span-2">
      <h2 className="m-0 mb-1 text-lg font-bold text-forest">Gmail account</h2>
      <p className="m-0 mb-4 text-sm text-mute leading-relaxed">
        Proof posts and campaign launches need a wallet linked to a Gmail
        account through Google sign-in. Each Gmail account keeps its own faucet
        cooldown.
      </p>
      <p className="m-0 mb-4 rounded-xl bg-sage/20 px-3.5 py-3 text-sm text-forest-deep">
        {statusLine}
      </p>
      <div className="flex flex-wrap gap-2.5">
        {!session?.signedIn ? (
          <button
            type="button"
            disabled={busy || session?.configured === false}
            onClick={() => void onSignIn()}
            className="inline-flex items-center justify-center min-h-11 px-4 rounded-full bg-forest text-cream text-[13px] font-semibold hover:bg-forest-deep disabled:opacity-50"
          >
            Sign in with Google
          </button>
        ) : (
          <>
            <button
              type="button"
              disabled={busy || !linkReady || Boolean(session.walletLinked)}
              onClick={() => void onLink()}
              className="inline-flex items-center justify-center min-h-11 px-4 rounded-full bg-forest text-cream text-[13px] font-semibold hover:bg-forest-deep disabled:opacity-50"
            >
              Link connected wallet
            </button>
            <button
              type="button"
              disabled={busy}
              onClick={() => void onUnlink()}
              className="inline-flex items-center justify-center min-h-11 px-4 rounded-full border border-forest/15 bg-white text-[13px] font-semibold text-forest hover:border-forest/30 disabled:opacity-50"
            >
              Unlink Gmail
            </button>
          </>
        )}
      </div>

      {faucetEnabled ? (
        <div className="mt-5 border-t border-forest/10 pt-4">
          <h3 className="m-0 mb-1 text-base font-bold text-forest">
            Testnet faucet
          </h3>
          <p className="m-0 mb-3 text-sm text-mute leading-relaxed">
            Gmail-linked accounts can request 0.001 BTC every 24 hours. The next
            request time is stored in this browser for this account.
          </p>
          <button
            type="button"
            disabled={
              busy ||
              !session?.gmail ||
              !session.walletLinked ||
              coolingDown
            }
            onClick={() => void onFaucet()}
            className="inline-flex items-center justify-center min-h-11 px-4 rounded-full bg-forest text-cream text-[13px] font-semibold hover:bg-forest-deep disabled:opacity-50"
          >
            {coolingDown
              ? `Next drip ${formatWhen(nextEligibleAt)}`
              : "Request 0.001 BTC"}
          </button>
        </div>
      ) : null}
    </section>
  );
}
