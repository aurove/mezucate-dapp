import type { Metadata } from "next";
import { AppPagePlaceholder } from "@/components/app/AppPagePlaceholder";

export const metadata: Metadata = {
  title: "Settings",
};

export default function SettingsPage() {
  return (
    <AppPagePlaceholder
      title="Settings"
      lede="Account preferences and network defaults. Use the account chip (top right) for Matchbox session and wallet connection."
    />
  );
}
