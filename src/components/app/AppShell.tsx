"use client";

import type { ReactNode } from "react";
import { AppSidebar } from "./AppSidebar";
import { AppTabBar } from "./AppTabBar";
import { AppTopbar } from "./AppTopbar";
import { UserDrawer } from "./UserDrawer";
import { UserDrawerProvider } from "./UserDrawerContext";

export function AppShell({ children }: { children: ReactNode }) {
  return (
    <UserDrawerProvider>
      <div className="flex min-h-dvh bg-cream text-forest">
        <AppSidebar />
        <div className="flex min-w-0 flex-1 flex-col bg-[radial-gradient(ellipse_50%_40%_at_80%_0%,color-mix(in_srgb,var(--sage)_18%,transparent),transparent_70%),var(--cream)]">
          <AppTopbar />
          <main className="flex-1 px-4 sm:px-6 pb-[calc(6.5rem+env(safe-area-inset-bottom,0px))] md:pb-8">
            {children}
          </main>
        </div>
        <AppTabBar />
        <UserDrawer />
      </div>
    </UserDrawerProvider>
  );
}
