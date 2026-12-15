import type { NextConfig } from "next";

const CANONICAL_ORIGIN = "https://mezucate.me";

/** Hosts that permanently redirect to mezucate.me (path + query preserved). */
const LEGACY_HOSTS = ["mezucate.vercel.app", "www.mezucate.me"] as const;

const nextConfig: NextConfig = {
  /* config options here */
  cacheComponents: true,
  partialPrefetching: true,
  turbopack: {
    rules: {
      "*.css": {
        loaders: ["@tailwindcss/turbopack"],
        as: "*.css",
      },
    },
    // Optional peers pulled by the wagmi connectors barrel (Base Account / CDP).
    // Stub so lazy WalletConnect import analysis does not fail the build (#25).
    resolveAlias: {
      "@x402/evm/upto/client": "./src/lib/web3/empty-module.ts",
      "@x402/evm/exact/client": "./src/lib/web3/empty-module.ts",
      "@x402/svm/exact/client": "./src/lib/web3/empty-module.ts",
      "@x402/core/client": "./src/lib/web3/empty-module.ts",
    },
  },
  async redirects() {
    return LEGACY_HOSTS.map((host) => ({
      source: "/:path*",
      has: [{ type: "host" as const, value: host }],
      destination: `${CANONICAL_ORIGIN}/:path*`,
      permanent: true,
    }));
  },
};

export default nextConfig;
