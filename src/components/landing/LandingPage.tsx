import Image from "next/image";
import Link from "next/link";
import { ArrowRight } from "lucide-react";
import { AuthStatusBanner } from "@/components/auth/AuthStatusBanner";
import { GitHubIcon, XIcon } from "@/components/icons/BrandIcons";
import { LegalLinks } from "@/components/legal/LegalLinks";
import { ExternalLink } from "@/components/ui/ExternalLink";
import { links } from "@/lib/links";
import { Button } from "./Button";
import { HeroConstellation } from "./HeroConstellation";
import { SiteHeader } from "./SiteHeader";

const ideas = [
  {
    n: "01",
    title: "Don't burn principal on ads.",
    body: "Allocate generated yield — and optional donations — to reward the people making noise that matters.",
  },
  {
    n: "02",
    title: "Anyone can sponsor.",
    body: "You don't need to own the dApp. Believe in a project? Point your surplus at it.",
  },
  {
    n: "03",
    title: "Quality over volume.",
    body: "Limited reward spots per allocation. Creators pick who actually moved the needle.",
  },
];

const steps = [
  {
    n: "01",
    title: "Put assets to work",
    body: (
      <>
        Access liquid locked{" "}
        <ExternalLink href={links.mezoEarn}>Mezo Earn</ExternalLink> positions
        with BTC or MEZO through{" "}
        <ExternalLink href={links.aurove}>Aurove</ExternalLink>. Yield accrues.
        Principal stays accessible.
      </>
    ),
    tag: "Earn · Aurove",
  },
  {
    n: "02",
    title: "Sponsor or donate",
    body: (
      <>
        Deposit Id20 principal (withdrawable) or donate BTC/MEZO via{" "}
        <ExternalLink href={links.aurove}>Aurove</ExternalLink> Earn wrap, or{" "}
        <ExternalLink href={links.musd}>MUSD</ExternalLink> via swap, as Id20
        into the campaign. Donations raise yield for creators to allocate.
      </>
    ),
    tag: "Deposit · Donate",
  },
  {
    n: "03",
    title: "Compete through contribution",
    body: "Discover campaigns. Ship ideas, content, and engagement. Limited recipients per allocation keep the bar high.",
    tag: "Contributors",
  },
  {
    n: "04",
    title: "Get recognised",
    body: "Creators allocate campaign Id20 rewards when they choose. Selected participants claim Id20 — and can cash out to MUSD in the app.",
    tag: "claim(recipient)",
  },
];

const audiences = [
  {
    who: "For dApp teams",
    title: "Your next users could be your next contributors.",
    points: [
      "Launch a campaign around your dApp",
      "Attract people who already believe",
      "Reward quality with generated yield",
      "Let community help fund growth",
    ],
    cta: "Launch a campaign",
    href: "/app/campaigns/new",
    tone: "forest" as const,
  },
  {
    who: "For community sponsors",
    title: "Support the projects you believe in.",
    points: [
      "Pick campaigns worth backing",
      "Deposit Id20 principal (withdrawable)",
      "Or donate BTC/MEZO (Earn-wrap) or MUSD",
      "Strengthen the Mezo ecosystem",
    ],
    cta: "Support a campaign",
    href: "/app/discover",
    tone: "cream" as const,
  },
  {
    who: "For contributors",
    title: "Don't just join. Make it count.",
    points: [
      "Discover Mezo dApp campaigns",
      "Ship ideas, content, engagement",
      "Stand out on quality",
      "Claim Id20 rewards · cash out to MUSD",
    ],
    cta: "Explore campaigns",
    href: "/app/discover",
    tone: "sage" as const,
  },
];

export function LandingPage() {
  return (
    <div className="w-full">
      <SiteHeader />
      <AuthStatusBanner />

      <main id="main">
      {/* Hero — Epic Social structure */}
      <section className="relative overflow-hidden px-5 pb-0 pt-8 text-center md:px-10 lg:px-14 md:pt-14 bg-[radial-gradient(ellipse_55%_40%_at_50%_18%,rgba(173,196,130,0.18),transparent_70%),radial-gradient(ellipse_40%_30%_at_15%_70%,rgba(191,155,105,0.12),transparent_60%),var(--cream)]" aria-labelledby="hero-heading">
        <p className="mono-label text-tan mb-4 md:mb-5">
          <ExternalLink
            href={links.mezo}
            className="mono-label text-tan font-semibold underline decoration-tan/40 underline-offset-2 hover:decoration-tan"
          >
            Mezo
          </ExternalLink>{" "}
          · yield-funded marketing
        </p>
        <h1
          id="hero-heading"
          className="mx-auto max-w-[14ch] text-[40px] md:text-6xl lg:text-[72px] font-bold leading-[1.05] tracking-[-0.045em]"
        >
          Turn yield into <em className="not-italic text-sage-deep">attention</em>
        </h1>
        <p className="mx-auto mt-4 md:mt-5 max-w-[42ch] text-sm md:text-[17px] font-medium leading-relaxed text-mute">
          A community-powered marketing platform where{" "}
          <ExternalLink href={links.mezo}>Mezo</ExternalLink> dApps get people
          talking — funded by yield, not by burning principal.
        </p>
        <div className="mt-6 md:mt-8 flex flex-col sm:flex-row items-stretch sm:items-center justify-center gap-3">
          <Button href="/app/discover">Explore campaigns</Button>
          <Button href="#how" variant="ghost">
            See how it works
          </Button>
        </div>
        <HeroConstellation />
      </section>

      {/* Manifesto strip */}
      <div className="flex flex-col md:flex-row md:items-center md:justify-between gap-3 bg-forest px-5 md:px-14 py-6 md:py-7 text-cream">
        <p className="m-0 max-w-[28ch] text-xl md:text-[28px] font-bold tracking-tight leading-snug">
          Great projects need attention. Great communities deserve a cut of the
          yield.
        </p>
        <span className="mono-label text-sage">Manifesto</span>
      </div>

      {/* Ideas */}
      <section
        id="ideas"
        className="grid gap-10 lg:grid-cols-[1.15fr_0.85fr] lg:gap-16 px-5 md:px-10 lg:px-14 py-12 md:py-24"
      >
        <div>
          <p className="mono-label text-tan mb-3 md:mb-4">The idea</p>
          <h2 className="m-0 max-w-[11ch] text-[34px] md:text-5xl lg:text-[64px] font-bold leading-[0.98] tracking-[-0.045em]">
            Marketing powered by yield. Driven by people.
          </h2>
          <p className="mt-5 max-w-[36ch] text-[15px] md:text-[17px] font-medium leading-relaxed text-mute">
            Mezucate connects <ExternalLink href={links.mezo}>Mezo</ExternalLink>{" "}
            dApps with contributors through campaigns funded by yield from BTC
            and <ExternalLink href={links.mezoEarn}>MEZO Earn</ExternalLink>{" "}
            positions — accessed through{" "}
            <ExternalLink href={links.aurove}>Aurove</ExternalLink>.
          </p>
        </div>
        <div>
          {ideas.map((idea) => (
            <article
              key={idea.n}
              className="grid grid-cols-[40px_1fr] md:grid-cols-[56px_1fr] gap-3 md:gap-4 border-t border-forest/12 py-5 md:py-7 last:border-b"
            >
              <div className="mono-label text-tan pt-1">{idea.n}</div>
              <div>
                <h3 className="m-0 mb-2 text-xl md:text-[26px] font-bold tracking-tight leading-snug">
                  {idea.title}
                </h3>
                <p className="m-0 max-w-[38ch] text-[13px] md:text-[15px] leading-relaxed text-mute">
                  {idea.body}
                </p>
              </div>
            </article>
          ))}
        </div>
      </section>

      {/* Hard rule */}
      <section className="mx-5 md:mx-10 lg:mx-14 mb-10 md:mb-12 overflow-hidden rounded-[24px] md:rounded-[36px] bg-[radial-gradient(ellipse_60%_80%_at_90%_20%,rgba(173,196,130,0.35),transparent_55%),radial-gradient(ellipse_40%_60%_at_10%_90%,rgba(191,155,105,0.22),transparent_50%),var(--mint)] px-5 py-8 md:px-16 md:py-[72px]">
        <p className="mono-label text-sage-deep mb-4 md:mb-6">Hard rule</p>
        <h2 className="m-0 max-w-[14ch] text-[30px] md:text-5xl lg:text-[72px] font-bold leading-[0.96] tracking-[-0.05em]">
          Your principal stays.{" "}
          <span className="text-tan">Your yield gets people talking.</span>
        </h2>
        <p className="mt-5 max-w-[42ch] text-[13px] md:text-base font-medium leading-relaxed text-mute">
          Instead of spending down capital on marketing, sponsors put liquid{" "}
          <ExternalLink href={links.mezoEarn}>Mezo Earn</ExternalLink> positions
          to work — and anyone can donate BTC/MEZO through{" "}
          <ExternalLink href={links.aurove}>Aurove</ExternalLink> Earn wrap, or{" "}
          <ExternalLink href={links.musd}>MUSD</ExternalLink> via swap, straight
          into campaign yield — so surplus funds community rewards.
        </p>
      </section>

      {/* How */}
      <section
        id="how"
        className="border-t border-forest/10 px-5 md:px-10 lg:px-14 py-12 md:py-[88px]"
      >
        <div className="mb-8 md:mb-14 flex flex-col md:flex-row md:items-end md:justify-between gap-4 md:gap-10">
          <h2 className="m-0 max-w-[10ch] text-[30px] md:text-5xl lg:text-[56px] font-bold tracking-[-0.045em] leading-none">
            How the machine runs
          </h2>
          <p className="m-0 max-w-[32ch] text-[13px] md:text-[15px] leading-relaxed text-mute">
            Four moves. No lockups on the story. Principal stays withdrawable
            while yield funds the campaign.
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
            <h3 className="m-0 max-w-[12ch] text-2xl md:text-[32px] font-bold tracking-tight leading-tight">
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
            Weekly proof threads. Real contributions. Limited reward spots.
          </h2>
          <p className="m-0 max-w-[42ch] text-[13px] md:text-base leading-relaxed text-mute">
            Contributors submit weekly proofs off-chain. Creators allocate
            campaign Id20 when they choose — up to the ballot&apos;s recipient
            limit. Claims pay Id20; cash out to MUSD is optional in the app.
          </p>
        </div>
        <div className="grid grid-cols-2 gap-2 md:gap-3">
          {[
            ["7d", "Proof week cadence"],
            ["Limited", "Seats per allocation"],
            ["Id20", "Claim asset"],
            ["MUSD", "Optional cash-out"],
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

      {/* Close */}
      <section className="border-t border-forest/8 px-5 md:px-14 py-12 md:py-24 text-center bg-[radial-gradient(ellipse_50%_60%_at_50%_0%,rgba(173,196,130,0.22),transparent_70%),var(--cream)]">
        <p className="mono-label text-tan mb-4 md:mb-5">
          Keep your principal. Grow the ecosystem.
        </p>
        <h2 className="mx-auto max-w-[12ch] text-[36px] md:text-6xl lg:text-[80px] font-bold leading-[0.95] tracking-[-0.05em]">
          Discover. Contribute. Get rewarded.
        </h2>
        <div className="mt-8 md:mt-10 flex flex-col sm:flex-row items-stretch sm:items-center justify-center gap-3">
          <Button href="/app/discover">Explore campaigns</Button>
          <Button href="/app/discover" variant="sage">
            Get started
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
          <span>Mezucate · yield → attention</span>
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
          <LegalLinks />
          <span>
            Built for{" "}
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
