"use client";

import { getBlockchainISOString } from "@/lib/web3/blockchain-time";

import Link from "next/link";
import { ArrowRight, X as CloseIcon } from "lucide-react";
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
import { shortAddress } from "@/lib/web3/format";
import { hasWalletConnect, showBurner } from "@/lib/web3/wagmi";
import { ensureWalletConnectConnector } from "@/lib/web3/walletConnectLazy";
import {
  findLocalBurnerByAddress,
  isLocalTestnetRpc,
} from "@/lib/web3/burners";
import { BurnerWalletPicker } from "./BurnerWalletPicker";
import { useUserDrawer } from "./UserDrawerContext";

function connectorLabel(id: string, name: string) {
  if (id === "injected") return "Browser wallet";
  if (id === "walletConnect") return "WalletConnect";
  if (id === "burnerWallet") return "Burner wallet";
  return name;
}

export function UserDrawer() {
  const { open, closeDrawer } = useUserDrawer();
  const { user, authenticated, loading: authLoading } = useAuth();
  const matchboxWallet = authenticated
    ? (user?.walletAddress ?? null)
    : null;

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
  const [signStatus, setSignStatus] = useState<"idle" | "ok" | "error">("idle");

  const onWrongNetwork = isConnected && chainId !== appChain.id;

  // Connectors (esp. burner + injected discovery) differ between SSR and client.
  useEffect(() => {
    setMounted(true);
  }, []);

  const [wcReady, setWcReady] = useState(!hasWalletConnect);

  // Load WalletConnect only when the drawer opens (keeps Reown out of first paint).
  useEffect(() => {
    if (!open || !hasWalletConnect) return;
    let cancelled = false;
    void ensureWalletConnectConnector()
      .then(() => {
        if (!cancelled) setWcReady(true);
      })
      .catch(() => {
        if (!cancelled) setWcReady(true);
      });
    return () => {
      cancelled = true;
    };
  }, [open]);

  const showLocalBurnerPicker = mounted && showBurner && isLocalTestnetRpc();
  const activeLocalBurner = findLocalBurnerByAddress(address);

  const uniqueConnectors = useMemo(() => {
    if (!mounted) return [];
    const seen = new Set<string>();
    return connectors.filter((c) => {
      if (seen.has(c.id)) return false;
      if (c.id === "walletConnect" && !hasWalletConnect) return false;
      if (c.id === "burnerWallet" && showLocalBurnerPicker) return false;
      seen.add(c.id);
      return true;
    });
  }, [connectors, mounted, showLocalBurnerPicker]);

  useEffect(() => {
    if (!open) {
      setSignStatus("idle");
      resetSign();
    }
  }, [open, resetSign]);

  const verifyWallet = useCallback(async () => {
    if (!address) return;
    setSignStatus("idle");
    try {
      const message = [
        "Mezucate wallet verification",
        `Address: ${address}`,
        `At: ${await getBlockchainISOString()}`,
      ].join("\n");
      await signMessageAsync({ message });
      setSignStatus("ok");
    } catch {
      setSignStatus("error");
    }
  }, [address, signMessageAsync]);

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
            <CloseIcon className="size-4" aria-hidden />
          </button>
        </header>

        <div className="flex-1 overflow-y-auto px-5 py-5 flex flex-col gap-6">
          {/* Matchbox is optional — primary link UI lives in Settings */}
          <section className="rounded-2xl border border-forest/10 bg-white p-4">
            <p className="mono-label text-tan m-0 mb-3">Matchbox</p>
            {authLoading ? (
              <p className="m-0 text-sm text-mute">Checking link…</p>
            ) : authenticated && user ? (
              <div className="flex flex-col gap-2">
                <p className="m-0 text-sm text-forest">
                  Linked
                  {user.discordId ? ` · Discord ${user.discordId}` : ""}
                  {matchboxWallet
                    ? ` · ${shortAddress(matchboxWallet)}`
                    : ""}
                </p>
                <Link
                  href="/app/settings"
                  onClick={closeDrawer}
                  className="inline-flex items-center gap-1 text-[13px] font-semibold text-forest hover:underline underline-offset-2"
                >
                  Manage in Settings <ArrowRight className="size-3.5" aria-hidden />
                </Link>
              </div>
            ) : (
              <div className="flex flex-col gap-2">
                <p className="m-0 text-sm text-mute leading-relaxed">
                  Optional. Link in Settings to share Discord ID, wallet, and
                  Mezo Discord join date.
                </p>
                <Link
                  href="/app/settings"
                  onClick={closeDrawer}
                  className="inline-flex items-center justify-center min-h-11 px-4 rounded-full border border-forest/15 bg-cream text-sm font-semibold text-forest hover:border-forest/30"
                >
                  Open Settings
                </Link>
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
                    {activeLocalBurner
                      ? ` · ${activeLocalBurner.label}`
                      : connector?.name
                        ? ` · ${connector.name}`
                        : ""}
                  </p>
                  <p className="m-0 font-mono text-[12px] text-forest break-all">
                    {address}
                  </p>
                  <p className="m-0 mt-1 text-xs font-semibold text-mute">
                    Chain · {chainId}
                    {onWrongNetwork ? " (switch required)" : ` · ${appChain.name}`}
                  </p>
                </div>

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
                {signStatus === "error" || signError ? (
                  <p className="m-0 text-xs font-semibold text-sage-deep">
                    Signature cancelled or failed.
                  </p>
                ) : null}

                {showLocalBurnerPicker ? <BurnerWalletPicker compact /> : null}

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
                  Matchbox linking is optional in Settings.
                </p>
                <div className="flex flex-col gap-2">
                  {!mounted ? (
                    <p className="m-0 text-xs text-mute">Loading wallets…</p>
                  ) : (
                    <>
                      {showLocalBurnerPicker ? <BurnerWalletPicker /> : null}
                      {uniqueConnectors.map((c) => (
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
                      ))}
                      {hasWalletConnect && !wcReady ? (
                        <p className="m-0 text-xs text-mute">
                          Loading WalletConnect…
                        </p>
                      ) : null}
                    </>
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
