"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { useCallback, useEffect, useMemo, useState } from "react";
import {
  useAccount,
  useConnect,
  useDisconnect,
  useSignMessage,
  useSwitchChain,
  useChainId,
} from "wagmi";
import { useAuth } from "@/lib/auth/provider";
import { getAppChain } from "@/lib/web3/chains";
import { addressesMatch, shortAddress } from "@/lib/web3/format";
import { hasWalletConnect } from "@/lib/web3/wagmi";
import { useUserDrawer } from "./UserDrawerContext";

function connectorLabel(id: string, name: string) {
  if (id === "injected") return "Browser wallet";
  if (id === "walletConnect") return "WalletConnect";
  if (id === "burnerWallet") return "Burner wallet";
  return name;
}

export function UserDrawer() {
  const pathname = usePathname();
  const { open, closeDrawer } = useUserDrawer();
  const {
    user,
    authenticated,
    configured,
    loading: authLoading,
    loginHref,
    logoutHref,
  } = useAuth();

  const { address, isConnected, connector } = useAccount();
  const chainId = useChainId();
  const { connectors, connect, isPending: isConnecting, error: connectError } =
    useConnect();
  const { disconnect } = useDisconnect();
  const { switchChain, isPending: isSwitching } = useSwitchChain();
  const {
    signMessageAsync,
    isPending: isSigning,
    error: signError,
    reset: resetSign,
  } = useSignMessage();

  const appChain = getAppChain();
  const [mounted, setMounted] = useState(false);
  const [signStatus, setSignStatus] = useState<
    "idle" | "ok" | "mismatch" | "error"
  >("idle");
  const [copied, setCopied] = useState(false);

  const matchboxWallet = user?.walletAddress ?? null;
  const walletAligned = addressesMatch(address, matchboxWallet);
  const onWrongNetwork = isConnected && chainId !== appChain.id;

  const returnTo = pathname.startsWith("/app") ? pathname : "/app/campaigns";

  // Connectors (esp. burner + injected discovery) differ between SSR and client.
  useEffect(() => {
    setMounted(true);
  }, []);

  const uniqueConnectors = useMemo(() => {
    if (!mounted) return [];
    const seen = new Set<string>();
    return connectors.filter((c) => {
      if (seen.has(c.id)) return false;
      if (c.id === "walletConnect" && !hasWalletConnect) return false;
      seen.add(c.id);
      return true;
    });
  }, [connectors, mounted]);

  useEffect(() => {
    if (!open) {
      setSignStatus("idle");
      resetSign();
    }
  }, [open, resetSign]);

  const copyAddress = useCallback(async (value: string) => {
    try {
      await navigator.clipboard.writeText(value);
      setCopied(true);
      window.setTimeout(() => setCopied(false), 1600);
    } catch {
      setCopied(false);
    }
  }, []);

  const verifyWallet = useCallback(async () => {
    if (!address) return;
    setSignStatus("idle");
    try {
      const message = [
        "Mezucate wallet verification",
        `Address: ${address}`,
        `Matchbox: ${matchboxWallet ?? "(none)"}`,
        `At: ${new Date().toISOString()}`,
      ].join("\n");
      await signMessageAsync({ message });
      if (matchboxWallet && !addressesMatch(address, matchboxWallet)) {
        setSignStatus("mismatch");
      } else {
        setSignStatus("ok");
      }
    } catch {
      setSignStatus("error");
    }
  }, [address, matchboxWallet, signMessageAsync]);

  return (
    <>
      <div
        aria-hidden={!open}
        onClick={closeDrawer}
        className={[
          // opacity-0 alone does not disable backdrop-filter; apply blur only while open
          "fixed inset-0 z-40 bg-forest/30 transition-opacity duration-200",
          open
            ? "opacity-100 pointer-events-auto backdrop-blur-[2px]"
            : "opacity-0 pointer-events-none",
        ].join(" ")}
      />

      <aside
        id="user-drawer"
        role="dialog"
        aria-modal="true"
        aria-label="Account and wallet"
        aria-hidden={!open}
        className={[
          "fixed inset-y-0 right-0 z-50 flex w-full max-w-[360px] flex-col",
          "border-l border-forest/10 bg-cream-2 shadow-[-18px_0_40px_rgba(36,60,53,0.14)]",
          "transition-transform duration-200 ease-out",
          open
            ? "translate-x-0 pointer-events-auto"
            : "translate-x-full pointer-events-none",
        ].join(" ")}
      >
        <header className="flex items-center justify-between gap-3 px-5 py-4 border-b border-forest/10">
          <div className="min-w-0">
            <p className="mono-label text-tan m-0 mb-1">Account</p>
            <h2 className="m-0 text-lg font-bold tracking-tight text-forest">
              User & wallet
            </h2>
          </div>
          <button
            type="button"
            onClick={closeDrawer}
            aria-label="Close account drawer"
            className="grid place-items-center size-9 rounded-full border border-forest/12 bg-white text-mute hover:border-forest/25 hover:text-forest"
          >
            <span aria-hidden>×</span>
          </button>
        </header>

        <div className="flex-1 overflow-y-auto px-5 py-5 flex flex-col gap-6">
          {/* Matchbox identity */}
          <section className="rounded-2xl border border-forest/10 bg-white p-4">
            <p className="mono-label text-tan m-0 mb-3">Matchbox ID</p>
            {authLoading ? (
              <p className="m-0 text-sm text-mute">Checking session…</p>
            ) : authenticated && user ? (
              <div className="flex flex-col gap-3">
                <div>
                  <p className="m-0 text-xs font-semibold text-mute mb-1">
                    Signed in
                  </p>
                  {matchboxWallet ? (
                    <button
                      type="button"
                      onClick={() => void copyAddress(matchboxWallet)}
                      className="font-mono text-[12px] text-forest break-all text-left hover:underline underline-offset-2"
                      title="Copy Matchbox wallet"
                    >
                      {matchboxWallet}
                      {copied ? (
                        <span className="ml-2 text-sage-deep not-italic">
                          Copied
                        </span>
                      ) : null}
                    </button>
                  ) : (
                    <p className="m-0 text-sm text-mute">
                      No wallet on this Matchbox profile yet.
                    </p>
                  )}
                  {user.walletNetwork ? (
                    <p className="m-0 mt-1 text-xs font-semibold text-mute">
                      Network ·{" "}
                      {user.walletNetwork === "mezo-testnet"
                        ? "Mezo testnet"
                        : "Mezo mainnet"}
                    </p>
                  ) : null}
                  {user.discordUsername ? (
                    <p className="m-0 mt-1 text-xs text-mute">
                      Discord · @{user.discordUsername}
                    </p>
                  ) : null}
                </div>
                <a
                  href={logoutHref(returnTo)}
                  className="inline-flex items-center justify-center min-h-11 px-4 rounded-full border border-forest/15 bg-cream text-sm font-semibold text-sage-deep hover:border-forest/30"
                >
                  Log out of Matchbox
                </a>
              </div>
            ) : (
              <div className="flex flex-col gap-3">
                <p className="m-0 text-sm text-mute leading-relaxed">
                  Sign in with Matchbox ID to link your Mezo wallet identity.
                  Connect a browser wallet below for transaction signing.
                </p>
                <a
                  href={loginHref(returnTo)}
                  className="inline-flex items-center justify-center min-h-11 px-4 rounded-full bg-forest text-cream text-sm font-semibold hover:bg-forest-deep"
                  title={
                    configured
                      ? undefined
                      : "Add MATCHBOX_CLIENT_ID if login is not configured"
                  }
                >
                  Sign in with Matchbox
                </a>
              </div>
            )}
          </section>

          {/* Wallet connection */}
          <section className="rounded-2xl border border-forest/10 bg-white p-4">
            <p className="mono-label text-tan m-0 mb-3">Wallet signing</p>

            {isConnected && address ? (
              <div className="flex flex-col gap-3">
                <div>
                  <p className="m-0 text-xs font-semibold text-mute mb-1">
                    Connected
                    {connector?.name ? ` · ${connector.name}` : ""}
                  </p>
                  <p className="m-0 font-mono text-[12px] text-forest break-all">
                    {address}
                  </p>
                  <p className="m-0 mt-1 text-xs font-semibold text-mute">
                    Chain · {chainId}
                    {onWrongNetwork ? " (switch required)" : ` · ${appChain.name}`}
                  </p>
                </div>

                {authenticated && matchboxWallet ? (
                  <p
                    className={[
                      "m-0 text-xs font-semibold rounded-xl px-3 py-2",
                      walletAligned
                        ? "bg-sage/25 text-forest-deep"
                        : "bg-tan/25 text-forest-deep",
                    ].join(" ")}
                  >
                    {walletAligned
                      ? "Connected wallet matches Matchbox identity."
                      : `Connected wallet differs from Matchbox (${shortAddress(matchboxWallet)}).`}
                  </p>
                ) : null}

                {onWrongNetwork ? (
                  <button
                    type="button"
                    disabled={isSwitching}
                    onClick={() => switchChain({ chainId: appChain.id })}
                    className="inline-flex items-center justify-center min-h-11 px-4 rounded-full bg-tan text-forest-deep text-sm font-semibold hover:brightness-105 disabled:opacity-60"
                  >
                    {isSwitching
                      ? "Switching…"
                      : `Switch to ${appChain.name}`}
                  </button>
                ) : null}

                <button
                  type="button"
                  disabled={isSigning}
                  onClick={() => void verifyWallet()}
                  className="inline-flex items-center justify-center min-h-11 px-4 rounded-full border border-forest/15 bg-cream text-sm font-semibold text-forest hover:border-forest/30 disabled:opacity-60"
                >
                  {isSigning ? "Waiting for signature…" : "Verify with signature"}
                </button>

                {signStatus === "ok" ? (
                  <p className="m-0 text-xs font-semibold text-sage-deep">
                    Signature confirmed.
                  </p>
                ) : null}
                {signStatus === "mismatch" ? (
                  <p className="m-0 text-xs font-semibold text-tan">
                    Signed, but address does not match Matchbox.
                  </p>
                ) : null}
                {signStatus === "error" || signError ? (
                  <p className="m-0 text-xs font-semibold text-sage-deep">
                    Signature cancelled or failed.
                  </p>
                ) : null}

                <button
                  type="button"
                  onClick={() => disconnect()}
                  className="inline-flex items-center justify-center min-h-11 px-4 rounded-full border border-forest/15 text-sm font-semibold text-mute hover:text-forest hover:border-forest/30"
                >
                  Disconnect wallet
                </button>
              </div>
            ) : (
              <div className="flex flex-col gap-3">
                <p className="m-0 text-sm text-mute leading-relaxed">
                  Connect a wallet to sign transactions and verify ownership.
                  Matchbox handles identity; this wallet handles on-chain
                  actions.
                </p>
                <div className="flex flex-col gap-2">
                  {!mounted ? (
                    <p className="m-0 text-xs text-mute">Loading wallets…</p>
                  ) : (
                    uniqueConnectors.map((c) => (
                      <button
                        key={c.uid}
                        type="button"
                        disabled={isConnecting}
                        onClick={() =>
                          connect({ connector: c, chainId: appChain.id })
                        }
                        className="inline-flex items-center justify-between min-h-11 px-4 rounded-full border border-forest/12 bg-cream text-sm font-semibold text-forest hover:border-forest/30 hover:bg-white disabled:opacity-60"
                      >
                        <span>{connectorLabel(c.id, c.name)}</span>
                        <span className="text-mute text-xs font-medium">
                          {isConnecting ? "…" : "Connect"}
                        </span>
                      </button>
                    ))
                  )}
                </div>
                {!hasWalletConnect ? (
                  <p className="m-0 text-[11px] text-mute">
                    Set{" "}
                    <code className="font-mono">NEXT_PUBLIC_WALLETCONNECT_PROJECT_ID</code>{" "}
                    to enable WalletConnect QR.
                  </p>
                ) : null}
                {connectError ? (
                  <p className="m-0 text-xs font-semibold text-sage-deep">
                    {connectError.message}
                  </p>
                ) : null}
              </div>
            )}
          </section>

          {/* Quick links */}
          <section className="flex flex-col gap-1">
            <p className="mono-label text-tan m-0 mb-2 px-1">Controls</p>
            <Link
              href="/app/settings"
              onClick={closeDrawer}
              className="rounded-xl px-3 py-3 text-sm font-semibold text-forest hover:bg-sage/20"
            >
              Settings
            </Link>
            <Link
              href="/privacy"
              onClick={closeDrawer}
              className="rounded-xl px-3 py-3 text-sm font-semibold text-forest hover:bg-sage/20"
            >
              Privacy
            </Link>
            <Link
              href="/"
              onClick={closeDrawer}
              className="rounded-xl px-3 py-3 text-sm font-semibold text-forest hover:bg-sage/20"
            >
              Marketing site
            </Link>
          </section>
        </div>
      </aside>
    </>
  );
}
