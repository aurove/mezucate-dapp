"use client";

import Link from "next/link";
import { useAccount, useChainId } from "wagmi";
import { useAuth } from "@/lib/auth/provider";
import { getAppChain } from "@/lib/web3/chains";
import { shortAddress } from "@/lib/web3/format";
import { useUserDrawer } from "../UserDrawerContext";

export function SettingsPanels() {
  const { user, authenticated, loginHref, logoutHref } = useAuth();
  const { address, isConnected } = useAccount();
  const chainId = useChainId();
  const { openDrawer } = useUserDrawer();
  const appChain = getAppChain();

  const matchboxWallet = user?.walletAddress ?? "";
  const displayWallet =
    (isConnected && address) || matchboxWallet || "Not connected";
  const networkLabel = isConnected
    ? chainId === appChain.id
      ? appChain.name
      : `Chain ${chainId}`
    : user?.walletNetwork === "mezo-testnet"
      ? "Mezo testnet"
      : user?.walletNetwork === "mezo"
        ? "Mezo mainnet"
        : "—";

  return (
    <div className="grid grid-cols-1 lg:grid-cols-[1.2fr_0.8fr] gap-5 items-start">
      <section className="rounded-2xl border border-forest/10 bg-white p-6">
        <h2 className="m-0 mb-4 text-lg font-bold text-forest">Wallet</h2>
        <div className="flex flex-col gap-3.5 mb-4">
          <label className="flex flex-col gap-2">
            <span className="mono-label text-tan">Address</span>
            <input
              readOnly
              value={
                typeof displayWallet === "string" && displayWallet.startsWith("0x")
                  ? displayWallet
                  : displayWallet
              }
              className="min-h-12 px-3.5 rounded-xl border border-forest/12 bg-cream font-mono text-xs text-forest"
            />
          </label>
          <label className="flex flex-col gap-2">
            <span className="mono-label text-tan">Network</span>
            <input
              readOnly
              value={networkLabel}
              className="min-h-12 px-3.5 rounded-xl border border-forest/12 bg-cream text-sm text-forest"
            />
          </label>
        </div>
        <p className="m-0 rounded-xl bg-sage/20 px-3.5 py-3 text-sm text-forest-deep">
          Identity is Matchbox <span className="font-mono">wallet_address</span>
          . Pairwise <span className="font-mono">sub</span> differs per
          app/environment.
          {matchboxWallet ? (
            <>
              {" "}
              Matchbox · {shortAddress(matchboxWallet)}.
            </>
          ) : null}
        </p>
        <div className="mt-5 flex flex-wrap gap-2.5">
          <button
            type="button"
            onClick={openDrawer}
            className="inline-flex items-center justify-center min-h-11 px-4 rounded-full bg-forest text-cream text-[13px] font-semibold hover:bg-forest-deep"
          >
            Account & wallet
          </button>
          {authenticated ? (
            <a
              href={logoutHref("/app/settings")}
              className="inline-flex items-center justify-center min-h-11 px-4 rounded-full border border-forest/15 bg-white text-[13px] font-semibold text-forest hover:border-forest/30"
            >
              Log out
            </a>
          ) : (
            <a
              href={loginHref("/app/settings")}
              className="inline-flex items-center justify-center min-h-11 px-4 rounded-full border border-forest/15 bg-white text-[13px] font-semibold text-forest hover:border-forest/30"
            >
              Sign in with Matchbox
            </a>
          )}
        </div>
      </section>

      <section className="rounded-2xl border border-forest/10 bg-white p-6">
        <h2 className="m-0 mb-4 text-lg font-bold text-forest">Preferences</h2>
        <ul className="m-0 p-0 list-none">
          <li className="flex justify-between gap-3 py-3 border-b border-forest/10 text-sm">
            <span className="font-semibold text-forest">Privacy policy</span>
            <Link
              href="/privacy"
              className="font-semibold text-forest hover:underline underline-offset-2"
            >
              Open →
            </Link>
          </li>
          <li className="flex justify-between gap-3 py-3 border-b border-forest/10 text-sm">
            <span className="font-semibold text-forest">Discord link</span>
            <span className="font-mono text-xs text-mute">Optional later</span>
          </li>
          <li className="flex justify-between gap-3 py-3 text-sm">
            <span className="font-semibold text-forest">Email alerts</span>
            <span className="font-mono text-xs text-mute">Coming soon</span>
          </li>
        </ul>
      </section>
    </div>
  );
}
