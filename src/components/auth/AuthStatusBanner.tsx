"use client";

import { useEffect, useState } from "react";

const MESSAGES: Record<string, string> = {
  ok: "Matchbox linked. Discord ID, wallet, and Mezo Discord join date are saved when granted.",
  denied: "Matchbox linking was cancelled.",
  unconfigured: "Matchbox linking is not configured on this deployment.",
  state: "Matchbox link could not be verified.",
  error: "Matchbox linking failed.",
};

/**
 * Surfaces ?auth= / ?auth_error= from the OAuth callback, then clears the query.
 */
export function AuthStatusBanner() {
  const [message, setMessage] = useState<string | null>(null);
  const [tone, setTone] = useState<"ok" | "err">("err");

  useEffect(() => {
    if (typeof window === "undefined") return;
    const url = new URL(window.location.href);
    const auth = url.searchParams.get("auth");
    if (!auth) return;

    const error = url.searchParams.get("auth_error");
    const description = url.searchParams.get("auth_error_description");
    const base = MESSAGES[auth] ?? MESSAGES.error;

    if (auth === "ok") {
      setTone("ok");
      setMessage(base);
    } else {
      setTone("err");
      const detail = [error, description].filter(Boolean).join(" — ");
      setMessage(detail ? `${base} ${detail}` : base);
    }

    url.searchParams.delete("auth");
    url.searchParams.delete("auth_error");
    url.searchParams.delete("auth_error_description");
    window.history.replaceState({}, "", url.pathname + url.search + url.hash);
  }, []);

  if (!message) return null;

  return (
    <div
      role="status"
      className={[
        "mx-5 md:mx-10 lg:mx-14 mt-3 rounded-2xl border px-4 py-3 text-sm font-medium",
        tone === "ok"
          ? "border-sage/40 bg-sage/20 text-forest-deep"
          : "border-tan/40 bg-[#f7efe3] text-forest",
      ].join(" ")}
    >
      {message}
      <button
        type="button"
        className="ml-3 text-mute underline underline-offset-2 hover:text-forest"
        onClick={() => setMessage(null)}
      >
        Dismiss
      </button>
    </div>
  );
}
