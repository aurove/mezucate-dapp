import "server-only";

/**
 * Server-only Matchbox Discord proof gate.
 * Off unless `MATCHBOX_PROOF_GATE` is `1` / `true` / `on` / `yes`.
 * Do not use a `NEXT_PUBLIC_` name — the client must not read this env.
 */
export function isMatchboxProofGateEnabled(
  raw: string | undefined = process.env.MATCHBOX_PROOF_GATE,
): boolean {
  const value = raw?.trim().toLowerCase();
  return value === "1" || value === "true" || value === "on" || value === "yes";
}
