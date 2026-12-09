import type { Metadata } from "next";
import { DiscoverFilters } from "@/components/app/ui/DiscoverFilters";

export const metadata: Metadata = {
  title: "Discover",
};

export default function DiscoverPage() {
  return <DiscoverFilters />;
}
