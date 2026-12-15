import "server-only";

import type { Metadata } from "next";
import { getAddress, isAddress } from "viem";
import { isDatabaseConfigured } from "@/lib/db";
import { getId20Markets } from "@/lib/markets/id20";
import { absoluteUrl, siteConfig } from "@/lib/site";
import { getCampaignMetaPreferAppChain } from "@/lib/storage/campaigns";
import { shortAddress } from "@/lib/web3/format";

export type CampaignPageKind = "detail" | "claim";

function truncateDescription(text: string, max = 160): string {
  const cleaned = text.replace(/\s+/g, " ").trim();
  if (cleaned.length <= max) return cleaned;
  return `${cleaned.slice(0, max - 1).trimEnd()}…`;
}

function marketLabelFor(key: string | null | undefined): string | null {
  if (!key) return null;
  const market = getId20Markets().find((m) => m.key === key);
  return market?.label ?? key;
}

/** Build unique metadata from resolved campaign fields (pure; used by SEO + tests). */
export function buildCampaignPageMetadata(input: {
  address: `0x${string}`;
  kind?: CampaignPageKind;
  name?: string | null;
  description?: string | null;
  marketKey?: string | null;
}): Metadata {
  const kind = input.kind ?? "detail";
  const checksum = getAddress(input.address);
  const path =
    kind === "claim"
      ? `/app/campaigns/${checksum}/claim`
      : `/app/campaigns/${checksum}`;
  const url = absoluteUrl(path);
  const short = shortAddress(checksum);
  const name = input.name?.trim() || null;
  const description = input.description?.trim() || null;
  const marketLabel = marketLabelFor(input.marketKey);

  const title =
    kind === "claim"
      ? name
        ? `Claim · ${name}`
        : `Claim ${short}`
      : (name ?? `Campaign ${short}`);

  const fallbackDesc = name
    ? `${name} — yield-funded community campaign on Mezucate${
        marketLabel ? ` (${marketLabel})` : ""
      }.`
    : `Yield-funded community campaign ${short} on Mezucate.`;

  const desc = truncateDescription(description || fallbackDesc);
  const socialTitle = `${title} · ${siteConfig.name}`;

  return {
    title,
    description: desc,
    alternates: { canonical: path },
    openGraph: {
      type: "website",
      url,
      title: socialTitle,
      description: desc,
      siteName: siteConfig.name,
      locale: siteConfig.locale,
    },
    twitter: {
      card: "summary_large_image",
      title: socialTitle,
      description: desc,
      ...(siteConfig.twitterHandle
        ? { creator: siteConfig.twitterHandle, site: siteConfig.twitterHandle }
        : {}),
    },
  };
}

/**
 * Unique document + social metadata for a campaign detail or claim page.
 * Uses off-chain campaign name/description when present.
 * Preview image comes from colocated `opengraph-image.tsx` (omit `images` here).
 */
export async function campaignPageMetadata(
  id: string,
  kind: CampaignPageKind = "detail",
): Promise<Metadata> {
  if (!isAddress(id)) {
    return { title: kind === "claim" ? "Claim" : "Campaign" };
  }

  const checksum = getAddress(id);
  let name: string | null = null;
  let description: string | null = null;
  let marketKey: string | null = null;

  if (isDatabaseConfigured()) {
    try {
      const meta = await getCampaignMetaPreferAppChain(checksum);
      if (meta) {
        name = meta.name.trim() || null;
        description = meta.description.trim() || null;
        marketKey = meta.marketKey;
      }
    } catch {
      /* address fallback below */
    }
  }

  return buildCampaignPageMetadata({
    address: checksum,
    kind,
    name,
    description,
    marketKey,
  });
}
