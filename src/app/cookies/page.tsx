import type { Metadata } from "next";
import { LegalDocument } from "@/components/legal/LegalDocument";
import { Markdown } from "@/components/legal/Markdown";
import { cookiePolicyMd } from "@/content/legal.generated";
import { siteConfig } from "@/lib/site";

export const metadata: Metadata = {
  title: "Cookie Policy",
  description: `The cookies and browser storage ${siteConfig.name} uses, and how to control analytics.`,
  alternates: { canonical: "/cookies" },
};

export default function CookiesPage() {
  return (
    <LegalDocument title="Cookie Policy">
      <Markdown source={cookiePolicyMd} />
    </LegalDocument>
  );
}
