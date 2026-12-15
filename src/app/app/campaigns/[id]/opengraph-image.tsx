import { readFile } from "node:fs/promises";
import { join } from "node:path";
import { ImageResponse } from "next/og";
import { getCampaignOgPreview } from "@/lib/campaigns/og-preview";
import { Brand, OG, OG_SIZE, Pill, clip } from "@/lib/og";
import { siteConfig } from "@/lib/site";

export const size = OG_SIZE;
export const contentType = "image/png";
export const alt = "Mezucate campaign";

/** Mirror the page segment so Cache Components has at least one static param. */
export function generateStaticParams() {
  return [{ id: "0x8BF74846525C053489E21BF8E93787aD7f8f3179" }];
}

async function siteWidePng(): Promise<Response> {
  const png = await readFile(join(process.cwd(), "src/app/opengraph-image.png"));
  return new Response(png, {
    headers: {
      "Content-Type": "image/png",
      "Cache-Control": "public, max-age=300, s-maxage=300",
    },
  });
}

export default async function Image({
  params,
}: {
  params: Promise<{ id: string }>;
}) {
  const { id } = await params;
  const preview = await getCampaignOgPreview(id).catch(() => null);

  // Unknown / invalid address → site-wide brand card (issue acceptance).
  if (!preview || !preview.hasMeta) {
    return siteWidePng();
  }

  const title = clip(preview.title, 110);
  const long = title.length > 70;
  const seats =
    preview.maxRecipients != null && preview.maxRecipients > 0
      ? `Up to ${preview.maxRecipients} contributors per allocation`
      : "Yield-funded community campaign";

  return new ImageResponse(
    (
      <div
        style={{
          width: "100%",
          height: "100%",
          display: "flex",
          flexDirection: "column",
          justifyContent: "space-between",
          background: OG.bg,
          padding: 64,
        }}
      >
        <div
          style={{
            display: "flex",
            alignItems: "center",
            justifyContent: "space-between",
          }}
        >
          <Brand />
          <div style={{ display: "flex", gap: 12 }}>
            {preview.marketLabel ? (
              <Pill accent>{clip(preview.marketLabel, 36)}</Pill>
            ) : null}
            <Pill>Campaign</Pill>
          </div>
        </div>

        <div
          style={{
            display: "flex",
            fontSize: long ? 48 : 60,
            fontWeight: 700,
            color: OG.ink,
            letterSpacing: -2,
            lineHeight: 1.12,
            maxWidth: 1040,
          }}
        >
          {title}
        </div>

        <div
          style={{
            display: "flex",
            alignItems: "flex-end",
            justifyContent: "space-between",
          }}
        >
          <div
            style={{
              display: "flex",
              flexDirection: "column",
              gap: 8,
              maxWidth: 720,
            }}
          >
            <div style={{ display: "flex", fontSize: 28, color: OG.muted }}>
              {seats}
            </div>
            <div
              style={{
                display: "flex",
                fontSize: 24,
                color: OG.muted,
                letterSpacing: 0.5,
              }}
            >
              Keep principal · grow attention
            </div>
          </div>
          <div
            style={{
              display: "flex",
              fontSize: 28,
              fontWeight: 600,
              color: OG.ink,
            }}
          >
            {new URL(siteConfig.url).host}
          </div>
        </div>
      </div>
    ),
    { ...size },
  );
}
