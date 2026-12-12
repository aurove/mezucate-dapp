"use client";

import Link from "next/link";
import { ArrowRight, ExternalLink as ExternalLinkIcon } from "lucide-react";
import { useAccount, useChainId } from "wagmi";
import { AuthStatusBanner } from "@/components/auth/AuthStatusBanner";
import { CookieSettingsButton } from "@/components/consent/CookieSettingsButton";
import { GitHubIcon, XIcon } from "@/components/icons/BrandIcons";
import { ExternalLink } from "@/components/ui/ExternalLink";
import { links } from "@/lib/links";
import { useMatchboxWalletGate } from "@/lib/auth/matchbox-wallet";
import { useAuth } from "@/lib/auth/provider";
import { getAppChain } from "@/lib/web3/chains";
import { shortAddress } from "@/lib/web3/format";
import { useUserDrawer } from "../UserDrawerContext";

function formatJoinedAt(value: string | null | undefined) {
  if (!value) return "—";
  const d = new Date(value);
  if (Number.isNaN(d.getTime())) return value;
  return d.toLocaleDateString(undefined, {
    year: "numeric",
    month: "short",
    day: "numeric",
  });
}

export function SettingsPanels() {
  const { user, authenticated, configured, loading, loginHref, logoutHref } =
    useAuth();
  const { address, isConnected } = useAccount();
  const { isMismatch, matchboxWallet } = useMatchboxWalletGate();
  const chainId = useChainId();
  const { openDrawer } = useUserDrawer();
  const appChain = getAppChain();

  const displayWallet =
    (isConnected && address) || user?.walletAddress || "Not connected";
  const networkLabel = isConnected
    ? chainId === appChain.id
      ? appChain.name
      : `Chain ${chainId}`
    : user?.walletNetwork === "mezo-testnet"
      ? "Mezo testnet"
      : user?.walletNetwork === "mezo"
        ? "Mezo mainnet"
        : "—";

  return (
    <div className="flex flex-col gap-4">
      <AuthStatusBanner />

      <div className="grid grid-cols-1 lg:grid-cols-[1.2fr_0.8fr] gap-5 items-start">
        <section className="rounded-2xl border border-forest/10 bg-white p-6">
          <h2 className="m-0 mb-1 text-lg font-bold text-forest">Wallet</h2>
          <p className="m-0 mb-4 text-sm text-mute leading-relaxed">
            Connect a wallet to create campaigns, sponsor, allocate, and claim.
            <ExternalLink href={links.matchbox}> Matchbox</ExternalLink> is optional; once linked, this wallet must match the
            Matchbox-linked address.
          </p>
          {isMismatch && matchboxWallet ? (
            <p
              role="alert"
              className="m-0 mb-4 rounded-xl bg-tan/25 px-3.5 py-3 text-sm text-forest-deep leading-relaxed"
            >
              Connected wallet differs from Matchbox{" "}
              <span className="font-mono text-xs">
                {shortAddress(matchboxWallet)}
              </span>
              . Switch wallet or unlink Matchbox below before signing or
              sending transactions.
            </p>
          ) : null}
          <div className="flex flex-col gap-3.5 mb-4">
            <label className="flex flex-col gap-2">
              <span className="mono-label text-tan">Address</span>
              <input
                readOnly
                value={
                  typeof displayWallet === "string" &&
                  displayWallet.startsWith("0x")
                    ? displayWallet
                    : displayWallet
                }
                className="min-h-12 px-3.5 rounded-xl border border-forest/12 bg-cream font-mono text-xs text-forest"
              />
            </label>
            <label className="flex flex-col gap-2">
              <span className="mono-label text-tan">Network</span>
              <input
                readOnly
                value={networkLabel}
                className="min-h-12 px-3.5 rounded-xl border border-forest/12 bg-cream text-sm text-forest"
              />
            </label>
          </div>
          <button
            type="button"
            onClick={openDrawer}
            className="inline-flex items-center justify-center min-h-11 px-4 rounded-full bg-forest text-cream text-[13px] font-semibold hover:bg-forest-deep"
          >
            {isConnected ? "Manage wallet" : "Connect wallet"}
          </button>
        </section>

        <section className="rounded-2xl border border-forest/10 bg-white p-6">
          <h2 className="m-0 mb-1 text-lg font-bold text-forest">
            Matchbox profile
          </h2>
          <p className="m-0 mb-4 text-sm text-mute leading-relaxed">
            Link Matchbox when you want Mezucate to store your Discord ID,
            wallet address, and <ExternalLink href={links.mezo}>Mezo</ExternalLink>{" "}
            Discord join date. After linking, actions
            require the connected wallet to match that address.
          </p>

          {loading ? (
            <p className="m-0 text-sm text-mute">Checking link…</p>
          ) : authenticated && user ? (
            <div className="flex flex-col gap-3.5">
              <label className="flex flex-col gap-2">
                <span className="mono-label text-tan">Wallet address</span>
                <input
                  readOnly
                  value={user.walletAddress ?? "—"}
                  className="min-h-11 px-3.5 rounded-xl border border-forest/12 bg-cream font-mono text-xs text-forest"
                />
              </label>
              <label className="flex flex-col gap-2">
                <span className="mono-label text-tan">Discord ID</span>
                <input
                  readOnly
                  value={user.discordId ?? "Not granted yet"}
                  className="min-h-11 px-3.5 rounded-xl border border-forest/12 bg-cream font-mono text-xs text-forest"
                />
              </label>
              <label className="flex flex-col gap-2">
                <span className="mono-label text-tan">
                  Mezo Discord join date
                </span>
                <input
                  readOnly
                  value={formatJoinedAt(user.discordJoinedAt)}
                  className="min-h-11 px-3.5 rounded-xl border border-forest/12 bg-cream text-sm text-forest"
                />
              </label>
              {user.discordUsername ? (
                <p className="m-0 text-xs text-mute">
                  Discord · @{user.discordUsername}
                  {user.walletAddress
                    ? ` · Matchbox ${shortAddress(user.walletAddress)}`
                    : ""}
                </p>
              ) : null}
              <a
                href={logoutHref("/app/settings")}
                className="inline-flex items-center justify-center min-h-11 px-4 rounded-full border border-forest/15 bg-white text-[13px] font-semibold text-forest hover:border-forest/30"
              >
                Unlink Matchbox
              </a>
            </div>
          ) : (
            <div className="flex flex-col gap-3">
              <p className="m-0 rounded-xl bg-sage/20 px-3.5 py-3 text-sm text-forest-deep">
                We request <span className="font-mono text-xs">wallet</span>,{" "}
                <span className="font-mono text-xs">discord:id</span>, and{" "}
                <span className="font-mono text-xs">discord:membership</span>{" "}
                (Mezo Discord join date). You can skip this and use the app with
                a wallet only.
              </p>
              <a
                href={loginHref("/app/settings")}
                className="inline-flex items-center justify-center min-h-11 px-4 rounded-full bg-forest text-cream text-[13px] font-semibold hover:bg-forest-deep"
                title={
                  configured
                    ? undefined
                    : "Add MATCHBOX_CLIENT_ID if linking is not configured"
                }
              >
                Link Matchbox
              </a>
            </div>
          )}
        </section>

        <section className="rounded-2xl border border-forest/10 bg-white p-6 lg:col-span-2">
          <h2 className="m-0 mb-4 text-lg font-bold text-forest">Preferences</h2>
          <ul className="m-0 p-0 list-none">
            <li className="flex justify-between gap-3 py-3 border-b border-forest/10 text-sm">
              <span className="font-semibold text-forest">Privacy policy</span>
              <Link
                href="/privacy"
                className="inline-flex items-center gap-1 font-semibold text-forest hover:underline underline-offset-2"
              >
                Open <ArrowRight className="size-3.5" aria-hidden />
              </Link>
            </li>
            <li className="flex justify-between gap-3 py-3 border-b border-forest/10 text-sm">
              <span className="font-semibold text-forest">Cookie policy</span>
              <Link
                href="/cookies"
                className="inline-flex items-center gap-1 font-semibold text-forest hover:underline underline-offset-2"
              >
                Open <ArrowRight className="size-3.5" aria-hidden />
              </Link>
            </li>
            <li className="flex justify-between gap-3 py-3 border-b border-forest/10 text-sm">
              <span className="font-semibold text-forest">Analytics choice</span>
              <CookieSettingsButton className="font-semibold text-forest hover:underline underline-offset-2" />
            </li>
            <li className="flex justify-between gap-3 py-3 border-b border-forest/10 text-sm">
              <span className="font-semibold text-forest">Email alerts</span>
              <span className="font-mono text-xs text-mute">Coming soon</span>
            </li>
            <li className="flex justify-between gap-3 py-3 border-b border-forest/10 text-sm">
              <span className="font-semibold text-forest">Updates on X</span>
              <a
                href={links.x}
                target="_blank"
                rel="noopener noreferrer"
                className="inline-flex items-center gap-1.5 font-semibold text-forest hover:underline underline-offset-2"
              >
                <XIcon className="size-3.5 shrink-0" />
                {links.xHandle}
              </a>
            </li>
            <li className="flex justify-between gap-3 py-3 text-sm">
              <span className="font-semibold text-forest">Open source</span>
              <a
                href={links.github}
                target="_blank"
                rel="noopener noreferrer"
                className="inline-flex items-center gap-1.5 font-semibold text-forest hover:underline underline-offset-2"
              >
                <GitHubIcon className="size-3.5 shrink-0" />
                GitHub
                <ExternalLinkIcon className="size-3 shrink-0" aria-hidden />
              </a>
            </li>
          </ul>
        </section>
      </div>
    </div>
  );
}
