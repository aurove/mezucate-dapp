import type { ReactNode } from "react";

export function AppStat({
  label,
  value,
  meta,
}: {
  label: string;
  value: ReactNode;
  meta: ReactNode;
}) {
  return (
    <article className="min-w-0 overflow-hidden rounded-2xl border border-forest/10 bg-white p-5">
      <p className="mono-label text-tan m-0 mb-2">{label}</p>
      {typeof value === "string" || typeof value === "number" ? (
        <p className="m-0 text-2xl font-bold tracking-tight text-forest break-words [overflow-wrap:anywhere]">
          {value}
        </p>
      ) : (
        <div className="m-0">{value}</div>
      )}
      <div className="m-0 mt-2 text-sm text-mute break-words [overflow-wrap:anywhere]">
        {meta}
      </div>
    </article>
  );
}
