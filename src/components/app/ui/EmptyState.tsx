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
    <div className="flex flex-col items-start gap-3 rounded-2xl border border-dashed border-forest/20 bg-white px-6 py-8">
      <p className="mono-label text-tan m-0">{eyebrow}</p>
      <h3 className="m-0 text-xl font-bold tracking-tight text-forest">{title}</h3>
      <p className="m-0 mb-2 max-w-prose text-sm leading-relaxed text-mute">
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
