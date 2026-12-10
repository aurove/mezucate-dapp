"use client";

import {
  formatTokenSecondary,
  formatUsd,
  useSpotPrices,
  valueCampaignAmountUsd,
} from "@/lib/prices";

type Layout = "stack" | "inline" | "stat";

export function UsdAmount({
  amount,
  marketKey,
  decimals = 18,
  symbol,
  layout = "stack",
  className = "",
}: {
  amount: bigint;
  marketKey: string | null | undefined;
  decimals?: number;
  symbol?: string | null;
  layout?: Layout;
  className?: string;
}) {
  const { data: prices, isLoading } = useSpotPrices();
  const usd = valueCampaignAmountUsd(amount, marketKey, prices, decimals);
  const primary = isLoading && usd == null ? "…" : formatUsd(usd);
  const secondary = formatTokenSecondary(amount, decimals, symbol);

  if (layout === "inline") {
    return (
      <span className={["inline-flex flex-wrap items-baseline gap-x-1.5 gap-y-0.5", className].join(" ")}>
        <span className="font-semibold text-forest">{primary}</span>
        <span className="font-mono text-[11px] text-mute">{secondary}</span>
      </span>
    );
  }

  if (layout === "stat") {
    return (
      <span className={["flex flex-col gap-1", className].join(" ")}>
        <span className="text-2xl font-bold tracking-tight text-forest break-words [overflow-wrap:anywhere]">
          {primary}
        </span>
        <span className="font-mono text-xs text-mute break-words [overflow-wrap:anywhere]">
          {secondary}
        </span>
      </span>
    );
  }

  return (
    <span className={["flex flex-col gap-0.5 min-w-0", className].join(" ")}>
      <span className="font-semibold text-forest break-words [overflow-wrap:anywhere]">
        {primary}
      </span>
      <span className="font-mono text-[11px] text-mute break-words [overflow-wrap:anywhere]">
        {secondary}
      </span>
    </span>
  );
}

/** Format a pre-summed USD total with optional muted meta line. */
export function UsdTotal({
  value,
  loading = false,
  className = "",
}: {
  value: number | null;
  loading?: boolean;
  className?: string;
}) {
  const primary = loading && value == null ? "…" : formatUsd(value);
  return (
    <span
      className={[
        "text-2xl font-bold tracking-tight text-forest break-words [overflow-wrap:anywhere]",
        className,
      ].join(" ")}
    >
      {primary}
    </span>
  );
}
