import type { NextConfig } from "next";

const CANONICAL_ORIGIN = "https://mezucate.me";

/**
 * Hosts that permanently redirect to mezucate.me (path + query preserved).
 * Re-enable `mezucate.vercel.app` here after Cloudflare NS for mezucate.me
 * are active and https://mezucate.me serves the app (avoids redirecting the
 * live alias to an unresolved apex).
 */
const LEGACY_HOSTS = ["www.mezucate.me"] as const;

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
