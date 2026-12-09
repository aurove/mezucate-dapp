"use client";

import type { ReactNode } from "react";
import { Button } from "@/components/landing/Button";
import { useAuth } from "@/lib/auth/provider";

/** Primary “Get started” CTA that starts Matchbox sign-in when configured. */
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
  const { authenticated, loginHref } = useAuth();

  if (authenticated) {
    return (
      <Button
        href="/app/campaigns"
        variant={variant}
        className={className}
        block={block}
      >
        Open app
      </Button>
    );
  }

  // Hits /api/auth/login — Matchbox when configured, else ?auth=unconfigured.
  return (
    <Button
      href={loginHref("/app/campaigns")}
      variant={variant}
      className={className}
      block={block}
    >
      {children}
    </Button>
  );
}
