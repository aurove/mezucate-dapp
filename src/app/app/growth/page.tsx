import type { Metadata } from "next";
import { GrowthDashboard } from "@/components/app/growth/GrowthDashboard";

export const metadata: Metadata = {
  title: "Growth Campaign",
};

export default function GrowthPage() {
  return <GrowthDashboard />;
}
