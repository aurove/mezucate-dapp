import Link from "next/link";
import { CookieSettingsButton } from "@/components/consent/CookieSettingsButton";

const link = "hover:text-forest transition-colors";

/** Privacy / Cookie policy links plus the "Cookie settings" control. */
export function LegalLinks({ className }: { className?: string }) {
  return (
    <nav
      aria-label="Legal"
      className={className ?? "flex flex-wrap items-center gap-x-4 gap-y-1"}
    >
      <Link href="/privacy" className={link}>
        Privacy
      </Link>
      <Link href="/cookies" className={link}>
        Cookies
      </Link>
      <CookieSettingsButton className={link} />
    </nav>
  );
}
