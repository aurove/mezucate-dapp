"use client";

import { burner } from "burner-connector";
import { http, createConfig, createStorage, cookieStorage } from "wagmi";
import { injected } from "wagmi/connectors";
import {
  getAppChain,
  mezoMainnetChain,
  mezoTestnetChain,
  resolveAppChainEnv,
  supportedChains,
} from "./chains";

const walletConnectProjectId =
  process.env.NEXT_PUBLIC_WALLETCONNECT_PROJECT_ID?.trim() || "";

export const hasWalletConnect = Boolean(walletConnectProjectId);

const appEnv = resolveAppChainEnv();
const appChain = getAppChain(appEnv);
// Testnet helper only — never on Vercel Production.
// Use NEXT_PUBLIC_VERCEL_ENV so the client bundle sees it (plain VERCEL_ENV does not).
const vercelEnv =
  process.env.NEXT_PUBLIC_VERCEL_ENV?.trim() ||
  process.env.VERCEL_ENV?.trim() ||
  "";
export const showBurner = appEnv === "testnet" && vercelEnv !== "production";

// WalletConnect is registered lazily via ensureWalletConnectConnector when the
// connect drawer opens — keeps Reown/WC out of the initial app JS (#25).
const connectors = [
  ...(showBurner
    ? [
        burner({
          rpcUrls: {
            [mezoTestnetChain.id]: mezoTestnetChain.rpcUrls.default.http[0],
            [mezoMainnetChain.id]: mezoMainnetChain.rpcUrls.default.http[0],
          },
        }),
      ]
    : []),
  injected({
    shimDisconnect: true,
    unstable_shimAsyncInject: 2_000,
  }),
];

// Prefer the configured app chain first so connectors default there.
const orderedChains =
  appChain.id === mezoTestnetChain.id
    ? ([mezoTestnetChain, mezoMainnetChain] as const)
    : supportedChains;

export const wagmiConfig = createConfig({
  chains: orderedChains,
  connectors: connectors as Parameters<typeof createConfig>[0]["connectors"],
  transports: {
    [mezoMainnetChain.id]: http(mezoMainnetChain.rpcUrls.default.http[0]),
    [mezoTestnetChain.id]: http(mezoTestnetChain.rpcUrls.default.http[0]),
  },
  multiInjectedProviderDiscovery: true,
  ssr: true,
  storage: createStorage({
    storage: cookieStorage,
  }),
});
