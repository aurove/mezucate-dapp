import { privateKeyToAccount } from "viem/accounts";
import { mezoTestnetChain } from "./chains";

export const BURNER_STORAGE_KEY = "burnerWallet.pk";

export type LocalBurnerWallet = {
  id: "creator" | "donor" | "recipient";
  label: string;
  hint: string;
  address: `0x${string}`;
  privateKey: `0x${string}`;
};

/**
 * Standard Anvil accounts 1–3, funded on the local Matsnet fork.
 * Account 0 stays the Hardhat deployer.
 */
const LOCAL_BURNER_KEYS = [
  {
    id: "creator",
    label: "Creator",
    hint: "Launch and publish rewards",
    privateKey:
      "0x59c6995e998f97a5a0044966f0945389dc9e86dae88c7a8412f4603b6b78690d",
  },
  {
    id: "donor",
    label: "Donor",
    hint: "Deposit and donate",
    privateKey:
      "0x5de4111afa1a4b94908f83103eb1f1706367c2e68ca870fc3fb9a804cdab365a",
  },
  {
    id: "recipient",
    label: "Recipient",
    hint: "Prove and claim",
    privateKey:
      "0x7c852118294e51e653712a81e05800f419141751be58f605c371e15141b007a6",
  },
] as const;

export const LOCAL_BURNER_WALLETS: readonly LocalBurnerWallet[] =
  LOCAL_BURNER_KEYS.map((wallet) => ({
    ...wallet,
    address: privateKeyToAccount(wallet.privateKey).address,
  }));

export function isLocalTestnetRpc(
  rpc = mezoTestnetChain.rpcUrls.default.http[0] ?? "",
): boolean {
  try {
    const host = new URL(rpc).hostname;
    return host === "127.0.0.1" || host === "localhost";
  } catch {
    return false;
  }
}

export function findLocalBurnerByAddress(
  address: string | null | undefined,
): LocalBurnerWallet | undefined {
  if (!address) return undefined;
  const needle = address.toLowerCase();
  return LOCAL_BURNER_WALLETS.find(
    (wallet) => wallet.address.toLowerCase() === needle,
  );
}

export function readBurnerPrivateKey(): string | null {
  if (typeof window === "undefined") return null;
  const raw = window.localStorage.getItem(BURNER_STORAGE_KEY)?.replaceAll('"', "");
  if (!raw) return null;
  return raw.startsWith("0x") ? raw : `0x${raw}`;
}

export function writeBurnerPrivateKey(privateKey: string) {
  window.localStorage.setItem(BURNER_STORAGE_KEY, privateKey);
}

export function clearBurnerPrivateKey() {
  window.localStorage.removeItem(BURNER_STORAGE_KEY);
}
