"use client";

import { wagmiConfig, hasWalletConnect } from "./wagmi";

const WC_PROJECT_ID =
  process.env.NEXT_PUBLIC_WALLETCONNECT_PROJECT_ID?.trim() || "";

let loading: Promise<void> | null = null;
let loaded = false;

type WalletConnectFactory = typeof import("wagmi/connectors").walletConnect;

async function loadWalletConnectFactory(): Promise<WalletConnectFactory> {
  // Prefer the single-file entry so analysis does not walk the full
  // `@wagmi/connectors` barrel (Base Account → optional @x402). Falls back to
  // the barrel when the deep path is blocked by package exports.
  try {
    const deep = "@wagmi/connectors/dist/esm/walletConnect.js";
    const mod = (await import(
      /* webpackIgnore: true */
      deep
    )) as { walletConnect: WalletConnectFactory };
    return mod.walletConnect;
  } catch {
    const { walletConnect } = await import("wagmi/connectors");
    return walletConnect;
  }
}

/**
 * Dynamically import and register the WalletConnect connector the first time
 * the connect drawer needs it. Keeps Reown/WC out of the initial app JS.
 */
export async function ensureWalletConnectConnector(): Promise<void> {
  if (!hasWalletConnect || !WC_PROJECT_ID || loaded) return;
  if (loading) return loading;

  loading = (async () => {
    const already = wagmiConfig.connectors.some((c) => c.id === "walletConnect");
    if (already) {
      loaded = true;
      return;
    }

    const walletConnect = await loadWalletConnectFactory();
    const connectorFn = walletConnect({
      projectId: WC_PROJECT_ID,
      showQrModal: true,
      metadata: {
        name: "Mezucate",
        description: "Turn yield into verified creator content",
        url:
          process.env.NEXT_PUBLIC_APP_URL?.trim() || "https://mezucate.me",
        icons: ["https://mezucate.me/brand/logo.png"],
      },
    });

    const connector = wagmiConfig._internal.connectors.setup(connectorFn);
    wagmiConfig._internal.connectors.setState((current) => {
      if (current.some((c) => c.id === "walletConnect")) return current;
      return [...current, connector];
    });
    loaded = true;
  })().finally(() => {
    loading = null;
  });

  return loading;
}
