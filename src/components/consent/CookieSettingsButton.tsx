"use client";

import { openCookieSettings } from "@/lib/consent/consent";

/** Footer control that reopens the consent panel. */
export function CookieSettingsButton({ className }: { className?: string }) {
  return (
    <button type="button" onClick={openCookieSettings} className={className}>
      Cookie settings
    </button>
  );
}
