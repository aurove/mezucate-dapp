import type { MetadataRoute } from "next";
import { siteConfig } from "@/lib/site";

// Fixed dates: update when the page content meaningfully changes.
const LAST_MODIFIED = {
  home: new Date("2026-12-12"),
  legal: new Date("2026-12-12"),
};

export default function sitemap(): MetadataRoute.Sitemap {
  return [
    {
      url: siteConfig.url,
      lastModified: LAST_MODIFIED.home,
      changeFrequency: "weekly",
      priority: 1,
    },
    {
      url: `${siteConfig.url}/privacy`,
      lastModified: LAST_MODIFIED.legal,
      changeFrequency: "yearly",
      priority: 0.3,
    },
    {
      url: `${siteConfig.url}/cookies`,
      lastModified: LAST_MODIFIED.legal,
      changeFrequency: "yearly",
      priority: 0.3,
    },
  ];
}
