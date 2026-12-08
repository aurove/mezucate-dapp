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

export function Button({
  href = "#",
  children,
  variant = "forest",
  className = "",
  block = false,
}: {
  href?: string;
  children: ReactNode;
  variant?: Variant;
  className?: string;
  block?: boolean;
}) {
  return (
    <Link
      href={href}
      className={[
        "inline-flex items-center justify-center min-h-11 px-5 rounded-full border text-[13px] font-semibold transition-colors",
        styles[variant],
        block ? "w-full" : "",
        className,
      ].join(" ")}
    >
      {children}
    </Link>
  );
}
