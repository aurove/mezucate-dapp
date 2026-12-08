import { ImageResponse } from "next/og";
import { readFile } from "node:fs/promises";
import { join } from "node:path";

export const alt = "Mezucate — Turn yield into attention";
export const size = { width: 1200, height: 630 };
export const contentType = "image/png";

async function loadLogo() {
  try {
    const data = await readFile(
      join(process.cwd(), "public/brand/logo-wordmark.png"),
    );
    return `data:image/png;base64,${data.toString("base64")}`;
  } catch {
    return null;
  }
}

export default async function OpenGraphImage() {
  const logo = await loadLogo();

  return new ImageResponse(
    (
      <div
        style={{
          width: "100%",
          height: "100%",
          display: "flex",
          flexDirection: "column",
          justifyContent: "space-between",
          padding: "56px 64px",
          background: "#F2EEE4",
          backgroundImage:
            "radial-gradient(ellipse 55% 50% at 85% 15%, rgba(173,196,130,0.45), transparent 60%), radial-gradient(ellipse 45% 40% at 10% 90%, rgba(191,155,105,0.28), transparent 55%)",
          color: "#243C35",
          fontFamily: "system-ui, sans-serif",
        }}
      >
        <div style={{ display: "flex", alignItems: "center", gap: 16 }}>
          {logo ? (
            // eslint-disable-next-line @next/next/no-img-element
            <img src={logo} height={44} alt="Mezucate" />
          ) : (
            <div
              style={{
                fontSize: 28,
                fontWeight: 700,
                letterSpacing: "-0.03em",
              }}
            >
              Mezucate
            </div>
          )}
          <div
            style={{
              marginLeft: "auto",
              fontSize: 18,
              color: "#BF9B69",
              letterSpacing: "0.12em",
              textTransform: "uppercase",
              fontWeight: 600,
            }}
          >
            Mezo · yield-funded marketing
          </div>
        </div>

        <div style={{ display: "flex", flexDirection: "column", gap: 20 }}>
          <div
            style={{
              fontSize: 72,
              fontWeight: 700,
              letterSpacing: "-0.045em",
              lineHeight: 1.02,
              maxWidth: 900,
            }}
          >
            Turn yield into{" "}
            <span style={{ color: "#6C7B51" }}>attention</span>
          </div>
          <div
            style={{
              fontSize: 28,
              color: "#5F6B64",
              lineHeight: 1.4,
              maxWidth: 780,
              fontWeight: 500,
            }}
          >
            Community marketing for Mezo dApps — funded by yield, not by
            burning principal.
          </div>
        </div>

        <div
          style={{
            display: "flex",
            justifyContent: "space-between",
            alignItems: "flex-end",
            fontSize: 20,
            color: "#5F6B64",
          }}
        >
          <div style={{ display: "flex", gap: 24 }}>
            <span>Keep principal</span>
            <span>·</span>
            <span>Fund campaigns</span>
            <span>·</span>
            <span>Reward contributors</span>
          </div>
          <div style={{ color: "#243C35", fontWeight: 600 }}>
            mezucate.vercel.app
          </div>
        </div>
      </div>
    ),
    { ...size },
  );
}
