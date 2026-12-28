"use client";

import { useState } from "react";
import { useAccount, useConnect, useDisconnect } from "wagmi";
import {
  clearBurnerPrivateKey,
  findLocalBurnerByAddress,
  LOCAL_BURNER_WALLETS,
  writeBurnerPrivateKey,
  type LocalBurnerWallet,
} from "@/lib/web3/burners";
import { getAppChain } from "@/lib/web3/chains";
import { shortAddress } from "@/lib/web3/format";

type BurnerWalletPickerProps = {
  compact?: boolean;
};

export function BurnerWalletPicker({ compact = false }: BurnerWalletPickerProps) {
  const appChain = getAppChain();
  const { address, isConnected, connector } = useAccount();
  const { connectors, connectAsync, isPending: isConnecting } = useConnect();
  const { disconnectAsync } = useDisconnect();
  const [pendingId, setPendingId] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  const burnerConnector = connectors.find((c) => c.id === "burnerWallet");
  const activeBurner = findLocalBurnerByAddress(address);
  const busy = isConnecting || pendingId != null;

  async function connectWithKey(privateKey: string | null, pendingKey: string) {
    if (!burnerConnector) {
      setError("Burner wallet is unavailable in this environment.");
      return;
    }
    setError(null);
    setPendingId(pendingKey);
    try {
      if (privateKey) writeBurnerPrivateKey(privateKey);
      else clearBurnerPrivateKey();
      if (isConnected) await disconnectAsync();
      await connectAsync({ connector: burnerConnector, chainId: appChain.id });
    } catch (caught) {
      setError(
        caught instanceof Error ? caught.message : "Could not connect burner wallet.",
      );
    } finally {
      setPendingId(null);
    }
  }

  async function connectNamed(wallet: LocalBurnerWallet) {
    if (
      isConnected &&
      connector?.id === "burnerWallet" &&
      activeBurner?.id === wallet.id
    ) {
      return;
    }
    await connectWithKey(wallet.privateKey, wallet.id);
  }

  return (
    <div className="flex flex-col gap-2">
      {!compact ? (
        <p className="m-0 text-sm text-mute leading-relaxed">
          Local test wallets are funded on the Matsnet fork. Pick a role and
          connect.
        </p>
      ) : (
        <p className="m-0 text-xs font-semibold text-mute">
          Switch local test wallet
        </p>
      )}
      {LOCAL_BURNER_WALLETS.map((wallet) => {
        const selected =
          isConnected &&
          connector?.id === "burnerWallet" &&
          activeBurner?.id === wallet.id;
        return (
          <button
            key={wallet.id}
            type="button"
            disabled={busy || !burnerConnector}
            onClick={() => void connectNamed(wallet)}
            aria-pressed={selected}
            className={[
              "flex items-center justify-between gap-3 min-h-11 px-4 py-2 rounded-2xl border text-left disabled:opacity-60",
              selected
                ? "border-forest/30 bg-sage/25"
                : "border-forest/12 bg-cream hover:border-forest/30 hover:bg-white",
            ].join(" ")}
          >
            <span className="min-w-0">
              <span className="block text-sm font-semibold text-forest">
                {wallet.label}
              </span>
              <span className="block text-[11px] text-mute">
                {wallet.hint} · {shortAddress(wallet.address)}
              </span>
            </span>
            <span className="shrink-0 text-mute text-xs font-medium">
              {pendingId === wallet.id
                ? "…"
                : selected
                  ? "Connected"
                  : "Connect"}
            </span>
          </button>
        );
      })}
      <button
        type="button"
        disabled={busy || !burnerConnector}
        onClick={() => void connectWithKey(null, "random")}
        className="inline-flex items-center justify-between min-h-11 px-4 rounded-full border border-forest/12 bg-cream text-sm font-semibold text-forest hover:border-forest/30 hover:bg-white disabled:opacity-60"
      >
        <span>New random burner</span>
        <span className="text-mute text-xs font-medium">
          {pendingId === "random" ? "…" : "Connect"}
        </span>
      </button>
      {error ? (
        <p className="m-0 text-xs font-semibold text-sage-deep">{error}</p>
      ) : null}
    </div>
  );
}
