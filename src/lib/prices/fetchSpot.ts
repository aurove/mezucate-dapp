import { getBlockchainISOString } from "@/lib/web3/blockchain-time";
import type { SpotPrices } from "./types";

const VEZO_PRICES_URL = "https://www.vezo.exchange/api/prices";
const COINGECKO_URL =
  "https://api.coingecko.com/api/v3/simple/price?ids=bitcoin,mezo,mezo-usd&vs_currencies=usd";
const MEZO_API_BASE =
  process.env.MEZO_API_BASE_URL?.trim() || "https://api.mezo.org";

function parsePositive(value: unknown): number | null {
  const n = typeof value === "number" ? value : Number(value);
  if (!Number.isFinite(n) || n <= 0) return null;
  return n;
}

async function fetchJson(url: string, init?: RequestInit): Promise<unknown> {
  const response = await fetch(url, {
    cache: "no-store",
    ...init,
    headers: {
      accept: "application/json",
      ...(init?.headers ?? {}),
    },
  });
  if (!response.ok) {
    throw new Error(`HTTP ${response.status} from ${url}`);
  }
  return response.json();
}

type UnderlyingSpots = {
  btcUsd: number | null;
  mezoUsd: number | null;
  musdUsd: number | null;
  source: string;
};

async function fetchUnderlyingFromVezo(): Promise<UnderlyingSpots> {
  const data = (await fetchJson(VEZO_PRICES_URL, {
    cache: "no-store",
  })) as {
    bitcoin?: { usd?: number };
    mezo?: { usd?: number };
    "mezo-usd"?: { usd?: number };
    source?: string;
  };
  return {
    btcUsd: parsePositive(data.bitcoin?.usd),
    mezoUsd: parsePositive(data.mezo?.usd),
    musdUsd: parsePositive(data["mezo-usd"]?.usd) ?? 1,
    source: data.source ? `vezo.exchange (${data.source})` : "vezo.exchange",
  };
}

async function fetchUnderlyingFromCoingecko(): Promise<UnderlyingSpots> {
  const data = (await fetchJson(COINGECKO_URL, {
    cache: "no-store",
  })) as {
    bitcoin?: { usd?: number };
    mezo?: { usd?: number };
    "mezo-usd"?: { usd?: number };
  };
  return {
    btcUsd: parsePositive(data.bitcoin?.usd),
    mezoUsd: parsePositive(data.mezo?.usd),
    musdUsd: parsePositive(data["mezo-usd"]?.usd) ?? 1,
    source: "coingecko",
  };
}

async function fetchUnderlying(): Promise<UnderlyingSpots> {
  try {
    return await fetchUnderlyingFromVezo();
  } catch {
    return fetchUnderlyingFromCoingecko();
  }
}

type MezoToken = {
  address?: unknown;
  symbol?: unknown;
  price?: unknown;
};

type MezoPool = {
  token0?: MezoToken;
  token1?: MezoToken;
};

function pickMezoPrice(tokens: readonly MezoToken[], symbol: string): number | null {
  for (const token of tokens) {
    if (
      typeof token.symbol !== "string" ||
      token.symbol.toLowerCase() !== symbol.toLowerCase()
    ) {
      continue;
    }
    const price = parsePositive(token.price);
    if (price != null) return price;
  }
  return null;
}

async function fetchMezoId20Spots(): Promise<{
  avBTCmUsd: number | null;
  avMEZOmUsd: number | null;
  source: string | null;
}> {
  try {
    const [tokensBody, poolsBody] = await Promise.all([
      fetchJson(`${MEZO_API_BASE}/tokens`, {
        headers: {
          origin: "https://mezo.org",
          referer: "https://mezo.org/earn/pools",
        },
      }) as Promise<{ success?: boolean; data?: MezoToken[] }>,
      fetchJson(`${MEZO_API_BASE}/pools?filter=none`, {
        headers: {
          origin: "https://mezo.org",
          referer: "https://mezo.org/earn/pools",
        },
      }) as Promise<{ success?: boolean; data?: MezoPool[] }>,
    ]);

    const poolTokens: MezoToken[] = [];
    if (poolsBody?.success && Array.isArray(poolsBody.data)) {
      for (const pool of poolsBody.data) {
        if (pool.token0) poolTokens.push(pool.token0);
        if (pool.token1) poolTokens.push(pool.token1);
      }
    }
    const tokens = [
      ...(tokensBody?.success && Array.isArray(tokensBody.data)
        ? tokensBody.data
        : []),
      ...poolTokens,
    ];

    return {
      avBTCmUsd: pickMezoPrice(tokens, "avBTCm"),
      avMEZOmUsd: pickMezoPrice(tokens, "avMEZOm"),
      source: "mezo-api",
    };
  } catch {
    return { avBTCmUsd: null, avMEZOmUsd: null, source: null };
  }
}

const SPOT_CACHE_TTL_MS = 30_000;
let spotCache: { at: number; value: SpotPrices } | null = null;
let spotInflight: Promise<SpotPrices> | null = null;

async function fetchSpotPricesUncached(): Promise<SpotPrices> {
  const [underlying, mezo] = await Promise.all([
    fetchUnderlying(),
    fetchMezoId20Spots(),
  ]);

  const avBTCmUsd = mezo.avBTCmUsd ?? underlying.btcUsd;
  const avMEZOmUsd = mezo.avMEZOmUsd ?? underlying.mezoUsd;

  const sources = [underlying.source];
  if (mezo.source && (mezo.avBTCmUsd != null || mezo.avMEZOmUsd != null)) {
    sources.push(mezo.source);
  }

  return {
    btcUsd: underlying.btcUsd,
    mezoUsd: underlying.mezoUsd,
    musdUsd: underlying.musdUsd,
    avBTCmUsd,
    avMEZOmUsd,
    source: sources.join("+"),
    fetchedAt: await getBlockchainISOString(),
  };
}

/**
 * Spot USD prices for Id20 display.
 * avBTCm / avMEZOm prefer Mezo pool spots; fall back to BTC / MEZO underlyings
 * (same convention as Aurove grow inventory reports).
 *
 * Process-local 30s cache + single-flight: CDN already caches the route, but
 * local / cold isolates still paid ~665 ms per upstream refresh without this.
 */
export async function fetchSpotPrices(): Promise<SpotPrices> {
  const now = Date.now();
  if (spotCache && now - spotCache.at < SPOT_CACHE_TTL_MS) {
    return spotCache.value;
  }
  if (spotInflight) return spotInflight;

  spotInflight = fetchSpotPricesUncached()
    .then((value) => {
      spotCache = { at: Date.now(), value };
      return value;
    })
    .finally(() => {
      spotInflight = null;
    });

  return spotInflight;
}
