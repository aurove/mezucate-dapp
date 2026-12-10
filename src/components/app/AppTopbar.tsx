"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { isAddress } from "viem";
import { shortAddress } from "@/lib/web3/format";
import { navItemForPath } from "./nav";
import { UserChip } from "./UserChip";

type AppTopbarProps = {
  actionHref?: string;
  actionLabel?: string;
};

export function AppTopbar({
  actionHref = "/app/campaigns/new",
  actionLabel = "New campaign",
}: AppTopbarProps) {
  const pathname = usePathname();
  const item = navItemForPath(pathname);

  const isNewCampaign = pathname === "/app/campaigns/new";
  const detailMatch = pathname.match(/^\/app\/campaigns\/([^/]+)$/);
  const detailId = detailMatch?.[1] ?? null;
  const isCampaignDetail = Boolean(detailId && isAddress(detailId));

  const eyebrow = isNewCampaign
    ? "Campaigns · Create"
    : isCampaignDetail
      ? "Campaigns · Detail"
      : item.eyebrow;
  const title = isNewCampaign
    ? "New campaign"
    : isCampaignDetail && detailId
      ? shortAddress(detailId)
      : item.title;
  const showNew =
    !isNewCampaign &&
    !isCampaignDetail &&
    (item.key === "campaigns" || item.key === "discover");

  return (
    <header className="flex min-w-0 items-center justify-between gap-4 min-h-[72px] px-4 sm:px-6 py-4">
      <div className="min-w-0 flex-1 overflow-hidden">
        <p className="mono-label text-tan m-0 mb-1 truncate">{eyebrow}</p>
        <h1 className="m-0 text-2xl font-bold tracking-tight text-forest truncate">
          {title}
        </h1>
      </div>
      <div className="flex items-center gap-2 sm:gap-3 shrink-0">
        {showNew ? (
          <Link
            href={actionHref}
            className="hidden sm:inline-flex items-center justify-center min-h-11 px-4 rounded-full bg-forest text-cream text-[13px] font-semibold hover:bg-forest-deep"
          >
            {actionLabel}
          </Link>
        ) : null}
        <UserChip />
      </div>
    </header>
  );
}
