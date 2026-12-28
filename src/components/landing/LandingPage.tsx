import Image from "next/image";
import Link from "next/link";
import { ArrowRight } from "lucide-react";
import { AuthStatusBanner } from "@/components/auth/AuthStatusBanner";
import { GitHubIcon, XIcon } from "@/components/icons/BrandIcons";
import { LegalLinks } from "@/components/legal/LegalLinks";
import { FaqJsonLd } from "@/components/seo/FaqJsonLd";
import { ExternalLink } from "@/components/ui/ExternalLink";
import { links } from "@/lib/links";
import { Button } from "./Button";
import { FaqSection } from "./FaqSection";
import { HeroConstellation } from "./HeroConstellation";
import { SiteHeader } from "./SiteHeader";

const problems = [
  {
    n: "01",
    title: "Your principal stays untouched.",
    body: (
      <>
        Stake BTC, MEZO, or stablecoins via{" "}
        <ExternalLink href={links.aurove}>Aurove</ExternalLink>. Your deposit
        stays 100% withdrawable while generated yield funds your creator
        rewards.
      </>
    ),
  },
  {
    n: "02",
    title: "Every view is verified.",
    body: "Creators compete in 7-day Proof Weeks across X, TikTok, YouTube Shorts, Reels, and Substack—submitting trackable content with live performance metrics.",
  },
  {
    n: "03",
    title: "You only reward real impact.",
    body: "Limited reward spots per week mean you hand-pick the creators who actually moved the needle.",
  },
];

const steps = [
  {
    n: "01",
    title: "Fund With Yield, Not Runway",
    body: (
      <>
        Brands—or community supporters—deposit assets into liquid{" "}
        <ExternalLink href={links.mezoEarn}>Mezo Earn</ExternalLink> positions
        via <ExternalLink href={links.aurove}>Aurove</ExternalLink> (or add
        direct <ExternalLink href={links.musd}>MUSD</ExternalLink> boosts). Your
        principal remains yours; the yield powers the campaign pool.
      </>
    ),
    tag: "Aurove Earn",
  },
  {
    n: "02",
    title: "Creators Ship Across Any Platform",
    body: "Vetted creators pick up your brief and publish authentic product demos, tutorials, threads, and reviews wherever your audience hangs out.",
    tag: "Any platform",
  },
  {
    n: "03",
    title: "Verify Impact & Release Rewards",
    body: "Each 7-day Proof Week tracks verified links, views, and engagement. Campaign owners select top performers to claim rewards in Id20, instantly cashable to MUSD.",
    tag: "Proof weeks",
  },
];

const audiences = [
  {
    who: "For Web3 & Fintech Brands",
    title: "Perpetual marketing without treasury burn.",
    points: [
      "Run always-on creator campaigns funded by idle treasury yield.",
      "Source authentic video walkthroughs, X breakdowns, and user reviews.",
      "Pay only for verified, high-signal content—never upfront promises.",
    ],
    cta: "Start a Brand Campaign",
    href: "/app/campaigns/new",
    tone: "forest" as const,
  },
  {
    who: "For Yield Sponsors & Investors",
    title: "Back the projects you believe in—keep your stack.",
    points: [
      "Route surplus yield from your BTC or MEZO positions to supercharge a project's creator pool.",
      "Help your favorite apps or portfolio companies grow without donating a single token of principal.",
      "Withdraw your underlying deposit whenever you choose.",
    ],
    cta: "Sponsor a Campaign",
    href: "/app/discover",
    tone: "cream" as const,
  },
  {
    who: "For Content Creators",
    title: "Get paid in stablecoins for content that performs.",
    points: [
      "No cold-pitching brands or chasing late invoices.",
      "Submit high-effort videos, threads, or deep-dives across any trackable platform.",
      "Compete for capped, high-value reward seats and cash out directly to MUSD.",
    ],
    cta: "Browse Open Campaigns",
    href: "/app/discover",
    tone: "sage" as const,
  },
];

export function LandingPage() {
  return (
    <div className="w-full">
      <FaqJsonLd />
      <SiteHeader />
      <AuthStatusBanner />

      <main id="main">
      {/* Hero — Epic Social structure */}
      <section className="relative overflow-hidden px-5 pb-0 pt-8 text-center md:px-10 lg:px-14 md:pt-14 bg-[radial-gradient(ellipse_55%_40%_at_50%_18%,rgba(173,196,130,0.18),transparent_70%),radial-gradient(ellipse_40%_30%_at_15%_70%,rgba(191,155,105,0.12),transparent_60%),var(--cream)]" aria-labelledby="hero-heading">
        <p className="mono-label text-tan mb-4 md:mb-5">
          Web3 & fintech · zero-burn UGC
        </p>
        <h1
          id="hero-heading"
          className="mx-auto max-w-[16ch] md:max-w-[18ch] text-[36px] md:text-6xl lg:text-[68px] font-bold leading-[1.05] tracking-[-0.045em]"
        >
          Turn Your Yield Into{" "}
          <em className="not-italic text-sage-deep">Verified Creator Content</em>
        </h1>
        <p className="mx-auto mt-4 md:mt-5 max-w-[46ch] text-sm md:text-[17px] font-medium leading-relaxed text-mute">
          Launch perpetual UGC campaigns across TikTok, X, YouTube, and
          Reels—funded 100% by DeFi yield, without spending down your treasury.
        </p>
        <div className="mt-6 md:mt-8 flex flex-col sm:flex-row items-stretch sm:items-center justify-center gap-3">
          <Button href="/app/campaigns/new">Launch a Campaign</Button>
          <Button href="/app/discover" variant="ghost">
            Explore Live Briefs
          </Button>
        </div>
        <HeroConstellation />
      </section>

      {/* Trust strip */}
      <div className="flex flex-col md:flex-row md:items-center md:justify-between gap-3 bg-forest px-5 md:px-14 py-6 md:py-7 text-cream">
        <p className="m-0 max-w-[36ch] text-xl md:text-[28px] font-bold tracking-tight leading-snug">
          Trusted by Forward-Thinking Web3 & Fintech Teams
        </p>
        <span className="mono-label text-sage md:max-w-[42ch] md:text-right">
          Zero cash burn · Multi-platform proofs · Instant MUSD payouts
        </span>
      </div>

      {/* Problem */}
      <section
        id="ideas"
        className="grid gap-10 lg:grid-cols-[1.15fr_0.85fr] lg:gap-16 px-5 md:px-10 lg:px-14 py-12 md:py-24"
      >
        <div>
          <p className="mono-label text-tan mb-3 md:mb-4">The problem</p>
          <h2 className="m-0 max-w-[14ch] text-[34px] md:text-5xl lg:text-[56px] font-bold leading-[0.98] tracking-[-0.045em]">
            Stop Burning Cash on Unverified Influencers
          </h2>
          <p className="mt-5 max-w-[40ch] text-[15px] md:text-[17px] font-medium leading-relaxed text-mute">
            Traditional creator marketing drains your runway upfront with zero
            guarantee of reach. Quest platforms flood your mentions with
            low-effort bots. Mezucate fixes both.
          </p>
        </div>
        <div>
          {problems.map((item) => (
            <article
              key={item.n}
              className="grid grid-cols-[40px_1fr] md:grid-cols-[56px_1fr] gap-3 md:gap-4 border-t border-forest/12 py-5 md:py-7 last:border-b"
            >
              <div className="mono-label text-tan pt-1">{item.n}</div>
              <div>
                <h3 className="m-0 mb-2 text-xl md:text-[26px] font-bold tracking-tight leading-snug">
                  {item.title}
                </h3>
                <p className="m-0 max-w-[42ch] text-[13px] md:text-[15px] leading-relaxed text-mute">
                  {item.body}
                </p>
              </div>
            </article>
          ))}
        </div>
      </section>

      {/* Principal guarantee */}
      <section className="mx-5 md:mx-10 lg:mx-14 mb-10 md:mb-12 overflow-hidden rounded-[24px] md:rounded-[36px] bg-[radial-gradient(ellipse_60%_80%_at_90%_20%,rgba(173,196,130,0.35),transparent_55%),radial-gradient(ellipse_40%_60%_at_10%_90%,rgba(191,155,105,0.22),transparent_50%),var(--mint)] px-5 py-8 md:px-16 md:py-[72px]">
        <p className="mono-label text-sage-deep mb-4 md:mb-6">Trust guarantee</p>
        <h2 className="m-0 max-w-[16ch] text-[30px] md:text-5xl lg:text-[64px] font-bold leading-[0.96] tracking-[-0.05em]">
          Your principal stays.{" "}
          <span className="text-tan">Your yield funds verified UGC.</span>
        </h2>
        <p className="mt-5 max-w-[46ch] text-[13px] md:text-base font-medium leading-relaxed text-mute">
          Instead of spending down capital on marketing, brands and sponsors put
          liquid <ExternalLink href={links.mezoEarn}>Mezo Earn</ExternalLink>{" "}
          positions to work through{" "}
          <ExternalLink href={links.aurove}>Aurove</ExternalLink>. Principal
          stays withdrawable. Yield—and optional{" "}
          <ExternalLink href={links.musd}>MUSD</ExternalLink> boosts—pays
          creators for content that performs.
        </p>
      </section>

      {/* How */}
      <section
        id="how"
        className="border-t border-forest/10 px-5 md:px-10 lg:px-14 py-12 md:py-[88px]"
      >
        <div className="mb-8 md:mb-14 flex flex-col md:flex-row md:items-end md:justify-between gap-4 md:gap-10">
          <h2 className="m-0 max-w-[16ch] text-[30px] md:text-5xl lg:text-[52px] font-bold tracking-[-0.045em] leading-none">
            How the Yield-to-Attention Engine Works
          </h2>
          <p className="m-0 max-w-[34ch] text-[13px] md:text-[15px] leading-relaxed text-mute">
            Three moves. Principal stays withdrawable while yield funds verified
            creator content.
          </p>
        </div>
        <div>
          {steps.map((step) => (
            <article
              key={step.n}
              className="grid gap-3 md:grid-cols-[120px_1fr_280px] md:items-center md:gap-8 border-t border-forest/10 py-5 md:py-9 last:border-b"
            >
              <div className="text-4xl md:text-[64px] font-bold tracking-[-0.06em] leading-none text-[color-mix(in_srgb,var(--sage)_55%,var(--cream))]">
                {step.n}
              </div>
              <div>
                <h3 className="m-0 mb-2 text-xl md:text-[28px] font-bold tracking-tight">
                  {step.title}
                </h3>
                <p className="m-0 max-w-[46ch] text-[13px] md:text-[15px] leading-relaxed text-mute">
                  {step.body}
                </p>
              </div>
              <div className="md:justify-self-end">
                <span className="inline-block rounded-full border border-forest/10 bg-white px-3.5 py-2.5 text-[11px] md:text-xs font-semibold whitespace-nowrap">
                  {step.tag}
                </span>
              </div>
            </article>
          ))}
        </div>
      </section>

      {/* Audience */}
      <section
        id="for"
        className="grid gap-3 md:grid-cols-3 px-5 md:px-10 lg:px-14 pb-12 md:pb-[88px]"
      >
        <div className="md:col-span-3 mb-2 md:mb-4">
          <p className="mono-label text-tan mb-3">Built for all three sides of growth</p>
        </div>
        {audiences.map((a) => (
          <article
            key={a.who}
            className={[
              "flex min-h-[240px] md:min-h-[340px] flex-col rounded-[22px] md:rounded-[28px] p-5 md:p-8 border",
              a.tone === "forest"
                ? "bg-forest text-cream border-transparent"
                : a.tone === "sage"
                  ? "bg-sage text-forest-deep border-transparent"
                  : "bg-white text-forest border-forest/10",
            ].join(" ")}
          >
            <p
              className={[
                "mono-label mb-5 md:mb-7",
                a.tone === "forest" ? "text-sage" : "opacity-75",
              ].join(" ")}
            >
              {a.who}
            </p>
            <h3 className="m-0 max-w-[16ch] text-2xl md:text-[28px] font-bold tracking-tight leading-tight">
              {a.title}
            </h3>
            <ul className="mt-5 md:mt-6 flex list-none flex-col gap-2.5 p-0 m-0">
              {a.points.map((p) => (
                <li
                  key={p}
                  className="relative pl-3.5 text-[13px] md:text-sm leading-snug opacity-85 before:absolute before:left-0 before:top-[0.55em] before:size-1.5 before:rounded-full before:bg-current before:opacity-45"
                >
                  {p}
                </li>
              ))}
            </ul>
            <Link
              href={a.href}
              className="mt-auto pt-7 text-[13px] font-bold inline-flex items-center gap-2"
            >
              {a.cta} <ArrowRight className="size-4" aria-hidden />
            </Link>
          </article>
        ))}
      </section>

      {/* Proof weeks — off-chain creator workflow */}
      <section
        id="proofs"
        className="mx-5 md:mx-10 lg:mx-14 mb-12 md:mb-[88px] grid gap-8 md:grid-cols-[1.2fr_0.8fr] md:items-center rounded-[22px] md:rounded-[32px] border border-forest/10 bg-cream-2 p-5 md:p-14"
      >
        <div>
          <h2 className="m-0 mb-3 md:mb-4 max-w-[16ch] text-[26px] md:text-[44px] font-bold tracking-tight leading-[1.05]">
            Proof Over Promises
          </h2>
          <ul className="m-0 mt-4 flex list-none flex-col gap-3 p-0">
            <li className="max-w-[46ch] text-[13px] md:text-base leading-relaxed text-mute">
              <b className="text-forest">7-Day Cadence:</b> Fast weekly sprints
              keep content fresh and tied to product launches.
            </li>
            <li className="max-w-[46ch] text-[13px] md:text-base leading-relaxed text-mute">
              <b className="text-forest">Capped Winner Seats:</b> Quality beats
              spam—creators are rewarded for real conversions and reach, not bot
              clicks.
            </li>
            <li className="max-w-[46ch] text-[13px] md:text-base leading-relaxed text-mute">
              <b className="text-forest">Any Trackable Format:</b> From 60-second
              TikTok demos to long-form YouTube reviews and X threads.
            </li>
          </ul>
        </div>
        <div className="grid grid-cols-2 gap-2 md:gap-3">
          {[
            ["7d", "Proof week cadence"],
            ["Capped", "Winner seats"],
            ["Any", "Trackable format"],
            ["MUSD", "Stablecoin cash-out"],
          ].map(([value, label]) => (
            <div
              key={label}
              className="rounded-[14px] md:rounded-[18px] border border-forest/8 bg-white p-3.5 md:p-5"
            >
              <b className="mb-1 block text-xl md:text-[28px] tracking-tight">
                {value}
              </b>
              <span className="text-[11px] md:text-xs font-semibold text-mute">
                {label}
              </span>
            </div>
          ))}
        </div>
      </section>

      <FaqSection />

      {/* Close */}
      <section className="border-t border-forest/8 px-5 md:px-14 py-12 md:py-24 text-center bg-[radial-gradient(ellipse_50%_60%_at_50%_0%,rgba(173,196,130,0.22),transparent_70%),var(--cream)]">
        <p className="mono-label text-tan mb-4 md:mb-5">
          Keep your principal. Reward real creators. Scale your brand.
        </p>
        <h2 className="mx-auto max-w-[16ch] text-[32px] md:text-5xl lg:text-[64px] font-bold leading-[0.95] tracking-[-0.05em]">
          Ready to Turn Idle Yield Into Real Distribution?
        </h2>
        <div className="mt-8 md:mt-10 flex flex-col sm:flex-row items-stretch sm:items-center justify-center gap-3">
          <Button href="/app/campaigns/new">Launch Your First Campaign</Button>
          <Button href="/app/discover" variant="sage">
            Join as a Creator
          </Button>
        </div>
        <p className="mt-6 text-[13px] text-mute">
          Updates, new campaigns and proofs:{" "}
          <a
            href={links.x}
            target="_blank"
            rel="noopener noreferrer"
            className="inline-flex items-center gap-1.5 font-semibold text-forest underline decoration-forest/30 underline-offset-2 hover:decoration-forest"
          >
            <XIcon className="size-3.5 shrink-0" />
            Follow {links.xHandle} on X
          </a>
        </p>
      </section>

      </main>

      <footer className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3 border-t border-forest/8 px-5 md:px-14 py-7 md:pb-12 text-[12px] md:text-[13px] text-mute">
        <div className="flex items-center gap-3.5">
          <Image
            src="/brand/logo-mono.png"
            alt="Mezucate"
            width={28}
            height={17}
            className="h-7 w-auto"
          />
          <span>Mezucate · yield → verified UGC</span>
        </div>
        <div className="flex flex-wrap items-center gap-x-4 gap-y-2">
          <a
            href={links.x}
            target="_blank"
            rel="noopener noreferrer"
            className="inline-flex items-center gap-1.5 font-semibold text-forest hover:underline underline-offset-2"
          >
            <XIcon className="size-3.5 shrink-0" />
            {links.xHandle}
          </a>
          <a
            href={links.github}
            target="_blank"
            rel="noopener noreferrer"
            className="inline-flex items-center gap-1.5 hover:text-forest transition-colors"
          >
            <GitHubIcon className="size-3.5 shrink-0" />
            GitHub
          </a>
          <a href="#faq" className="hover:text-forest transition-colors">
            FAQ
          </a>
          <LegalLinks />
          <span>
            Yield via{" "}
            <a
              href={links.mezo}
              target="_blank"
              rel="noopener noreferrer"
              className="underline underline-offset-2 hover:text-forest"
            >
              Mezo
            </a>{" "}
            · powered by{" "}
            <a
              href={links.aurove}
              target="_blank"
              rel="noopener noreferrer"
              className="underline underline-offset-2 hover:text-forest"
            >
              Aurove Earn
            </a>
          </span>
        </div>
      </footer>
    </div>
  );
}
