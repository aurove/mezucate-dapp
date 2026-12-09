type AppPagePlaceholderProps = {
  title: string;
  lede: string;
};

export function AppPagePlaceholder({ title, lede }: AppPagePlaceholderProps) {
  return (
    <section className="rounded-2xl border border-forest/10 bg-white/80 p-6 sm:p-8">
      <h2 className="m-0 text-xl font-bold tracking-tight text-forest">{title}</h2>
      <p className="m-0 mt-2 max-w-prose text-sm leading-relaxed text-mute">
        {lede}
      </p>
      <div className="mt-6 grid gap-3 sm:grid-cols-3">
        {[1, 2, 3].map((i) => (
          <div
            key={i}
            className="min-h-24 rounded-xl border border-dashed border-forest/15 bg-cream/60"
            aria-hidden
          />
        ))}
      </div>
    </section>
  );
}
