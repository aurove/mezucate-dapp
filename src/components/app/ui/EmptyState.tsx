import Link from "next/link";

export function EmptyState({
  eyebrow = "Nothing here yet",
  title,
  body,
  actionHref,
  actionLabel,
}: {
  eyebrow?: string;
  title: string;
  body: string;
  actionHref?: string;
  actionLabel?: string;
}) {
  return (
    <div className="flex min-w-0 w-full flex-col items-start gap-3 overflow-hidden rounded-2xl border border-dashed border-forest/20 bg-white px-5 sm:px-6 py-8">
      <p className="mono-label text-tan m-0">{eyebrow}</p>
      <h3 className="m-0 max-w-full text-xl font-bold tracking-tight text-forest break-words">
        {title}
      </h3>
      <p className="m-0 mb-2 max-w-full text-sm leading-relaxed text-mute break-words [overflow-wrap:anywhere]">
        {body}
      </p>
      {actionHref && actionLabel ? (
        <Link
          href={actionHref}
          className="inline-flex items-center justify-center min-h-11 px-5 rounded-full bg-forest text-cream text-[13px] font-semibold hover:bg-forest-deep"
        >
          {actionLabel}
        </Link>
      ) : null}
    </div>
  );
}
