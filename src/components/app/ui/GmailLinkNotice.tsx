"use client";

import Link from "next/link";

export function GmailLinkNotice({ message }: { message: string }) {
  if (!message) return null;
  return (
    <div className="rounded-xl border border-tan/50 bg-tan/10 px-4 py-3">
      <p className="m-0 text-sm font-bold text-forest">Gmail link required</p>
      <p className="m-0 mt-1 text-sm text-mute leading-relaxed">{message}</p>
      <Link
        href="/app/settings"
        className="mt-3 inline-flex items-center justify-center min-h-10 px-4 rounded-full bg-forest text-cream text-[13px] font-semibold hover:bg-forest-deep"
      >
        Open Settings
      </Link>
    </div>
  );
}
