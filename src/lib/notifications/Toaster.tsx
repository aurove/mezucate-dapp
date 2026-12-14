"use client";

import { useEffect, useRef, useState } from "react";
import { ExternalLink, X as CloseIcon } from "lucide-react";
import { getExplorerTxUrl, shortHash } from "./urls";
import { useNotifyStore } from "./store";

function typeStyles(type: string) {
  switch (type) {
    case "pending":
      return {
        badge: "border-tan/50 bg-tan/20 text-forest-deep",
        bar: "bg-tan",
      };
    case "success":
      return {
        badge: "border-sage/50 bg-sage/25 text-forest-deep",
        bar: "bg-sage",
      };
    case "error":
      return {
        badge: "border-sage-deep/40 bg-sage-deep/15 text-sage-deep",
        bar: "bg-sage-deep",
      };
    default:
      return {
        badge: "border-forest/20 bg-forest/5 text-forest",
        bar: "bg-forest/40",
      };
  }
}

export function NotificationsToaster() {
  const items = useNotifyStore((s) => s.items);
  const remove = useNotifyStore((s) => s.remove);

  return (
    <div
      className="pointer-events-none fixed bottom-4 right-4 z-[9999] flex w-[min(380px,calc(100vw-2rem))] flex-col gap-3 md:bottom-6"
      aria-live="polite"
      aria-atomic="true"
    >
      {items.map((item) => (
        <Toast key={item.id} id={item.id} onClose={() => remove(item.id)} />
      ))}
    </div>
  );
}

function Toast({ id, onClose }: { id: string; onClose: () => void }) {
  const item = useNotifyStore((s) => s.items.find((entry) => entry.id === id));
  const [hovered, setHovered] = useState(false);
  const dismissAfterMs = item?.dismissAfterMs ?? 0;
  const remainingRef = useRef(dismissAfterMs);
  const [remainingMs, setRemainingMs] = useState(dismissAfterMs);

  useEffect(() => {
    remainingRef.current = dismissAfterMs;
    setRemainingMs(dismissAfterMs);
  }, [dismissAfterMs, id]);

  useEffect(() => {
    if (!item || item.persistent || dismissAfterMs <= 0 || hovered) return;

    const startedAt = Date.now();
    const timeout = window.setTimeout(onClose, remainingRef.current);
    const interval = window.setInterval(() => {
      const elapsed = Date.now() - startedAt;
      setRemainingMs(Math.max(0, remainingRef.current - elapsed));
    }, 50);

    return () => {
      const elapsed = Date.now() - startedAt;
      remainingRef.current = Math.max(0, remainingRef.current - elapsed);
      setRemainingMs(remainingRef.current);
      window.clearTimeout(timeout);
      window.clearInterval(interval);
    };
  }, [dismissAfterMs, hovered, item, onClose]);

  if (!item) return null;

  const txUrl = item.txHash
    ? getExplorerTxUrl(item.chainId, item.txHash)
    : null;
  const styles = typeStyles(item.type);
  const progressPercent =
    dismissAfterMs > 0 ? Math.max(0, (remainingMs / dismissAfterMs) * 100) : 0;

  return (
    <div
      role="status"
      className="pointer-events-auto overflow-hidden rounded-2xl border border-forest/15 bg-cream-2/95 shadow-[0_18px_40px_rgba(36,60,53,0.18)] backdrop-blur"
      onMouseEnter={() => setHovered(true)}
      onMouseLeave={() => setHovered(false)}
    >
      <div className="flex items-start gap-3 p-4">
        <span
          className={`inline-flex rounded-full border px-2 py-1 text-[10px] font-semibold uppercase tracking-wider ${styles.badge}`}
        >
          {item.type}
        </span>

        <div className="min-w-0 flex-1">
          <p className="text-sm font-semibold text-forest">{item.title}</p>
          {item.message ? (
            <p className="mt-1 text-xs text-mute">{item.message}</p>
          ) : null}

          <div className="mt-3 flex flex-wrap items-center gap-2">
            {item.txHash ? (
              txUrl ? (
                <a
                  href={txUrl}
                  target="_blank"
                  rel="noreferrer"
                  className="inline-flex items-center gap-1 rounded-lg border border-forest/15 px-2 py-1 text-xs text-mute transition hover:bg-forest/5 hover:text-forest"
                >
                  View tx {shortHash(item.txHash)}
                  <ExternalLink className="size-3 shrink-0" aria-hidden />
                </a>
              ) : (
                <span className="rounded-lg border border-forest/15 px-2 py-1 text-xs text-mute">
                  Tx {shortHash(item.txHash)}
                </span>
              )
            ) : null}

            {item.action ? (
              "href" in item.action ? (
                <a
                  href={item.action.href}
                  target={item.action.external ? "_blank" : undefined}
                  rel={item.action.external ? "noreferrer" : undefined}
                  className="inline-flex items-center rounded-lg border border-forest/15 px-2 py-1 text-xs font-semibold text-forest transition hover:bg-sage/20"
                >
                  {item.action.label}
                </a>
              ) : (
                <button
                  type="button"
                  onClick={item.action.onClick}
                  className="inline-flex items-center rounded-lg border border-forest/15 px-2 py-1 text-xs font-semibold text-forest transition hover:bg-sage/20"
                >
                  {item.action.label}
                </button>
              )
            ) : null}
          </div>
        </div>

        <button
          type="button"
          onClick={onClose}
          className="inline-flex size-6 items-center justify-center rounded-md text-mute transition hover:bg-forest/5 hover:text-forest"
          aria-label="Close notification"
        >
          <CloseIcon className="size-3.5" aria-hidden />
        </button>
      </div>

      {!item.persistent && dismissAfterMs > 0 ? (
        <div className="h-1 w-full bg-forest/5">
          <div
            className={`h-full transition-[width] duration-75 ease-linear ${styles.bar}`}
            style={{ width: `${progressPercent}%` }}
          />
        </div>
      ) : null}
    </div>
  );
}
