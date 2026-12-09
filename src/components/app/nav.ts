export type AppNavKey = "campaigns" | "discover" | "claims" | "settings";

export type AppNavItem = {
  key: AppNavKey;
  href: string;
  label: string;
  icon: string;
  eyebrow: string;
  title: string;
};

export const APP_NAV: AppNavItem[] = [
  {
    key: "campaigns",
    href: "/app/campaigns",
    label: "Campaigns",
    icon: "◎",
    eyebrow: "App",
    title: "Campaigns",
  },
  {
    key: "discover",
    href: "/app/discover",
    label: "Discover",
    icon: "✧",
    eyebrow: "App",
    title: "Discover",
  },
  {
    key: "claims",
    href: "/app/claims",
    label: "Claims",
    icon: "↓",
    eyebrow: "App",
    title: "Claims",
  },
  {
    key: "settings",
    href: "/app/settings",
    label: "Settings",
    icon: "⚙",
    eyebrow: "App",
    title: "Settings",
  },
];

export function navItemForPath(pathname: string): AppNavItem {
  const match = APP_NAV.find(
    (item) => pathname === item.href || pathname.startsWith(`${item.href}/`),
  );
  return match ?? APP_NAV[0];
}
