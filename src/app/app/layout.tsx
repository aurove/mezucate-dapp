import type { ReactNode } from "react";
import { AppShell } from "@/components/app/AppShell";
import { Web3Provider } from "@/lib/web3/provider";

export default function AppLayout({ children }: { children: ReactNode }) {
  return (
    <Web3Provider>
      <AppShell>{children}</AppShell>
    </Web3Provider>
  );
}
