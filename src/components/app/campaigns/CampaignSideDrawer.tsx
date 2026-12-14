"use client";

import { useEffect, type ReactNode } from "react";
import { X as CloseIcon } from "lucide-react";

export type CampaignDrawerTab = {
  id: string;
  label: string;
};

type CampaignSideDrawerProps = {
  open: boolean;
  title: string;
  eyebrow?: string;
  onClose: () => void;
  tabs?: CampaignDrawerTab[];
  activeTabId?: string;
  onTabChange?: (id: string) => void;
  children: ReactNode;
};

/**
 * Right-side panel for campaign actions (Sponsor / Creator / Proofs).
 * Mirrors UserDrawer open/close + backdrop-blur gating.
 */
export function CampaignSideDrawer({
  open,
  title,
  eyebrow = "Campaign",
  onClose,
  tabs,
  activeTabId,
  onTabChange,
  children,
}: CampaignSideDrawerProps) {
  useEffect(() => {
    if (!open) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") onClose();
    };
    window.addEventListener("keydown", onKey);
    const prev = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    return () => {
      window.removeEventListener("keydown", onKey);
      document.body.style.overflow = prev;
    };
  }, [open, onClose]);

  return (
    <>
      <div
        aria-hidden={!open}
        onClick={onClose}
        className={[
          "fixed inset-0 z-40 bg-forest/30 transition-opacity duration-200",
          open
            ? "opacity-100 pointer-events-auto backdrop-blur-[2px]"
            : "opacity-0 pointer-events-none",
        ].join(" ")}
      />
      <aside
        role="dialog"
        aria-modal="true"
        aria-label={title}
        aria-hidden={!open}
        className={[
          "fixed inset-y-0 right-0 z-50 flex w-full max-w-[420px] flex-col",
          "border-l border-forest/10 bg-cream-2 shadow-[-18px_0_40px_rgba(36,60,53,0.14)]",
          "transition-transform duration-200 ease-out",
          open
            ? "translate-x-0 pointer-events-auto"
            : "translate-x-full pointer-events-none",
        ].join(" ")}
      >
        <header className="shrink-0 border-b border-forest/10">
          <div className="flex items-center justify-between gap-3 px-5 py-4">
            <div className="min-w-0">
              <p className="mono-label text-tan m-0 mb-1">{eyebrow}</p>
              <h2 className="m-0 text-lg font-bold tracking-tight text-forest truncate">
                {title}
              </h2>
            </div>
            <button
              type="button"
              onClick={onClose}
              aria-label={`Close ${title}`}
              className="grid place-items-center size-9 shrink-0 rounded-full border border-forest/12 bg-white text-mute hover:border-forest/25 hover:text-forest"
            >
              <CloseIcon className="size-4" aria-hidden />
            </button>
          </div>
          {tabs && tabs.length > 0 && onTabChange ? (
            <div
              className="flex gap-1 px-4 pb-3"
              role="tablist"
              aria-label="Campaign panels"
            >
              {tabs.map((tab) => {
                const active = tab.id === activeTabId;
                return (
                  <button
                    key={tab.id}
                    type="button"
                    role="tab"
                    aria-selected={active}
                    onClick={() => onTabChange(tab.id)}
                    className={[
                      "min-h-9 flex-1 rounded-full px-3 text-[12px] font-semibold transition-colors",
                      active
                        ? "bg-forest text-cream"
                        : "bg-white text-forest border border-forest/12 hover:border-forest/25",
                    ].join(" ")}
                  >
                    {tab.label}
                  </button>
                );
              })}
            </div>
          ) : null}
        </header>
        <div className="min-h-0 flex-1 overflow-y-auto overscroll-contain">
          {children}
        </div>
      </aside>
    </>
  );
}
