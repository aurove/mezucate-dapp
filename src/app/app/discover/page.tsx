import type { Metadata } from "next";
import { DiscoverFilters } from "@/components/app/ui/DiscoverFilters";
import { loadDiscoverSeed } from "@/lib/campaigns/discover-seed";

export const metadata: Metadata = {
  title: "Discover",
};

export default async function DiscoverPage() {
  const initialSeed = await loadDiscoverSeed();
  return <DiscoverFilters initialSeed={initialSeed} />;
}
