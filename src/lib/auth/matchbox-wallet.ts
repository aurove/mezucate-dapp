"use client";

import { useMemo } from "react";
import { useAccount } from "wagmi";
import { addressesMatch } from "@/lib/web3/format";
import { useAuth } from "./provider";

/**
 * Matchbox stays optional. Once linked with a wallet claim, the connected
 * wagmi wallet must equal that Matchbox-linked address before signing or txs.
 */
export type MatchboxWalletGate = {
  loading: boolean;
  /** Matchbox session present with a wallet claim. */
  matchboxLinked: boolean;
  matchboxWallet: string | null;
  connectedAddress: `0x${string}` | undefined;
  isConnected: boolean;
  /** Linked Matchbox wallet differs from the connected signing wallet. */
  isMismatch: boolean;
  /** Actions may proceed under the Matchbox wallet policy. */
  allowsActions: boolean;
};

export function useMatchboxWalletGate(): MatchboxWalletGate {
  const { user, authenticated, loading } = useAuth();
  const { address, isConnected } = useAccount();

  return useMemo(() => {
    const matchboxWallet = authenticated
      ? (user?.walletAddress ?? null)
      : null;
    const matchboxLinked = Boolean(matchboxWallet);
    const isMismatch =
      matchboxLinked &&
      isConnected &&
      Boolean(address) &&
      !addressesMatch(address, matchboxWallet);

    return {
      loading,
      matchboxLinked,
      matchboxWallet,
      connectedAddress: address,
      isConnected,
      isMismatch,
      allowsActions: !isMismatch,
    };
  }, [address, authenticated, isConnected, loading, user?.walletAddress]);
}

export function matchboxMismatchNotifyBody(matchboxWallet: string) {
  return `Your connected wallet must match the Matchbox-linked wallet (${matchboxWallet}). Switch wallet or unlink Matchbox in Settings.`;
}
