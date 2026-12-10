"use client";

import { useEffect, useRef } from "react";
import { useQueryClient } from "@tanstack/react-query";
import { usePublicClient } from "wagmi";
import { syncRegisteredEvents } from "@/lib/index/client";
import { getAppChain } from "@/lib/web3/chains";

/**
 * Background sync: browser scans Mezo RPC for registered events and POSTs
 * decoded rows into the shared Postgres index (auth model #1).
 * Contiguous cursors mean a warm session mostly no-ops.
 */
export function EventIndexSync() {
  const appChain = getAppChain();
  const publicClient = usePublicClient({ chainId: appChain.id });
  const queryClient = useQueryClient();
  const running = useRef(false);

  useEffect(() => {
    if (!publicClient) return;

    let cancelled = false;

    const run = async () => {
      if (running.current || cancelled) return;
      running.current = true;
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

    void run();
    const onFocus = () => void run();
    window.addEventListener("focus", onFocus);
    return () => {
      cancelled = true;
      window.removeEventListener("focus", onFocus);
    };
  }, [appChain.id, publicClient, queryClient]);

  return null;
}
