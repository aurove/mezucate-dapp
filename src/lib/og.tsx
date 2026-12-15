import "server-only";

import { readFileSync } from "node:fs";
import { join } from "node:path";

/** Shared bits for link-card images (`opengraph-image` routes). Tasked-style. */
export const OG_SIZE = { width: 1200, height: 630 } as const;

/** Mezucate cream / forest / sage / tan for Satori cards. */
export const OG = {
  bg: "#F2EEE4",
  surface: "#FCF8ED",
  border: "rgba(36,60,53,0.14)",
  ink: "#243C35",
  muted: "#6C7B51",
  accent: "#BF9B69",
  sage: "#ADC482",
} as const;

let logo: string | null | undefined;

/** Brand mark as a data URI (Satori cannot fetch relative URLs). */
export function logoDataUri(): string | null {
  if (logo !== undefined) return logo;
  try {
    logo = `data:image/png;base64,${readFileSync(
      join(process.cwd(), "public", "brand", "logo.png"),
    ).toString("base64")}`;
  } catch {
    logo = null;
  }
  return logo;
}

export function Brand() {
  const src = logoDataUri();
  return (
    <div style={{ display: "flex", alignItems: "center", gap: 16 }}>
      {src ? (
        // eslint-disable-next-line @next/next/no-img-element -- Satori img
        <img
          src={src}
          width={56}
          height={56}
          alt=""
          style={{ borderRadius: 14 }}
        />
      ) : null}
      <div
        style={{
          fontSize: 38,
          fontWeight: 700,
          color: OG.ink,
          letterSpacing: -1,
        }}
      >
        Mezucate
      </div>
    </div>
  );
}

export function Pill({
  children,
  accent = false,
}: {
  children: React.ReactNode;
  accent?: boolean;
}) {
  return (
    <div
      style={{
        display: "flex",
        padding: "8px 20px",
        borderRadius: 999,
        fontSize: 26,
        fontWeight: 600,
        color: accent ? OG.ink : OG.muted,
        border: `2px solid ${accent ? OG.sage : OG.border}`,
        background: accent ? "rgba(173,196,130,0.35)" : OG.surface,
      }}
    >
      {children}
    </div>
  );
}

export function clip(text: string, max: number): string {
  const cleaned = text.replace(/\s+/g, " ").trim();
  if (cleaned.length <= max) return cleaned;
  return `${cleaned.slice(0, max - 1).trimEnd()}…`;
}
