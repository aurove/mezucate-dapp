import Link from "next/link";
import type { ReactNode } from "react";

type Variant = "forest" | "ghost" | "sage";

const styles: Record<Variant, string> = {
  forest:
    "bg-forest text-cream hover:bg-forest-deep border-transparent",
  sage: "bg-sage text-forest-deep hover:brightness-105 border-transparent",
  ghost:
    "bg-white text-forest border-forest/15 hover:border-forest/30 shadow-sm",
};

function buttonClassName(
  variant: Variant,
  block: boolean,
  className: string,
) {
  return [
    "inline-flex items-center justify-center min-h-11 px-5 rounded-full border text-[13px] font-semibold whitespace-nowrap transition-colors",
    styles[variant],
    block ? "w-full" : "",
    className,
  ].join(" ");
}

/** Full document navigation — required for OAuth/API redirects (avoids Next Link fetch + CORS). */
function needsHardNavigation(href: string) {
  return (
    href.startsWith("/api/") ||
    href.startsWith("http://") ||
    href.startsWith("https://")
  );
}

export function Button({
  href = "#",
  children,
  variant = "forest",
  className = "",
  block = false,
  hard = false,
}: {
  href?: string;
  children: ReactNode;
  variant?: Variant;
  className?: string;
  block?: boolean;
  /** Force a full page load (also auto for /api/* and absolute URLs). */
  hard?: boolean;
}) {
  const cls = buttonClassName(variant, block, className);

  if (hard || needsHardNavigation(href)) {
    return (
      <a href={href} className={cls}>
        {children}
      </a>
    );
  }

  return (
    <Link href={href} className={cls}>
      {children}
    </Link>
  );
}
