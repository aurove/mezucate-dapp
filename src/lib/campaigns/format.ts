import { formatUnits, parseUnits } from "viem";

/** Compact Id20 amount for list/stat UI. */
export function formatId20Amount(
  value: bigint,
  decimals = 18,
  digits = 4,
): string {
  const asNumber = Number(formatUnits(value, decimals));
  if (!Number.isFinite(asNumber)) return formatUnits(value, decimals);
  if (asNumber === 0) return "0";
  if (Math.abs(asNumber) >= 1000) {
    return asNumber.toLocaleString(undefined, { maximumFractionDigits: 2 });
  }
  if (Math.abs(asNumber) >= 1) {
    return asNumber.toLocaleString(undefined, {
      maximumFractionDigits: digits,
    });
  }
  return asNumber.toLocaleString(undefined, {
    maximumSignificantDigits: 4,
  });
}

export function parseId20Amount(
  value: string,
  decimals = 18,
): bigint | null {
  const trimmed = value.trim();
  if (!trimmed) return null;
  try {
    return parseUnits(trimmed, decimals);
  } catch {
    return null;
  }
}

export function campaignDisplayName(input: {
  address: string;
  metaName?: string | null;
}): string {
  const name = input.metaName?.trim();
  if (name) return name;
  return `Campaign ${input.address.slice(0, 6)}…${input.address.slice(-4)}`;
}
