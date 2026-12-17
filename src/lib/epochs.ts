/** Matches Id20 RewardsBook `EPOCH_DURATION = 1 weeks`. */
export const EPOCH_DURATION_SECONDS = 7 * 24 * 60 * 60;

/** Same formula as RewardsBook `_currentEpoch`: `block.timestamp / 1 weeks`. */
export function currentEpoch(
  unixSeconds = Math.floor(Date.now() / 1000),
): number {
  return Math.floor(unixSeconds / EPOCH_DURATION_SECONDS);
}

/**
 * Proof week whose submitters are eligible for creator allocation **this**
 * week. Product rule: proofs submitted in epoch N are rewarded in epoch N+1,
 * so the allocate UI reads `currentEpoch() - 1`.
 *
 * Returns `null` when there is no prior week yet (epoch 0).
 */
export function allocationProofEpoch(
  unixSeconds = Math.floor(Date.now() / 1000),
): number | null {
  const current = currentEpoch(unixSeconds);
  return current > 0 ? current - 1 : null;
}

export function epochStartUnix(epoch: number): number {
  return epoch * EPOCH_DURATION_SECONDS;
}

export function epochEndUnix(epoch: number): number {
  return (epoch + 1) * EPOCH_DURATION_SECONDS;
}

export function formatEpochWindow(epoch: number): string {
  const start = new Date(epochStartUnix(epoch) * 1000);
  const end = new Date(epochEndUnix(epoch) * 1000);
  const fmt = (d: Date) =>
    d.toLocaleString(undefined, {
      month: "short",
      day: "numeric",
      hour: "2-digit",
      minute: "2-digit",
      timeZone: "UTC",
      timeZoneName: "short",
    });
  return `${fmt(start)} → ${fmt(end)}`;
}
