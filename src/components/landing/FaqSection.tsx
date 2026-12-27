import { ChevronDown } from "lucide-react";
import { faqGroups } from "@/lib/landing/faq";

export function FaqSection() {
  return (
    <section
      id="faq"
      className="border-t border-forest/10 px-5 md:px-10 lg:px-14 py-12 md:py-[88px]"
      aria-labelledby="faq-heading"
    >
      <div className="mb-8 md:mb-12 flex flex-col md:flex-row md:items-end md:justify-between gap-4 md:gap-10">
        <div>
          <p className="mono-label text-tan mb-3 md:mb-4">FAQ</p>
          <h2
            id="faq-heading"
            className="m-0 max-w-[14ch] text-[30px] md:text-5xl lg:text-[52px] font-bold tracking-[-0.045em] leading-none"
          >
            Frequently Asked Questions
          </h2>
        </div>
        <p className="m-0 max-w-[36ch] text-[13px] md:text-[15px] leading-relaxed text-mute">
          Principal stays withdrawable. Yield funds verified creator content.
          Rewards cash out to MUSD.
        </p>
      </div>

      <div className="flex flex-col gap-8 md:gap-10">
        {faqGroups.map((group) => (
          <div key={group.id}>
            <h3 className="m-0 mb-3 md:mb-4 mono-label text-sage-deep">
              {group.label}
            </h3>
            <div className="overflow-hidden rounded-[18px] md:rounded-[24px] border border-forest/10 bg-white">
              {group.items.map((item, index) => (
                <details
                  key={item.question}
                  className="group border-t border-forest/10 first:border-t-0"
                  {...(index === 0 && group.id === "general"
                    ? { open: true }
                    : {})}
                >
                  <summary className="flex cursor-pointer list-none items-start justify-between gap-4 px-4 py-4 md:px-6 md:py-5 text-left text-[15px] md:text-[17px] font-semibold tracking-tight text-forest [&::-webkit-details-marker]:hidden">
                    <span>{item.question}</span>
                    <ChevronDown
                      className="mt-0.5 size-5 shrink-0 text-sage-deep transition-transform group-open:rotate-180"
                      aria-hidden
                    />
                  </summary>
                  <p className="m-0 max-w-[62ch] px-4 pb-4 md:px-6 md:pb-5 text-[13px] md:text-[15px] leading-relaxed text-mute">
                    {item.answer}
                  </p>
                </details>
              ))}
            </div>
          </div>
        ))}
      </div>
    </section>
  );
}
