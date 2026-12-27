import type { ReactNode } from "react";
import { Button } from "@/components/landing/Button";

/**
 * App entry CTA (wallet-first). Matchbox linking lives in Settings.
 */
export function AuthCta({
  children = "Get started",
  variant = "forest",
  className,
  block,
}: {
  children?: ReactNode;
  variant?: "forest" | "ghost" | "sage";
  className?: string;
  block?: boolean;
}) {
  return (
    <Button
      href="/app/discover"
      variant={variant}
      className={className}
      block={block}
    >
      {children}
    </Button>
  );
}
