import type { ReactNode } from "react";
import Link from "next/link";
import { ArrowRight } from "lucide-react";

export function Panel({
  title,
  href,
  linkLabel = "View all",
  children,
  className = "",
}: {
  title: string;
  href?: string;
  linkLabel?: string;
  children: ReactNode;
  className?: string;
}) {
  return (
    <section
      className={[
        "rounded-2xl border border-forest/10 bg-white overflow-hidden",
        className,
      ].join(" ")}
    >
      <div className="flex items-center justify-between gap-4 px-5 py-4 border-b border-forest/10">
        <h2 className="m-0 text-lg font-bold text-forest">{title}</h2>
        {href ? (
          <Link
            href={href}
            className="inline-flex items-center gap-1 text-sm font-semibold text-forest hover:underline underline-offset-2"
          >
            {linkLabel}
            <ArrowRight className="size-3.5" aria-hidden />
          </Link>
        ) : null}
      </div>
      {children}
    </section>
  );
}
