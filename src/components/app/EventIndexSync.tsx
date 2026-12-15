"use client";

import { useEffect, useRef } from "react";
import { useQueryClient } from "@tanstack/react-query";
import { usePublicClient } from "wagmi";
import { syncRegisteredEvents } from "@/lib/index/client";
import { getAppChain } from "@/lib/web3/chains";

/** Minimum time between full tipward syncs (mount / focus / interval). */
const SYNC_MIN_INTERVAL_MS = 60_000;

const lastSyncAtByChain = new Map<number, number>();

/**
 * Background sync: browser scans Mezo RPC for registered events and POSTs
 * decoded rows into the shared Postgres index (auth model #1).
 * Contiguous cursors mean a warm session mostly no-ops.
 *
 * Throttled to once per minute per chain so navigating app pages does not
 * re-hammer /api/index/cursors and Mezo RPC.
 */
export function EventIndexSync() {
  const appChain = getAppChain();
  const publicClient = usePublicClient({ chainId: appChain.id });
  const queryClient = useQueryClient();
  const running = useRef(false);

  useEffect(() => {
    if (!publicClient) return;

    let cancelled = false;

    const run = async (reason: "mount" | "focus" | "interval") => {
      if (running.current || cancelled) return;
      const now = Date.now();
      const last = lastSyncAtByChain.get(appChain.id) ?? 0;
      if (reason !== "mount" && now - last < SYNC_MIN_INTERVAL_MS) return;
      // Mount still respects a short cool-down across remounts / soft nav.
      if (reason === "mount" && now - last < SYNC_MIN_INTERVAL_MS) return;

      running.current = true;
      lastSyncAtByChain.set(appChain.id, now);
      try {
        const result = await syncRegisteredEvents({
          publicClient,
          chainId: appChain.id,
        });
        if (cancelled || !result.configured) return;
        const inserted = result.synced.reduce((n, s) => n + s.inserted, 0);
        if (inserted > 0) {
          await queryClient.invalidateQueries({
            predicate: (q) => {
              const key = q.queryKey[0];
              return (
                key === "campaigns-created-by" ||
                key === "campaigns-created-by-funds" ||
                key === "campaigns-discover" ||
                key === "campaigns-discover-funds" ||
                key === "campaigns-sponsored-by" ||
                key === "campaigns-claims" ||
                key === "campaign-detail"
              );
            },
          });
        }
      } catch (error) {
        if (process.env.NODE_ENV !== "production") {
          console.warn("[event-index] sync failed", error);
        }
      } finally {
        running.current = false;
      }
    };

    void run("mount");
    const onFocus = () => void run("focus");
    window.addEventListener("focus", onFocus);
    const intervalId = window.setInterval(
      () => void run("interval"),
      SYNC_MIN_INTERVAL_MS,
    );
    return () => {
      cancelled = true;
      window.removeEventListener("focus", onFocus);
      window.clearInterval(intervalId);
    };
  }, [appChain.id, publicClient, queryClient]);

  return null;
}
