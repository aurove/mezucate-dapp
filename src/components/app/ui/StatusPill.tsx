import type { CampaignStatus } from "@/lib/app/mock-data";

const styles: Record<string, string> = {
  Live: "bg-sage/30 text-forest-deep",
  Ending: "bg-tan/30 text-forest-deep",
  New: "bg-sage/30 text-forest-deep",
  Closed: "bg-forest/5 text-mute",
  Claimed: "bg-forest/5 text-mute",
  Claimable: "bg-sage/30 text-forest-deep",
};

export function StatusPill({
  status,
  className = "",
}: {
  status: CampaignStatus | "Claimed" | "Claimable";
  className?: string;
}) {
  return (
    <span
      className={[
        "inline-flex items-center min-h-7 px-2.5 rounded-full text-[11px] font-bold",
        styles[status] ?? styles.Live,
        className,
      ].join(" ")}
    >
      {status}
    </span>
  );
}
