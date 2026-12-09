"use client";

import { http, createConfig, createStorage, cookieStorage } from "wagmi";
import { injected, walletConnect } from "wagmi/connectors";
import { supportedChains } from "./chains";

const walletConnectProjectId =
  process.env.NEXT_PUBLIC_WALLETCONNECT_PROJECT_ID?.trim() || "";

export const hasWalletConnect = Boolean(walletConnectProjectId);

const connectors = [
  injected({
    shimDisconnect: true,
    unstable_shimAsyncInject: 2_000,
  }),
  ...(walletConnectProjectId
    ? [
        walletConnect({
          projectId: walletConnectProjectId,
          showQrModal: true,
          metadata: {
            name: "Mezucate",
            description: "Turn yield into attention",
            url:
              process.env.NEXT_PUBLIC_APP_URL?.trim() ||
              "https://mezucate.vercel.app",
            icons: ["https://mezucate.vercel.app/brand/logo.png"],
          },
        }),
      ]
    : []),
];

export const wagmiConfig = createConfig({
  chains: supportedChains,
  // Mixed connector factories disagree on StorageItemMap keys under strict TS;
  // runtime shape is correct for wagmi 2.19.
  connectors: connectors as Parameters<typeof createConfig>[0]["connectors"],
  transports: {
    [supportedChains[0].id]: http(supportedChains[0].rpcUrls.default.http[0]),
    [supportedChains[1].id]: http(supportedChains[1].rpcUrls.default.http[0]),
  },
  multiInjectedProviderDiscovery: true,
  ssr: true,
  storage: createStorage({
    storage: cookieStorage,
  }),
});
