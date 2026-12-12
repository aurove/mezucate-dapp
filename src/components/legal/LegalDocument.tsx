import Image from "next/image";
import Link from "next/link";
import { ArrowLeft } from "lucide-react";
import type { ReactNode } from "react";
import { LegalLinks } from "./LegalLinks";

/** Shared chrome for /privacy and /cookies. */
export function LegalDocument({
  title,
  children,
}: {
  title: string;
  children: ReactNode;
}) {
  return (
    <div className="min-h-full flex flex-col">
      <header className="px-5 md:px-14 py-5 border-b border-forest/8">
        <Link href="/" aria-label="Mezucate home">
          <Image
            src="/brand/logo-wordmark.png"
            alt="Mezucate"
            width={160}
            height={40}
            className="h-8 w-auto"
            priority
          />
        </Link>
      </header>
      <main className="flex-1 mx-auto w-full max-w-3xl px-5 md:px-8 py-12 md:py-16 pb-32">
        <p className="mono-label text-tan mb-3">Legal</p>
        <h1 className="m-0 mb-6 text-3xl md:text-4xl font-bold tracking-tight">
          {title}
        </h1>
        {children}
        <p className="mt-12">
          <Link
            href="/"
            className="inline-flex items-center gap-1.5 text-sm font-semibold text-forest hover:underline underline-offset-2"
          >
            <ArrowLeft className="size-3.5" aria-hidden />
            Back to Mezucate
          </Link>
        </p>
      </main>
      <footer className="border-t border-forest/8 px-5 md:px-14 py-6 text-[12px] md:text-[13px] text-mute">
        <LegalLinks />
      </footer>
    </div>
  );
}
