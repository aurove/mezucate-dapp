"use client";

import type { ClaimItem } from "@/lib/app/mock-data";
import { useUserDrawer } from "../UserDrawerContext";

export function ClaimRow({ claim }: { claim: ClaimItem }) {
  const { openDrawer } = useUserDrawer();

  return (
    <div className="grid grid-cols-1 sm:grid-cols-[1fr_auto_auto] gap-3 sm:gap-4 items-center px-5 py-4 border-b border-forest/10 last:border-b-0 bg-white">
      <div className="min-w-0">
        <p className="m-0 text-sm font-bold text-forest">{claim.title}</p>
        <p className="m-0 mt-1 text-xs text-mute">{claim.sub}</p>
      </div>
      <div className="font-mono text-[13px] font-medium text-forest whitespace-nowrap">
        {claim.amount}
      </div>
      {claim.status === "ready" ? (
        <button
          type="button"
          onClick={openDrawer}
          className="inline-flex items-center justify-center min-h-11 px-4 rounded-full bg-forest text-cream text-[13px] font-semibold hover:bg-forest-deep"
          title="Connect Matchbox + wallet to claim on-chain"
        >
          Claim
        </button>
      ) : (
        <span className="text-xs font-semibold text-mute">—</span>
      )}
    </div>
  );
}
