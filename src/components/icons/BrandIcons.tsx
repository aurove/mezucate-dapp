import { siGithub, siX } from "simple-icons";

/**
 * Brand marks come straight from simple-icons (CC0 path data) rather than
 * hand-drawn lookalikes. lucide-react no longer ships brand logos.
 */
type BrandIconProps = { className?: string };

function Brand({ path, className }: BrandIconProps & { path: string }) {
  return (
    <svg
      viewBox="0 0 24 24"
      fill="currentColor"
      aria-hidden="true"
      focusable="false"
      className={className ?? "size-4 shrink-0"}
    >
      <path d={path} />
    </svg>
  );
}

export function XIcon({ className }: BrandIconProps) {
  return <Brand path={siX.path} className={className} />;
}

export function GitHubIcon({ className }: BrandIconProps) {
  return <Brand path={siGithub.path} className={className} />;
}
