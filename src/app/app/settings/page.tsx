import type { Metadata } from "next";
import { SettingsPanels } from "@/components/app/ui/SettingsPanels";

export const metadata: Metadata = {
  title: "Settings",
};

export default function SettingsPage() {
  return <SettingsPanels />;
}
