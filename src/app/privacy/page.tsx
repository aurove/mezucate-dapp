import type { Metadata } from "next";
import Image from "next/image";
import Link from "next/link";
import { siteConfig } from "@/lib/site";

export const metadata: Metadata = {
  title: "Privacy",
  description: `How ${siteConfig.name} handles account data when you sign in with Matchbox.`,
  alternates: { canonical: "/privacy" },
};

export default function PrivacyPage() {
  return (
    <div className="min-h-full flex flex-col">
      <header className="px-5 md:px-14 py-5 border-b border-forest/8">
        <Link href="/" aria-label="Mezucate home">
          <Image
            src="/brand/logo-wordmark.png"
            alt="Mezucate"
            width={160}
            height={40}
            className="h-8 w-auto"
            priority
          />
        </Link>
      </header>

      <main className="flex-1 mx-auto w-full max-w-2xl px-5 md:px-8 py-12 md:py-16">
        <p className="mono-label text-tan mb-3">Legal</p>
        <h1 className="m-0 mb-6 text-3xl md:text-4xl font-bold tracking-tight">
          Privacy policy
        </h1>
        <p className="m-0 mb-8 text-mute text-sm leading-relaxed">
          Last updated: 8 December 2026. This page describes what{" "}
          {siteConfig.name} stores when you use Sign in with Matchbox. Add this
          URL in your Matchbox app Settings before requesting Discord scopes.
        </p>

        <div className="space-y-8 text-[15px] leading-relaxed text-forest">
          <section>
            <h2 className="m-0 mb-2 text-lg font-bold">Who we are</h2>
            <p className="m-0 text-mute">
              {siteConfig.name} is a community marketing product on Mezo,
              operated in connection with Aurove. Contact: via the Mezo /
              Aurove channels linked from the product.
            </p>
          </section>

          <section>
            <h2 className="m-0 mb-2 text-lg font-bold">Optional Matchbox link</h2>
            <p className="m-0 mb-3 text-mute">
              Using Mezucate does not require Matchbox. When you choose{" "}
              <strong className="text-forest">Link Matchbox</strong> in
              Settings, authentication is provided by{" "}
              <a
                href="https://id.matchbox.markets"
                className="text-forest underline underline-offset-2"
              >
                Matchbox ID
              </a>
              . After you approve this app, we receive an OpenID Connect ID
              token and may call Matchbox userinfo. We request:
            </p>
            <ul className="m-0 pl-5 text-mute list-disc space-y-1">
              <li>
                <strong className="text-forest">Wallet</strong> —{" "}
                <code className="text-[13px]">wallet_address</code> and network
                (Mezo mainnet or testnet).
              </li>
              <li>
                <strong className="text-forest">Discord ID</strong> —{" "}
                <code className="text-[13px]">discord_id</code> when you grant{" "}
                <code className="text-[13px]">discord:id</code>.
              </li>
              <li>
                <strong className="text-forest">Mezo Discord join date</strong>{" "}
                — <code className="text-[13px]">discord_joined_at</code> when
                you grant <code className="text-[13px]">discord:membership</code>
                .
              </li>
              <li>
                A pairwise <code className="text-[13px]">sub</code> that is
                unique to this Matchbox app and environment (not shared across
                apps).
              </li>
            </ul>
          </section>

          <section>
            <h2 className="m-0 mb-2 text-lg font-bold">How we store it</h2>
            <p className="m-0 text-mute">
              After you link Matchbox, we store wallet address, Discord ID, and
              Mezo Discord join date (when granted) in our database, keyed by
              wallet address. We also keep a sealed session cookie on your
              device (HTTP-only, encrypted) with profile claims plus Matchbox
              access and refresh tokens. Refresh tokens last up to 30 days and
              rotate on use. We do not sell this data. Server logs may briefly
              include error codes from failed link attempts.
            </p>
          </section>

          <section>
            <h2 className="m-0 mb-2 text-lg font-bold">Your controls</h2>
            <p className="m-0 text-mute">
              Use <strong className="text-forest">Unlink Matchbox</strong> in
              Settings to clear the local session and revoke the Matchbox
              refresh token when possible. You can also revoke this app from
              your Matchbox account. Unlinking Discord at Matchbox ends the
              grant until you link again.
            </p>
          </section>

          <section>
            <h2 className="m-0 mb-2 text-lg font-bold">Changes</h2>
            <p className="m-0 text-mute">
              We may update this policy as the product grows (for example when
              campaigns or claims need additional account fields). The date at
              the top will change when we do.
            </p>
          </section>
        </div>

        <p className="mt-12">
          <Link
            href="/"
            className="text-sm font-semibold text-forest hover:underline underline-offset-2"
          >
            ← Back to Mezucate
          </Link>
        </p>
      </main>
    </div>
  );
}
