export const siteConfig = {
  name: "Mezucate",
  tagline: "Turn yield into verified creator content",
  description:
    "Launch perpetual UGC campaigns across TikTok, X, YouTube, and Reels—funded by DeFi yield, without spending down your treasury. Keep 100% of principal withdrawable while verified creator content earns rewards.",
  url: "https://mezucate.me",
  locale: "en_US",
  twitterHandle: "@Mezucate",
  /** Google Search Console HTML-tag verification token (public by design). */
  googleSiteVerification: "UteaC2uxje4YxtkABSz3RfCRqgq0WECse2rInWYJduE",
  /** GA4 web data stream for https://mezucate.me (public by design). */
  gaMeasurementId:
    process.env.NEXT_PUBLIC_GA_MEASUREMENT_ID?.trim() || "G-EMMXRLC1KN",
  keywords: [
    "Mezucate",
    "UGC",
    "creator marketing",
    "Web3",
    "fintech",
    "TikTok",
    "YouTube Shorts",
    "Reels",
    "Mezo",
    "Bitcoin",
    "BTC",
    "MEZO",
    "yield",
    "zero-burn marketing",
    "Aurove",
    "Id20",
    "MUSD",
    "DeFi",
    "campaigns",
  ],
} as const;

export const absoluteUrl = (path = "/") =>
  new URL(path, siteConfig.url).toString();
