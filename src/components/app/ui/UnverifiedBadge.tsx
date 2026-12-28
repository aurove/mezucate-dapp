/**
 * Permissionless create() + free-form meta: campaign creator is not an
 * endorsed project identity. Always show until a later allowlist exists.
 */
export function UnverifiedBadge({ className = "" }: { className?: string }) {
  return (
    <span
      title="Campaign owners are not verified by Mezo or Aurove. The owner address controls reward allocation; brief copy is free-form."
      className={[
        "inline-flex items-center min-h-6 px-2 rounded-full border border-tan/40 bg-tan/15 text-[11px] font-bold text-forest-deep",
        className,
      ]
        .filter(Boolean)
        .join(" ")}
    >
      Unverified
    </span>
  );
}
