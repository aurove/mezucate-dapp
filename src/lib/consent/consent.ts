/**
 * Cookie / analytics consent state (client only).
 *
 * - Choice is stored in localStorage under `mz_consent`.
 * - Google Consent Mode v2 defaults are set to "denied" by an inline script in
 *   the root layout (see CONSENT_DEFAULTS_SCRIPT) before any Google code loads.
 * - GA4 (gtag.js) is only injected after the visitor accepts analytics
 *   ("basic" Consent Mode: no request to Google before consent).
 */
import { siteConfig } from "@/lib/site";
import {
  getBlockchainISOString,
  getBrowserBlockchainTime,
} from "@/lib/web3/blockchain-time";

export const CONSENT_STORAGE_KEY = "mz_consent";
/** Bump when the categories or policy wording change so we ask again. */
export const CONSENT_POLICY_VERSION = 1;
export const OPEN_CONSENT_EVENT = "mz:open-consent";
export const CONSENT_CHANGED_EVENT = "mz:consent-changed";
/** GA cookies live 13 months (Google's default is 2 years). */
export const GA_COOKIE_EXPIRES_SECONDS = 60 * 60 * 24 * 395;

export type ConsentRecord = {
  v: number;
  analytics: boolean;
  /** ISO timestamp of the choice (kept as a record of consent). */
  ts: string;
  source: "banner" | "settings" | "gpc";
};

declare global {
  interface Window {
    dataLayer?: unknown[];
    gtag?: (...args: unknown[]) => void;
    [key: `ga-disable-${string}`]: boolean | undefined;
  }
}

/** Raw stored value (a stable string, so it works as a store snapshot). */
export function readConsentRaw(): string {
  try {
    return window.localStorage.getItem(CONSENT_STORAGE_KEY) ?? "";
  } catch {
    return "";
  }
}

export function parseConsent(raw: string): ConsentRecord | null {
  try {
    if (!raw) return null;
    const parsed = JSON.parse(raw) as Partial<ConsentRecord>;
    if (
      !parsed ||
      parsed.v !== CONSENT_POLICY_VERSION ||
      typeof parsed.analytics !== "boolean"
    ) {
      return null;
    }
    return {
      v: parsed.v,
      analytics: parsed.analytics,
      ts: typeof parsed.ts === "string" ? parsed.ts : "",
      source:
        parsed.source === "settings" || parsed.source === "gpc"
          ? parsed.source
          : "banner",
    };
  } catch {
    return null;
  }
}

export function readConsent(): ConsentRecord | null {
  return parseConsent(readConsentRaw());
}

export function writeConsent(
  analytics: boolean,
  source: ConsentRecord["source"],
): ConsentRecord {
  const knownTime = getBrowserBlockchainTime();
  const record: ConsentRecord = {
    v: CONSENT_POLICY_VERSION,
    analytics,
    ts: knownTime ? new Date(knownTime.timestampMs).toISOString() : "",
    source,
  };
  const saved = JSON.stringify(record);
  try {
    window.localStorage.setItem(CONSENT_STORAGE_KEY, saved);
  } catch {
    /* private mode: choice lasts for this page view only */
  }
  window.dispatchEvent(new Event(CONSENT_CHANGED_EVENT));
  void getBlockchainISOString()
    .then((ts) => {
      record.ts = ts;
      try {
        // Preserve a newer choice if the user changed consent in the meantime.
        if (window.localStorage.getItem(CONSENT_STORAGE_KEY) === saved) {
          window.localStorage.setItem(
            CONSENT_STORAGE_KEY,
            JSON.stringify({ ...record, ts }),
          );
          window.dispatchEvent(new Event(CONSENT_CHANGED_EVENT));
        }
      } catch {
        /* private mode */
      }
    })
    .catch(() => {
      // Consent remains effective even if blockchain time cannot be read.
    });
  return record;
}

/** Global Privacy Control: treat as a rejection of analytics. */
export function globalPrivacyControlOn(): boolean {
  return (
    typeof navigator !== "undefined" &&
    (navigator as Navigator & { globalPrivacyControl?: boolean })
      .globalPrivacyControl === true
  );
}

export function openCookieSettings() {
  window.dispatchEvent(new Event(OPEN_CONSENT_EVENT));
}

/**
 * Runs before any Google code. Defines gtag + dataLayer and sets every
 * Consent Mode v2 signal to "denied". No Google script is loaded here.
 */
export const CONSENT_DEFAULTS_SCRIPT = `
window.dataLayer = window.dataLayer || [];
function gtag(){dataLayer.push(arguments);}
window.gtag = gtag;
gtag('consent', 'default', {
  ad_storage: 'denied',
  ad_user_data: 'denied',
  ad_personalization: 'denied',
  analytics_storage: 'denied'
});
`;

const GA_ID = siteConfig.gaMeasurementId;
let gaScriptRequested = false;

function gtagSafe(...args: unknown[]) {
  // gtag must push the real `arguments` object, so go through window.gtag.
  window.gtag?.(...args);
}

/** Grant analytics storage and load GA4 (once). */
export function enableAnalytics() {
  if (!GA_ID) return false;
  window[`ga-disable-${GA_ID}`] = false;
  gtagSafe("consent", "update", { analytics_storage: "granted" });
  if (!gaScriptRequested) {
    gaScriptRequested = true;
    const script = document.createElement("script");
    script.async = true;
    script.src = `https://www.googletagmanager.com/gtag/js?id=${encodeURIComponent(GA_ID)}`;
    document.head.appendChild(script);
    gtagSafe("js", new Date());
    gtagSafe("config", GA_ID, {
      // Page views are sent manually with the query string removed.
      send_page_view: false,
      allow_google_signals: false,
      allow_ad_personalization_signals: false,
      cookie_expires: GA_COOKIE_EXPIRES_SECONDS,
      cookie_flags: "SameSite=Lax;Secure",
    });
  }
  return true;
}

/** Withdraw consent: stop GA, set signals to denied, remove GA cookies. */
export function disableAnalytics() {
  if (!GA_ID) return;
  window[`ga-disable-${GA_ID}`] = true;
  gtagSafe("consent", "update", { analytics_storage: "denied" });
  const suffix = GA_ID.replace(/^G-/, "");
  for (const name of ["_ga", `_ga_${suffix}`]) {
    document.cookie = `${name}=; Max-Age=0; Path=/; SameSite=Lax`;
  }
}

/** Page view with the query string and hash stripped (referral codes etc.). */
export function sendPageView(pathname: string) {
  gtagSafe("event", "page_view", {
    page_location: `${window.location.origin}${pathname}`,
    page_path: pathname,
    page_title: document.title,
  });
}
