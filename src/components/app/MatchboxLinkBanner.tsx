"use client";

import Link from "next/link";
import { useEffect, useState } from "react";
import { usePathname } from "next/navigation";
import { useAuth } from "@/lib/auth/provider";

const DISMISS_KEY = "mz:matchbox-link-banner-dismissed";

/**
 * Soft prompt: wallet-first app; Matchbox link is optional in Settings.
 */
export function MatchboxLinkBanner() {
  const pathname = usePathname();
  const { authenticated, loading, configured, matchboxProofGate } = useAuth();
  const [dismissed, setDismissed] = useState(true);

  useEffect(() => {
    try {
      setDismissed(window.localStorage.getItem(DISMISS_KEY) === "1");
    } catch {
      setDismissed(false);
    }
  }, []);

  if (loading || !matchboxProofGate || authenticated || !configured || dismissed) {
    return null;
  }
  if (pathname?.startsWith("/app/settings")) return null;

  return (
    <div
      role="status"
      className="mb-4 rounded-2xl border border-forest/12 bg-white px-4 py-3 flex flex-col sm:flex-row sm:items-center gap-3"
    >
      <p className="m-0 flex-1 text-sm text-forest leading-relaxed">
        Link Matchbox in Settings to store your Discord ID and Mezo Discord join
        date. Proof submission needs Mezo Discord membership of at least 30 days.
      </p>
      <div className="flex items-center gap-2 shrink-0">
        <Link
          href="/app/settings"
          className="inline-flex items-center justify-center min-h-10 px-4 rounded-full bg-forest text-cream text-[13px] font-semibold hover:bg-forest-deep"
        >
          Open Settings
        </Link>
        <button
          type="button"
          className="inline-flex items-center justify-center min-h-10 px-3 rounded-full border border-forest/15 bg-cream text-[13px] font-semibold text-mute hover:text-forest"
          onClick={() => {
            try {
              window.localStorage.setItem(DISMISS_KEY, "1");
            } catch {
              /* ignore */
            }
            setDismissed(true);
          }}
        >
          Not now
        </button>
      </div>
    </div>
  );
}
