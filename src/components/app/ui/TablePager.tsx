"use client";

export const TABLE_PAGE_SIZE = 3;

export function pageCount(total: number, pageSize = TABLE_PAGE_SIZE): number {
  if (total <= 0) return 1;
  return Math.max(1, Math.ceil(total / pageSize));
}

export function slicePage<T>(
  items: readonly T[],
  page: number,
  pageSize = TABLE_PAGE_SIZE,
): T[] {
  const safePage = Math.min(Math.max(0, page), pageCount(items.length, pageSize) - 1);
  const start = safePage * pageSize;
  return items.slice(start, start + pageSize);
}

export function TablePager({
  page,
  total,
  pageSize = TABLE_PAGE_SIZE,
  onPageChange,
  label,
}: {
  page: number;
  total: number;
  pageSize?: number;
  onPageChange: (page: number) => void;
  label?: string;
}) {
  const pages = pageCount(total, pageSize);
  if (total <= pageSize) return null;

  const safePage = Math.min(Math.max(0, page), pages - 1);
  const from = safePage * pageSize + 1;
  const to = Math.min(total, (safePage + 1) * pageSize);

  return (
    <div className="flex flex-wrap items-center justify-between gap-3 px-5 py-3 border-t border-forest/10">
      <p className="m-0 font-mono text-[11px] text-mute">
        {label ? `${label} · ` : ""}
        {from}–{to} of {total}
      </p>
      <div className="flex items-center gap-2">
        <button
          type="button"
          disabled={safePage <= 0}
          onClick={() => onPageChange(safePage - 1)}
          className="inline-flex items-center justify-center min-h-9 px-3 rounded-full border border-forest/15 text-xs font-semibold text-forest hover:border-forest/30 disabled:opacity-40 disabled:pointer-events-none"
        >
          Previous
        </button>
        <span className="font-mono text-[11px] text-mute">
          {safePage + 1}/{pages}
        </span>
        <button
          type="button"
          disabled={safePage >= pages - 1}
          onClick={() => onPageChange(safePage + 1)}
          className="inline-flex items-center justify-center min-h-9 px-3 rounded-full border border-forest/15 text-xs font-semibold text-forest hover:border-forest/30 disabled:opacity-40 disabled:pointer-events-none"
        >
          Next
        </button>
      </div>
    </div>
  );
}
