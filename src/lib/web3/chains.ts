import { defineChain, type Chain } from "viem";

export const MULTICALL3_ADDRESS =
  "0xcA11bde05977b3631167028862bE2a173976CA11" as const;

function mezoTestnetRpc() {
  return (
    process.env.NEXT_PUBLIC_MEZO_TESTNET_RPC_HTTP?.trim() ||
    "https://rpc.test.mezo.org"
  );
}

function mezoMainnetRpc() {
  return (
    process.env.NEXT_PUBLIC_MEZO_MAINNET_RPC_HTTP?.trim() ||
    "https://rpc-internal.mezo.org"
  );
}

export const mezoTestnetChain: Chain = defineChain({
  id: Number(process.env.NEXT_PUBLIC_MEZO_TESTNET_CHAIN_ID || 31611),
  name: "Mezo Testnet",
  nativeCurrency: { decimals: 18, name: "BTC", symbol: "BTC" },
  rpcUrls: { default: { http: [mezoTestnetRpc()] } },
  blockExplorers: {
    default: {
      name: "Mezo Testnet Explorer",
      url:
        process.env.NEXT_PUBLIC_MEZO_TESTNET_EXPLORER ||
        "https://explorer.test.mezo.org",
    },
  },
  testnet: true,
  contracts: {
    multicall3: { address: MULTICALL3_ADDRESS, blockCreated: 0 },
  },
});

export const mezoMainnetChain: Chain = defineChain({
  id: Number(process.env.NEXT_PUBLIC_MEZO_MAINNET_CHAIN_ID || 31612),
  name: "Mezo Mainnet",
  nativeCurrency: { decimals: 18, name: "BTC", symbol: "BTC" },
  rpcUrls: { default: { http: [mezoMainnetRpc()] } },
  blockExplorers: {
    default: {
      name: "Mezo Explorer",
      url:
        process.env.NEXT_PUBLIC_MEZO_MAINNET_EXPLORER ||
        "https://explorer.mezo.org",
    },
  },
  testnet: false,
  contracts: {
    multicall3: { address: MULTICALL3_ADDRESS, blockCreated: 0 },
  },
});

export type AppChainEnv = "mainnet" | "testnet";

export function resolveAppChainEnv(): AppChainEnv {
  const raw = (
    process.env.NEXT_PUBLIC_MEZO_ENV ||
    process.env.NEXT_PUBLIC_APP_CHAIN ||
    "mainnet"
  )
    .trim()
    .toLowerCase();
  return raw === "testnet" || raw === "matsnet" ? "testnet" : "mainnet";
}

export function getAppChain(env = resolveAppChainEnv()): Chain {
  return env === "testnet" ? mezoTestnetChain : mezoMainnetChain;
}

export const supportedChains = [mezoMainnetChain, mezoTestnetChain] as const;
