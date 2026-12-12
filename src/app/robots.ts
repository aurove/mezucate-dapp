import type { MetadataRoute } from "next";
import { siteConfig } from "@/lib/site";

export default function robots(): MetadataRoute.Robots {
  return {
    rules: {
      userAgent: "*",
      allow: "/",
      // API responses and referral redirects are not search content.
      disallow: ["/api/", "/r/"],
    },
    sitemap: `${siteConfig.url}/sitemap.xml`,
  };
}
