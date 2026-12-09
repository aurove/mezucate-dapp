import type { Metadata } from "next";
import { AppPagePlaceholder } from "@/components/app/AppPagePlaceholder";

export const metadata: Metadata = {
  title: "Claims",
};

export default function ClaimsPage() {
  return (
    <AppPagePlaceholder
      title="Claims"
      lede="Claim allocated Id20 yield as a recipient. Connect Matchbox and your signing wallet from the account drawer."
    />
  );
}
