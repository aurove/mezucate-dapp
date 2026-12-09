import type { Metadata } from "next";
import { AppPagePlaceholder } from "@/components/app/AppPagePlaceholder";

export const metadata: Metadata = {
  title: "Discover",
};

export default function DiscoverPage() {
  return (
    <AppPagePlaceholder
      title="Discover campaigns"
      lede="Browse live Mezucate campaigns across Mezo. Filters and cards will land on this shell."
    />
  );
}
