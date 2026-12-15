"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { Suspense, useEffect, useState, useSyncExternalStore } from "react";
import {
  CONSENT_CHANGED_EVENT,
  OPEN_CONSENT_EVENT,
  disableAnalytics,
  enableAnalytics,
  globalPrivacyControlOn,
  parseConsent,
  readConsentRaw,
  sendPageView,
  writeConsent,
} from "@/lib/consent/consent";

const SERVER_SNAPSHOT = "__server__";

function subscribe(onChange: () => void) {
  window.addEventListener(CONSENT_CHANGED_EVENT, onChange);
  window.addEventListener("storage", onChange);
  return () => {
    window.removeEventListener(CONSENT_CHANGED_EVENT, onChange);
    window.removeEventListener("storage", onChange);
  };
}

const btn =
  "inline-flex items-center justify-center min-h-10 px-5 rounded-full border border-forest bg-cream text-[13px] font-semibold text-forest hover:bg-sage/25 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-forest";

/** Sends a query-free page_view on every client-side route change. */
function PageViews({ enabled }: { enabled: boolean }) {
  const pathname = usePathname();
  useEffect(() => {
    // enableAnalytics() is idempotent; it must queue "config" before the event.
    if (enabled && pathname && enableAnalytics()) sendPageView(pathname);
  }, [enabled, pathname]);
  return null;
}

/**
 * Cookie banner + GA4 loader.
 * - Accept / Reject / Manage have the same visual weight; nothing is pre-ticked.
 * - GA4 is never requested until the visitor accepts analytics.
 * - "Cookie settings" links dispatch OPEN_CONSENT_EVENT to reopen the panel.
 */
export function ConsentManager() {
  const raw = useSyncExternalStore(subscribe, readConsentRaw, () => SERVER_SNAPSHOT);
  const hydrated = raw !== SERVER_SNAPSHOT;
  const record = hydrated ? parseConsent(raw) : null;
  const gpc = hydrated && globalPrivacyControlOn();
  const [manage, setManage] = useState(false);
  const [analytics, setAnalytics] = useState(false);

  const enabled = record?.analytics === true;

  // A Global Privacy Control signal counts as a rejection of analytics.
  useEffect(() => {
    if (hydrated && !record && gpc) writeConsent(false, "gpc");
  }, [hydrated, record, gpc]);

  // Withdrawn / rejected: switch GA off and remove its cookies.
  useEffect(() => {
    if (hydrated && record && !record.analytics) disableAnalytics();
  }, [hydrated, record]);

  useEffect(() => {
    const open = () => {
      setAnalytics(parseConsent(readConsentRaw())?.analytics ?? false);
      setManage(true);
    };
    window.addEventListener(OPEN_CONSENT_EVENT, open);
    return () => window.removeEventListener(OPEN_CONSENT_EVENT, open);
  }, []);

  const choose = (value: boolean, source: "banner" | "settings") => {
    writeConsent(value, source);
    setManage(false);
  };

  const showBanner = hydrated && !record && !gpc;
  const view = manage ? "manage" : showBanner ? "banner" : "closed";
  // Reserve the fixed slot until consent is known so the banner does not
  // invent a new layout box after hydration (desktop CLS ~0.13–0.18).
  const showConsentSlot = !hydrated || view !== "closed";

  return (
    <>
      <Suspense fallback={null}>
        <PageViews enabled={enabled} />
      </Suspense>
      {showConsentSlot ? (
        <div
          role={view !== "closed" ? "dialog" : undefined}
          aria-modal={view !== "closed" ? false : undefined}
          aria-labelledby={view !== "closed" ? "mz-consent-title" : undefined}
          aria-hidden={view === "closed"}
          className="fixed inset-x-0 bottom-0 z-[80] p-3 sm:p-5 pb-[calc(0.75rem+env(safe-area-inset-bottom,0px))] md:pb-5"
        >
          {view === "closed" ? (
            <div
              className="mx-auto max-w-3xl min-h-[10.5rem] rounded-2xl border border-transparent"
              aria-hidden
            />
          ) : (
          <div className="mx-auto max-w-3xl rounded-2xl border border-forest/15 bg-white p-5 shadow-[0_8px_40px_rgba(36,60,53,0.18)]">
            <h2
              id="mz-consent-title"
              className="m-0 mb-1 text-base font-bold text-forest"
            >
              Cookies and analytics
            </h2>
            <p className="m-0 text-[13px] leading-relaxed text-mute">
              We use essential storage to keep you signed in and remember your
              wallet connection. With your permission we also use Google
              Analytics to understand how Mezucate is used. Analytics is off
              unless you accept. Read our{" "}
              <Link href="/privacy" className="underline text-forest">
                Privacy Policy
              </Link>{" "}
              and{" "}
              <Link href="/cookies" className="underline text-forest">
                Cookie Policy
              </Link>
              .
            </p>

            {view === "manage" ? (
              <div className="mt-4 space-y-3 text-[13px]">
                <div className="flex items-start justify-between gap-4 rounded-xl border border-forest/10 px-4 py-3">
                  <div>
                    <p className="m-0 font-semibold text-forest">
                      Strictly necessary
                    </p>
                    <p className="m-0 mt-0.5 text-mute">
                      Sign-in, wallet connection and your choices. Always on.
                    </p>
                  </div>
                  <span className="font-mono text-xs text-mute">Always on</span>
                </div>
                <label className="flex items-start justify-between gap-4 rounded-xl border border-forest/10 px-4 py-3 cursor-pointer">
                  <span>
                    <span className="block font-semibold text-forest">
                      Analytics (Google Analytics 4)
                    </span>
                    <span className="block mt-0.5 text-mute">
                      Counts visits and pages so we can improve reach. No ads,
                      no Google signals, no wallet addresses.
                    </span>
                  </span>
                  <input
                    type="checkbox"
                    checked={analytics}
                    onChange={(e) => setAnalytics(e.target.checked)}
                    className="mt-1 h-5 w-5 accent-forest"
                    aria-label="Allow analytics cookies"
                  />
                </label>
                <div className="flex flex-wrap gap-2 pt-1">
                  <button
                    type="button"
                    className={btn}
                    onClick={() => choose(analytics, "settings")}
                  >
                    Save choices
                  </button>
                </div>
              </div>
            ) : (
              <div className="mt-4 flex flex-wrap gap-2">
                <button
                  type="button"
                  className={btn}
                  onClick={() => choose(true, "banner")}
                >
                  Accept analytics
                </button>
                <button
                  type="button"
                  className={btn}
                  onClick={() => choose(false, "banner")}
                >
                  Reject analytics
                </button>
                <button
                  type="button"
                  className={btn}
                  onClick={() => {
                    setAnalytics(false);
                    setManage(true);
                  }}
                >
                  Manage
                </button>
              </div>
            )}
          </div>
          )}
        </div>
      ) : null}
    </>
  );
}
