import {
  Compass,
  HandCoins,
  Megaphone,
  Settings,
  TrendingUp,
  type LucideIcon,
} from "lucide-react";

export type AppNavKey =
  | "campaigns"
  | "discover"
  | "growth"
  | "claims"
  | "settings";

export type AppNavItem = {
  key: AppNavKey;
  href: string;
  label: string;
  icon: LucideIcon;
  eyebrow: string;
  title: string;
};

export const APP_NAV: AppNavItem[] = [
  {
    key: "campaigns",
    href: "/app/campaigns",
    label: "Campaigns",
    icon: Megaphone,
    eyebrow: "App · Your campaigns",
    title: "Campaigns",
  },
  {
    key: "discover",
    href: "/app/discover",
    label: "Explore",
    icon: Compass,
    eyebrow: "App · Live briefs",
    title: "Explore",
  },
  {
    key: "growth",
    href: "/app/growth",
    label: "Growth",
    icon: TrendingUp,
    eyebrow: "App · Special campaign",
    title: "Growth Campaign",
  },
  {
    key: "claims",
    href: "/app/claims",
    label: "Cash out",
    icon: HandCoins,
    eyebrow: "App · Rewards",
    title: "Cash out",
  },
  {
    key: "settings",
    href: "/app/settings",
    label: "Settings",
    icon: Settings,
    eyebrow: "App · Account",
    title: "Settings",
  },
];

export function navItemForPath(pathname: string): AppNavItem {
  const match = APP_NAV.find(
    (item) => pathname === item.href || pathname.startsWith(`${item.href}/`),
  );
  return match ?? APP_NAV[0];
}
