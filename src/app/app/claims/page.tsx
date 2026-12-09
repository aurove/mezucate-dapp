import type { Metadata } from "next";
import { ClaimsList } from "@/components/app/claims/ClaimsList";

export const metadata: Metadata = {
  title: "Claims",
};

export default function ClaimsPage() {
  return <ClaimsList />;
}
