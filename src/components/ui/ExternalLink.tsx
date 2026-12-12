import type { ReactNode } from "react";

const BASE =
  "font-semibold text-forest underline decoration-forest/30 underline-offset-2 hover:decoration-forest";

/** Inline text link to an external site (opens in a new tab, no referrer leak of window.opener). */
export function ExternalLink({
  href,
  children,
  className,
}: {
  href: string;
  children: ReactNode;
  className?: string;
}) {
  return (
    <a
      href={href}
      target="_blank"
      rel="noopener noreferrer"
      className={className ?? BASE}
    >
      {children}
    </a>
  );
}
