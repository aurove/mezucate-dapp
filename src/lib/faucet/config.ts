import "server-only";

import { getAppChain, mezoTestnetChain } from "@/lib/web3/chains";

export const FAUCET_DRIP_BTC = "0.001";
export const FAUCET_COOLDOWN_MS = 24 * 60 * 60 * 1000;

export function faucetPrivateKey(): `0x${string}` | null {
  const raw = process.env.FAUCET_PRIVATE_KEY?.trim();
  if (!raw) return null;
  const key = raw.startsWith("0x") ? raw : `0x${raw}`;
  if (!/^0x[0-9a-fA-F]{64}$/.test(key)) return null;
  return key as `0x${string}`;
}

export function isFaucetEnabled(): boolean {
  return (
    getAppChain().id === mezoTestnetChain.id && Boolean(faucetPrivateKey())
  );
}
