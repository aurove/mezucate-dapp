import Image from "next/image";
import Link from "next/link";
import { Button } from "./Button";

const links = [
  { href: "#ideas", label: "Ideas" },
  { href: "#how", label: "How" },
  { href: "#for", label: "Who it's for" },
  { href: "#epochs", label: "Epochs" },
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
        className="hidden lg:flex items-center gap-7 text-sm font-medium text-mute"
      >
        {links.map((link) => (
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
        <Link
          href="#how"
          className="hidden sm:inline text-sm font-medium text-mute hover:text-forest"
        >
          Log in
        </Link>
        <Button href="#how">Get started</Button>
      </div>
    </header>
  );
}
