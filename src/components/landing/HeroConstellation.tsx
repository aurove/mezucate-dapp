import Image from "next/image";

export function HeroConstellation() {
  return (
    <div
      className="relative mx-auto mt-10 md:mt-12 h-[420px] md:h-[520px] w-full max-w-[1100px]"
      aria-hidden="true"
    >
      <svg
        className="pointer-events-none absolute inset-0 hidden md:block h-full w-full"
        viewBox="0 0 1100 520"
        fill="none"
      >
        <path
          d="M180 120 C 260 160, 320 200, 400 240"
          stroke="#ADC482"
          strokeWidth="1.5"
          strokeDasharray="4 6"
          opacity="0.7"
        />
        <path
          d="M480 200 C 560 160, 640 120, 760 90"
          stroke="#BF9B69"
          strokeWidth="1.5"
          strokeDasharray="4 6"
          opacity="0.65"
        />
        <path
          d="M420 280 C 500 320, 580 360, 700 380"
          stroke="#6C7B51"
          strokeWidth="1.5"
          strokeDasharray="4 6"
          opacity="0.55"
        />
        <path
          d="M260 400 C 360 360, 480 320, 560 300"
          stroke="#ADC482"
          strokeWidth="1.5"
          strokeDasharray="4 6"
          opacity="0.6"
        />
        <path
          d="M780 220 C 820 280, 860 340, 900 400"
          stroke="#BF9B69"
          strokeWidth="1.5"
          strokeDasharray="4 6"
          opacity="0.55"
        />
        <circle cx="180" cy="120" r="3.5" fill="#ADC482" />
        <circle cx="400" cy="240" r="3.5" fill="#BF9B69" />
        <circle cx="760" cy="90" r="3.5" fill="#ADC482" />
        <circle cx="700" cy="380" r="3.5" fill="#6C7B51" />
        <circle cx="900" cy="400" r="3.5" fill="#BF9B69" />
      </svg>

      {/* Campaign */}
      <article className="absolute left-2 top-2 md:left-[6%] md:top-10 w-[148px] md:w-[220px] rounded-[18px] md:rounded-[22px] border border-forest/10 bg-white p-3.5 md:p-4 shadow-[0_16px_40px_rgba(36,60,53,0.12)] md:-rotate-[8deg] -rotate-[7deg]">
        <div className="mono-label text-mute mb-2">Campaign</div>
        <h3 className="m-0 text-sm md:text-lg font-bold tracking-tight leading-snug">
          avBTCm growth week
        </h3>
        <div className="mt-3 flex justify-between text-xs text-mute">
          <span>Sponsors</span>
          <b className="text-tan">4</b>
        </div>
        <div className="mt-3 h-2 overflow-hidden rounded-full bg-mint">
          <i className="block h-full w-[68%] rounded-full bg-gradient-to-r from-sage to-tan" />
        </div>
      </article>

      {/* Phone / product */}
      <article className="absolute left-1/2 top-9 md:left-[28%] md:top-[120px] z-30 w-[168px] md:w-[260px] -translate-x-1/2 md:translate-x-0 overflow-hidden rounded-[18px] md:rounded-[22px] border border-forest/10 bg-white shadow-[0_24px_60px_rgba(36,60,53,0.14)] rotate-[3deg] md:rotate-[4deg]">
        <div className="flex h-[220px] md:h-[320px] flex-col bg-gradient-to-b from-cream-2 to-mint p-3 md:p-[18px_14px]">
          <div className="mb-3 flex items-center justify-between text-[10px] md:text-[11px] font-semibold text-mute">
            <span>Mezucate</span>
            <span className="inline-flex items-center gap-1.5 rounded-full bg-sage/30 px-2 py-0.5 text-[9px] md:text-[10px] font-bold text-forest-deep">
              <i className="size-1.5 rounded-full bg-sage-deep" /> Live
            </span>
          </div>
          <div className="grid flex-1 place-items-center">
            <Image
              src="/brand/logo.png"
              alt=""
              width={88}
              height={54}
              className="w-16 md:w-[88px] h-auto drop-shadow-lg"
            />
          </div>
          <div className="rounded-[10px] md:rounded-[14px] border border-forest/8 bg-white p-2 md:p-3 text-[10px] md:text-xs">
            Unallocated surplus
            <b className="mt-1 block text-xs md:text-base tracking-tight">
              Open · claim ready
            </b>
          </div>
        </div>
      </article>

      {/* Contributor - desktop */}
      <article className="absolute right-1.5 top-[70px] md:right-[22%] md:top-7 z-20 w-[148px] md:w-[200px] rounded-[18px] md:rounded-[22px] border border-forest/10 bg-white p-3.5 md:p-4 shadow-[0_16px_40px_rgba(36,60,53,0.12)] rotate-[6deg] md:rotate-[7deg]">
        <div className="mono-label text-mute mb-2">Contributor</div>
        <h3 className="m-0 text-sm md:text-lg font-bold tracking-tight leading-snug">
          Thread that moved the needle
        </h3>
        <div className="mt-2.5 flex flex-wrap gap-1.5">
          <span className="rounded-full bg-mint px-2 py-1 text-[9px] md:text-[10px] font-semibold text-forest">
            Selected
          </span>
          <span className="rounded-full bg-mint px-2 py-1 text-[9px] md:text-[10px] font-semibold text-forest">
            Proof week 12
          </span>
        </div>
      </article>

      {/* Idea card - forest */}
      <article className="absolute right-1 top-[160px] md:right-1 md:top-40 z-20 hidden md:block w-[240px] rounded-[22px] bg-forest p-4 text-cream shadow-[0_24px_60px_rgba(36,60,53,0.28)] -rotate-[5deg]">
        <div className="mx-auto mb-3.5 grid size-16 place-items-center rounded-full border border-dashed border-tan/50 bg-sage/20">
          <Image
            src="/brand/logo.png"
            alt=""
            width={42}
            height={26}
            className="w-[42px] h-auto"
          />
        </div>
        <p className="m-0 text-center text-xl font-bold tracking-tight leading-snug">
          Spend the surplus. Keep the stack.
        </p>
        <div className="mt-4 flex justify-between text-xs text-cream/70">
          <span>
            Principal <b className="text-sage">Open</b>
          </span>
          <span>
            Claim <b className="text-sage">Id20</b>
          </span>
        </div>
      </article>

      {/* Mobile idea */}
      <article className="absolute left-2 top-2.5 z-20 w-[150px] rounded-[18px] bg-forest p-3.5 text-cream shadow-lg -rotate-[7deg] md:hidden">
        <div className="mono-label mb-2 text-cream/65">Idea 01</div>
        <div className="mx-auto mb-2 grid size-11 place-items-center rounded-full border border-dashed border-tan/50 bg-sage/20">
          <Image
            src="/brand/logo.png"
            alt=""
            width={28}
            height={17}
            className="w-7 h-auto"
          />
        </div>
        <p className="m-0 text-[15px] font-bold tracking-tight leading-snug">
          Spend surplus. Keep stack.
        </p>
      </article>

      {/* Yield route */}
      <article className="absolute bottom-7 left-[18px] md:left-[18%] md:bottom-6 z-20 w-[160px] md:w-[210px] rounded-[18px] md:rounded-[22px] border border-forest/10 bg-white p-3.5 md:p-4 shadow-[0_16px_40px_rgba(36,60,53,0.12)] rotate-[4deg] md:rotate-[3deg]">
        <div className="mono-label text-mute mb-2">Yield route</div>
        <h3 className="m-0 text-sm md:text-lg font-bold tracking-tight leading-snug">
          Earn → Id20 → Campaign
        </h3>
        <div className="mt-3 flex justify-between text-xs text-mute">
          <span>via Aurove</span>
          <b className="text-tan">Liquid</b>
        </div>
      </article>

      {/* Proof week — off-chain cadence */}
      <article className="absolute bottom-12 left-1/2 hidden md:block w-[180px] -translate-x-1/2 rounded-[22px] border border-forest/10 bg-gradient-to-br from-mint to-white p-4 shadow-[0_16px_40px_rgba(36,60,53,0.12)] -rotate-[6deg]">
        <div className="mono-label text-mute mb-2">Proof week</div>
        <h3 className="m-0 text-lg font-bold tracking-tight leading-snug">
          7 days · limited seats
        </h3>
        <div className="mt-3 h-2 overflow-hidden rounded-full bg-white/80">
          <i className="block h-full w-[42%] rounded-full bg-gradient-to-r from-sage to-tan" />
        </div>
      </article>

      {/* Sponsor */}
      <article className="absolute bottom-[18px] right-[14px] md:right-[18%] md:bottom-5 w-[150px] md:w-[200px] rounded-[18px] md:rounded-[22px] border border-forest/10 bg-white p-3.5 md:p-4 shadow-[0_16px_40px_rgba(36,60,53,0.12)] -rotate-[5deg] md:rotate-[5deg]">
        <div className="mono-label text-mute mb-2">Sponsor</div>
        <h3 className="m-0 text-sm md:text-lg font-bold tracking-tight leading-snug">
          Anyone can back a dApp
        </h3>
        <div className="mt-2.5 flex flex-wrap gap-1.5">
          <span className="rounded-full bg-mint px-2 py-1 text-[9px] md:text-[10px] font-semibold text-forest">
            BTC
          </span>
          <span className="rounded-full bg-mint px-2 py-1 text-[9px] md:text-[10px] font-semibold text-forest">
            MEZO
          </span>
        </div>
      </article>
    </div>
  );
}
