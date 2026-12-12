export const siteConfig = {
  name: "Mezucate",
  tagline: "Turn yield into attention",
  description:
    "A community-powered marketing platform where Mezo dApps get people talking. Campaigns are funded by yield from BTC and MEZO Earn positions — keep your principal, grow the ecosystem.",
  url: "https://mezucate.vercel.app",
  locale: "en_US",
  twitterHandle: "", // add @handle when ready
  /** Google Search Console HTML-tag verification token (public by design). */
  googleSiteVerification: "UteaC2uxje4YxtkABSz3RfCRqgq0WECse2rInWYJduE",
  /** GA4 web data stream for https://mezucate.vercel.app (public by design). */
  gaMeasurementId:
    process.env.NEXT_PUBLIC_GA_MEASUREMENT_ID?.trim() || "G-EMMXRLC1KN",
  keywords: [
    "Mezucate",
    "Mezo",
    "Bitcoin",
    "BTC",
    "MEZO",
    "yield",
    "marketing",
    "community rewards",
    "Aurove",
    "Id20",
    "MUSD",
    "DeFi",
    "campaigns",
  ],
} as const;

export const absoluteUrl = (path = "/") =>
  new URL(path, siteConfig.url).toString();
