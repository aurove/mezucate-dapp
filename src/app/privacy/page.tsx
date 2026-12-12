import type { Metadata } from "next";
import { LegalDocument } from "@/components/legal/LegalDocument";
import { Markdown } from "@/components/legal/Markdown";
import { privacyPolicyMd } from "@/content/legal.generated";
import { siteConfig } from "@/lib/site";

export const metadata: Metadata = {
  title: "Privacy Policy",
  description: `How ${siteConfig.name} collects, uses and protects personal data, including wallet addresses, analytics and optional Matchbox account linking.`,
  alternates: { canonical: "/privacy" },
};

export default function PrivacyPage() {
  return (
    <LegalDocument title="Privacy Policy">
      <Markdown source={privacyPolicyMd} />
    </LegalDocument>
  );
}
