"use client";

import { useSyncExternalStore } from "react";
import {
  getBrowserBlockchainTime,
  subscribeBlockchainTime,
} from "./blockchain-time";

function serverSnapshot() {
  return null;
}

export function useBlockchainTimeMs(): number | null {
  return useSyncExternalStore(
    subscribeBlockchainTime,
    () => getBrowserBlockchainTime()?.timestampMs ?? null,
    serverSnapshot,
  );
}
