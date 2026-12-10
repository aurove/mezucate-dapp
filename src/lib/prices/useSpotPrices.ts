"use client";

import { useQuery } from "@tanstack/react-query";
import type { SpotPrices } from "./types";

async function loadSpotPrices(): Promise<SpotPrices> {
  const res = await fetch("/api/prices", { cache: "no-store" });
  if (!res.ok) {
    throw new Error(`Failed to load prices (${res.status})`);
  }
  return (await res.json()) as SpotPrices;
}

export function useSpotPrices() {
  return useQuery({
    queryKey: ["spot-prices"],
    queryFn: loadSpotPrices,
    staleTime: 30_000,
    refetchInterval: 60_000,
    refetchOnWindowFocus: true,
  });
}
