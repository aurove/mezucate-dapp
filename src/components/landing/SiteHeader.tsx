import Image from "next/image";
import Link from "next/link";
import { XIcon } from "@/components/icons/BrandIcons";
import { links } from "@/lib/links";
import { Button } from "./Button";

const navLinks = [
  { href: "#ideas", label: "Why" },
  { href: "#how", label: "How" },
  { href: "#for", label: "Who it's for" },
  { href: "#proofs", label: "Proofs" },
  { href: "#faq", label: "FAQ" },
];

export function SiteHeader() {
  return (
    <header className="grid grid-cols-[1fr_auto] lg:grid-cols-[1fr_auto_1fr] items-center gap-4 px-5 md:px-10 lg:px-14 py-5">
      <Link href="/" aria-label="Mezucate" className="justify-self-start">
        <Image
          src="/brand/logo-wordmark.png"
          alt="Mezucate"
          width={160}
          height={40}
          className="h-8 w-auto"
          priority
        />
      </Link>

      <nav
        aria-label="Primary"
        className="hidden lg:flex items-center gap-5 xl:gap-7 text-sm font-medium text-mute"
      >
        {navLinks.map((link) => (
          <Link
            key={link.href}
            href={link.href}
            className="hover:text-forest transition-colors"
          >
            {link.label}
          </Link>
        ))}
      </nav>

      <div className="justify-self-end flex items-center gap-3">
        <a
          href={links.x}
          target="_blank"
          rel="noopener noreferrer"
          aria-label="Follow @Mezucate on X"
          title="Follow @Mezucate on X"
          className="inline-flex items-center justify-center gap-2 min-h-11 min-w-11 px-3 sm:px-4 rounded-full border border-forest/15 bg-white text-[13px] font-semibold text-forest shadow-sm transition-colors hover:border-forest/30"
        >
          <XIcon />
          <span className="hidden xl:inline">Follow {links.xHandle}</span>
        </a>
        <Button href="/app/discover">Get started</Button>
      </div>
    </header>
  );
}
