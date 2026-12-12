"use client";

import { useMatchboxWalletGate } from "@/lib/auth/matchbox-wallet";
import { useAuth } from "@/lib/auth/provider";
import { shortAddress } from "@/lib/web3/format";
import { ChevronDown } from "lucide-react";
import { useAccount } from "wagmi";
import { useUserDrawer } from "./UserDrawerContext";

export function UserChip() {
  const { user, authenticated, loading } = useAuth();
  const { address, isConnected } = useAccount();
  const { isMismatch, matchboxWallet } = useMatchboxWalletGate();
  const { open, openDrawer, toggleDrawer } = useUserDrawer();

  const displayAddress = isConnected && address ? address : matchboxWallet;
  const networkLabel = isMismatch
    ? "Wallet mismatch"
    : user?.walletNetwork === "mezo-testnet"
      ? "Mezo testnet"
      : user?.walletNetwork === "mezo"
        ? "Mezo"
        : isConnected
          ? "Wallet"
          : "Guest";

  const initials = displayAddress
    ? displayAddress.slice(2, 4).toUpperCase()
    : authenticated
      ? "ID"
      : "?";

  if (loading) {
    return (
      <div
        className="inline-flex items-center gap-2.5 min-h-11 pl-1.5 pr-2.5 rounded-full border border-forest/10 bg-white opacity-60"
        aria-hidden
      >
        <span className="size-8 rounded-full bg-sage/40" />
        <span className="hidden sm:block w-16 h-3 rounded bg-forest/10" />
      </div>
    );
  }

  return (
    <button
      type="button"
      aria-haspopup="dialog"
      aria-expanded={open}
      aria-controls="user-drawer"
      onClick={() => (open ? toggleDrawer() : openDrawer())}
      className={[
        "inline-flex items-center gap-2.5 min-h-11 pl-1.5 pr-2.5 rounded-full border bg-white text-forest shadow-[0_1px_0_rgba(36,60,53,0.04)] hover:border-forest/25 transition-colors",
        isMismatch ? "border-tan/60" : "border-forest/12",
      ].join(" ")}
    >
      <span
        className={[
          "grid place-items-center size-8 rounded-full font-mono text-[11px] font-medium",
          isMismatch
            ? "bg-tan/45 text-forest-deep"
            : "bg-sage/55 text-forest-deep",
        ].join(" ")}
        aria-hidden
      >
        {initials}
      </span>
      <span className="hidden sm:flex flex-col items-start gap-px text-left min-w-0">
        <span className="font-mono text-xs font-medium tracking-wide text-forest truncate max-w-[9rem]">
          {displayAddress ? shortAddress(displayAddress) : "Account"}
        </span>
        <span
          className={[
            "text-[11px] font-semibold",
            isMismatch ? "text-tan" : "text-mute",
          ].join(" ")}
        >
          {isConnected
            ? networkLabel
            : authenticated
              ? "Matchbox linked"
              : "Connect wallet"}
        </span>
      </span>
      <ChevronDown className="size-4 text-mute" aria-hidden />
    </button>
  );
}
