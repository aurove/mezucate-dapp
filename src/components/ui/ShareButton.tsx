"use client";

import { useState, type MouseEvent } from "react";
import { Check, Link2, Share2 } from "lucide-react";

type Props = {
  /** Absolute or path URL; resolved against `window.location.origin` on click. */
  url: string;
  /** Title for the native share sheet. */
  title: string;
  label?: string;
  className?: string;
};

/**
 * Native share sheet when available, else clipboard, else manual-copy hint.
 * Adapted from Tasked `ShareButton` for Mezucate chrome.
 */
export function ShareButton({
  url,
  title,
  label = "Share",
  className,
}: Props) {
  const [copied, setCopied] = useState(false);
  const [manual, setManual] = useState(false);

  function resolveUrl(): string {
    if (typeof window === "undefined") return url;
    try {
      const resolved = new URL(url, window.location.origin);
      return `${window.location.origin}${resolved.pathname}${resolved.search}`;
    } catch {
      return url;
    }
  }

  async function copyText(value: string): Promise<boolean> {
    try {
      if (navigator.clipboard?.writeText) {
        await navigator.clipboard.writeText(value);
        return true;
      }
    } catch {
      /* fall through */
    }
    try {
      const input = document.createElement("input");
      input.value = value;
      input.setAttribute("readonly", "");
      input.style.position = "fixed";
      input.style.opacity = "0";
      document.body.appendChild(input);
      input.select();
      const ok = document.execCommand("copy");
      document.body.removeChild(input);
      return ok;
    } catch {
      return false;
    }
  }

  async function onShare(e: MouseEvent<HTMLButtonElement>) {
    e.preventDefault();
    e.stopPropagation();
    setManual(false);

    const shareUrl = resolveUrl();

    if (
      typeof navigator !== "undefined" &&
      typeof navigator.share === "function" &&
      (!navigator.canShare || navigator.canShare({ title, url: shareUrl }))
    ) {
      try {
        await navigator.share({ title, url: shareUrl });
        return;
      } catch (err) {
        if ((err as Error)?.name === "AbortError") return;
      }
    }

    const ok = await copyText(shareUrl);
    if (ok) {
      setCopied(true);
      window.setTimeout(() => setCopied(false), 1600);
      return;
    }
    setManual(true);
  }

  const text = manual
    ? "Press ⌘/Ctrl+C to copy"
    : copied
      ? "Link copied"
      : label;
  const Icon = copied ? Check : Share2;

  return (
    <button
      type="button"
      onClick={(e) => void onShare(e)}
      aria-label={label}
      title={label}
      className={[
        "inline-flex items-center justify-center gap-1.5 min-h-11 px-4 rounded-full border border-forest/20 bg-white text-[13px] font-semibold text-forest hover:border-forest/35",
        className,
      ]
        .filter(Boolean)
        .join(" ")}
    >
      {manual ? (
        <Link2 className="size-3.5 shrink-0" aria-hidden />
      ) : (
        <Icon className="size-3.5 shrink-0" aria-hidden />
      )}
      <span>{text}</span>
      {manual ? (
        <input
          readOnly
          value={resolveUrl()}
          onFocus={(ev) => ev.currentTarget.select()}
          aria-label="Campaign URL"
          className="ml-1 max-w-[9rem] truncate rounded-md border border-forest/15 bg-cream px-1.5 py-0.5 font-mono text-[10px] text-forest"
        />
      ) : null}
    </button>
  );
}
