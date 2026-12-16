"use client";

import dynamic from "next/dynamic";
import { Suspense, type ReactNode } from "react";
import { LegalLinks } from "@/components/legal/LegalLinks";
import { AppSidebar } from "./AppSidebar";
import { AppTabBar } from "./AppTabBar";
import { AppTopbar } from "./AppTopbar";
import { ReferralCapture } from "./growth/ReferralCapture";
import { EventIndexSync } from "./EventIndexSync";
import { MatchboxLinkBanner } from "./MatchboxLinkBanner";
import { UserDrawerProvider } from "./UserDrawerContext";

/** Client-only: keeps WalletConnect lazy-import off the SSR graph (#25 / preview build). */
const UserDrawer = dynamic(
  () => import("./UserDrawer").then((m) => m.UserDrawer),
  { ssr: false },
);

function ShellFallback() {
  return (
    <div className="flex min-h-dvh bg-cream text-forest" aria-hidden>
      <div className="hidden md:block w-[248px] border-r border-forest/10 bg-cream-2" />
      <div className="flex-1 px-6 py-6">
        <div className="h-8 w-40 rounded bg-forest/10 mb-6" />
        <div className="h-40 rounded-2xl border border-dashed border-forest/15" />
      </div>
    </div>
  );
}

function AppShellFrame({ children }: { children: ReactNode }) {
  return (
    <UserDrawerProvider>
      <div className="flex min-h-dvh bg-cream text-forest">
        <AppSidebar />
        <div className="flex min-w-0 flex-1 flex-col bg-[radial-gradient(ellipse_50%_40%_at_80%_0%,color-mix(in_srgb,var(--sage)_18%,transparent),transparent_70%),var(--cream)]">
          <AppTopbar />
          <main className="min-w-0 flex-1 overflow-x-hidden px-4 sm:px-6 pb-[calc(6.5rem+env(safe-area-inset-bottom,0px))] md:pb-8 flex flex-col">
            <MatchboxLinkBanner />
            <Suspense fallback={null}>
              <ReferralCapture />
            </Suspense>
            {/* Reserve vertical space so lists/forms loading in do not shove the footer. */}
            <div className="min-w-0 flex-1 min-h-[min(70vh,36rem)]">{children}</div>
            <footer className="mt-10 shrink-0 border-t border-forest/10 pt-4 text-[12px] text-mute">
              <LegalLinks />
            </footer>
          </main>
        </div>
        <AppTabBar />
        <UserDrawer />
        <EventIndexSync />
      </div>
    </UserDrawerProvider>
  );
}

export function AppShell({ children }: { children: ReactNode }) {
  return (
    <Suspense fallback={<ShellFallback />}>
      <AppShellFrame>{children}</AppShellFrame>
    </Suspense>
  );
}
