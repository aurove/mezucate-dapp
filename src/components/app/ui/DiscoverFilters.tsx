"use client";

import { useMemo, useState } from "react";
import {
  DISCOVER_FILTERS,
  MOCK_CAMPAIGNS,
  type Campaign,
} from "@/lib/app/mock-data";
import { CampaignCard } from "./CampaignCard";

function filterCampaigns(
  campaigns: Campaign[],
  query: string,
  chip: string,
): Campaign[] {
  const q = query.trim().toLowerCase();
  return campaigns.filter((c) => {
    const matchesQuery =
      !q ||
      c.title.toLowerCase().includes(q) ||
      c.body.toLowerCase().includes(q);
    if (!matchesQuery) return false;
    if (chip === "Live") return c.status !== "Closed";
    if (chip === "Ending soon") return c.status === "Ending";
    if (chip === "New") return c.status === "New";
    if (chip === "High pool") {
      const n = Number.parseFloat(c.yieldLabel);
      return Number.isFinite(n) && n >= 20;
    }
    return true;
  });
}

export function DiscoverFilters() {
  const [query, setQuery] = useState("");
  const [chip, setChip] = useState<string>(DISCOVER_FILTERS[0]);

  const results = useMemo(
    () => filterCampaigns(MOCK_CAMPAIGNS, query, chip),
    [query, chip],
  );

  return (
    <div className="flex flex-col gap-5">
      <div className="flex flex-wrap gap-2 items-center">
        <input
          type="search"
          value={query}
          onChange={(e) => setQuery(e.target.value)}
          placeholder="Search campaigns or dApps"
          className="flex-1 min-w-[180px] min-h-11 px-4 rounded-full border border-forest/12 bg-white text-sm text-forest placeholder:text-mute outline-none focus:border-forest/30"
        />
        {DISCOVER_FILTERS.map((label) => {
          const on = chip === label;
          return (
            <button
              key={label}
              type="button"
              data-on={on ? "true" : "false"}
              onClick={() => setChip(label)}
              className={[
                "inline-flex items-center min-h-[34px] px-3.5 rounded-full border text-xs font-semibold transition-colors",
                on
                  ? "bg-forest text-cream border-transparent"
                  : "bg-white text-mute border-forest/12 hover:border-forest/25 hover:text-forest",
              ].join(" ")}
            >
              {label}
            </button>
          );
        })}
      </div>

      {results.length === 0 ? (
        <p className="m-0 text-sm text-mute">No campaigns match that filter.</p>
      ) : (
        <section className="grid grid-cols-1 md:grid-cols-2 gap-4">
          {results.map((campaign) => (
            <CampaignCard key={campaign.id} campaign={campaign} />
          ))}
        </section>
      )}
    </div>
  );
}
