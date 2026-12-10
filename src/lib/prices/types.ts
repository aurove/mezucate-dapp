export type SpotMarketKey = "avBTCm" | "avMEZOm";

export type SpotPrices = {
  btcUsd: number | null;
  mezoUsd: number | null;
  musdUsd: number | null;
  /** Prefer Mezo pool spot when present; else BTC/USD. */
  avBTCmUsd: number | null;
  /** Prefer Mezo pool spot when present; else MEZO/USD. */
  avMEZOmUsd: number | null;
  source: string;
  fetchedAt: string;
};
