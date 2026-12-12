"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { useMatchboxWalletGate } from "@/lib/auth/matchbox-wallet";
import { shortAddress } from "@/lib/web3/format";
import { useUserDrawer } from "./UserDrawerContext";

/**
 * Hard gate UI: when Matchbox is linked, the connected wallet must match.
 * Actions elsewhere refuse until the user switches or unlinks.
 */
export function MatchboxWalletMismatchBanner() {
  const pathname = usePathname();
  const { isMismatch, matchboxWallet, connectedAddress, loading } =
    useMatchboxWalletGate();
  const { openDrawer } = useUserDrawer();

  if (loading || !isMismatch || !matchboxWallet) return null;

  return (
    <div
      role="alert"
      className="mb-4 rounded-2xl border border-tan/50 bg-tan/20 px-4 py-3 flex flex-col sm:flex-row sm:items-center gap-3"
    >
      <div className="m-0 flex-1 text-sm text-forest leading-relaxed">
        <p className="m-0 font-semibold">
          Connected wallet does not match Matchbox
        </p>
        <p className="m-0 mt-1 text-forest-deep">
          Matchbox is linked to{" "}
          <span className="font-mono text-xs">
            {shortAddress(matchboxWallet)}
          </span>
          {connectedAddress ? (
            <>
              {" "}
              but you connected{" "}
              <span className="font-mono text-xs">
                {shortAddress(connectedAddress)}
              </span>
            </>
          ) : null}
          . Switch to the linked wallet to create, sponsor, claim, or sign, or
          unlink Matchbox in Settings.
        </p>
      </div>
      <div className="flex items-center gap-2 shrink-0">
        <button
          type="button"
          onClick={openDrawer}
          className="inline-flex items-center justify-center min-h-10 px-4 rounded-full bg-forest text-cream text-[13px] font-semibold hover:bg-forest-deep"
        >
          Switch wallet
        </button>
        {pathname?.startsWith("/app/settings") ? null : (
          <Link
            href="/app/settings"
            className="inline-flex items-center justify-center min-h-10 px-3 rounded-full border border-forest/15 bg-cream text-[13px] font-semibold text-forest hover:border-forest/30"
          >
            Settings
          </Link>
        )}
      </div>
    </div>
  );
}
