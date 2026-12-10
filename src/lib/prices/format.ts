import { formatUnits } from "viem";
import { formatId20Amount } from "@/lib/campaigns/format";
import type { SpotMarketKey, SpotPrices } from "./types";

export function priceUsdForMarket(
  marketKey: string | null | undefined,
  prices: SpotPrices | null | undefined,
): number | null {
  if (!prices || !marketKey) return null;
  if (marketKey === "avBTCm") return prices.avBTCmUsd;
  if (marketKey === "avMEZOm") return prices.avMEZOmUsd;
  if (marketKey === "MUSD") return prices.musdUsd;
  return null;
}

export function amountToUsd(
  amount: bigint,
  decimals: number,
  priceUsd: number | null | undefined,
): number | null {
  if (priceUsd == null || !(priceUsd > 0) || decimals < 0) return null;
  const human = Number(formatUnits(amount, decimals));
  if (!Number.isFinite(human)) return null;
  const value = human * priceUsd;
  return Number.isFinite(value) ? value : null;
}

export function valueCampaignAmountUsd(
  amount: bigint,
  marketKey: string | null | undefined,
  prices: SpotPrices | null | undefined,
  decimals = 18,
): number | null {
  return amountToUsd(amount, decimals, priceUsdForMarket(marketKey, prices));
}

/** Sum USD across heterogeneous Id20 markets. */
export function sumAmountUsd(
  items: ReadonlyArray<{
    amount: bigint;
    marketKey: string | null | undefined;
    decimals?: number;
  }>,
  prices: SpotPrices | null | undefined,
): number | null {
  if (!prices) return null;
  let total = 0;
  let any = false;
  for (const item of items) {
    const usd = valueCampaignAmountUsd(
      item.amount,
      item.marketKey,
      prices,
      item.decimals ?? 18,
    );
    if (usd == null) continue;
    total += usd;
    any = true;
  }
  return any ? total : null;
}

export function formatUsd(value: number | null | undefined, digits = 2): string {
  if (value == null || !Number.isFinite(value)) return "—";
  const abs = Math.abs(value);
  if (abs > 0 && abs < 0.01) {
    return `$${value.toLocaleString("en-US", {
      minimumFractionDigits: 2,
      maximumFractionDigits: 4,
    })}`;
  }
  return `$${value.toLocaleString("en-US", {
    minimumFractionDigits: digits,
    maximumFractionDigits: digits,
  })}`;
}

export function formatTokenSecondary(
  amount: bigint,
  decimals = 18,
  symbol?: string | null,
): string {
  const token = formatId20Amount(amount, decimals);
  const sym = symbol?.trim();
  return sym ? `${token} ${sym}` : token;
}

export function isSpotMarketKey(value: string | null | undefined): value is SpotMarketKey {
  return value === "avBTCm" || value === "avMEZOm";
}
