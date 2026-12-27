"use client";

import Image from "next/image";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { useState } from "react";
import { ArrowLeft, ArrowRight, ChevronLeft, ChevronRight } from "lucide-react";
import { GitHubIcon, XIcon } from "@/components/icons/BrandIcons";
import { links } from "@/lib/links";
import { APP_NAV } from "./nav";

type AppSidebarProps = {
  className?: string;
};

export function AppSidebar({ className = "" }: AppSidebarProps) {
  const pathname = usePathname();
  const [collapsed, setCollapsed] = useState(false);

  return (
    <aside
      aria-label="App"
      data-collapsed={collapsed ? "true" : "false"}
      className={[
        "hidden md:flex flex-col shrink-0 border-r border-forest/10 bg-cream-2",
        "transition-[width] duration-200 ease-out",
        collapsed ? "w-[72px] px-2 py-5" : "w-[248px] px-4 py-5",
        className,
      ].join(" ")}
    >
      <div
        className={[
          "flex items-center mb-6",
          collapsed ? "justify-center" : "justify-between gap-3",
        ].join(" ")}
      >
        {!collapsed ? (
          <Link href="/app/campaigns" className="min-w-0">
            <Image
              src="/brand/logo-wordmark.png"
              alt="Mezucate"
              width={140}
              height={28}
              className="h-7 w-auto"
              priority
            />
          </Link>
        ) : (
          <Link href="/app/campaigns" className="grid place-items-center">
            <Image
              src="/brand/logo.png"
              alt="Mezucate"
              width={28}
              height={28}
              className="h-7 w-7"
              priority
            />
          </Link>
        )}
        <button
          type="button"
          aria-label={collapsed ? "Expand sidebar" : "Collapse sidebar"}
          title={collapsed ? "Expand" : "Collapse"}
          onClick={() => setCollapsed((v) => !v)}
          className="grid place-items-center size-7 rounded-full border border-forest/12 bg-white text-mute hover:border-forest/25"
        >
          {collapsed ? (
            <ChevronRight className="size-4" aria-hidden />
          ) : (
            <ChevronLeft className="size-4" aria-hidden />
          )}
        </button>
      </div>

      {!collapsed ? (
        <p className="mono-label text-tan px-2 mb-3">Workspace</p>
      ) : null}

      <nav aria-label="Primary" className="flex flex-col gap-1 flex-1">
        {APP_NAV.map((item) => {
          const active =
            pathname === item.href || pathname.startsWith(`${item.href}/`);
          const Icon = item.icon;
          return (
            <Link
              key={item.key}
              href={item.href}
              data-active={active ? "true" : "false"}
              title={item.label}
              className={[
                "flex items-center min-h-11 rounded-xl text-sm font-semibold transition-colors",
                collapsed ? "justify-center px-0" : "gap-3 px-3",
                active
                  ? "bg-forest text-cream"
                  : "text-mute hover:bg-sage/20 hover:text-forest",
              ].join(" ")}
            >
              <Icon className="size-[18px] shrink-0 opacity-90" aria-hidden />
              {!collapsed ? <span>{item.label}</span> : null}
            </Link>
          );
        })}
      </nav>

      <div
        className={[
          "mt-auto pt-5 border-t border-forest/10 flex flex-col gap-2",
          collapsed ? "items-center" : "",
        ].join(" ")}
      >
        {!collapsed ? (
          <>
            <p className="px-2 text-xs text-mute m-0">Yield → verified UGC</p>
            <Link
              href="/"
              className="px-2 inline-flex items-center gap-1 text-xs font-semibold text-forest hover:underline underline-offset-2"
            >
              Marketing site <ArrowRight className="size-3.5" aria-hidden />
            </Link>
            <div className="flex items-center gap-1 px-1">
              <a
                href={links.x}
                target="_blank"
                rel="noopener noreferrer"
                aria-label="Follow @Mezucate on X"
                title="Follow @Mezucate on X"
                className="grid place-items-center size-8 rounded-full text-mute hover:bg-sage/20 hover:text-forest"
              >
                <XIcon />
              </a>
              <a
                href={links.github}
                target="_blank"
                rel="noopener noreferrer"
                aria-label="Mezucate on GitHub"
                title="Mezucate on GitHub"
                className="grid place-items-center size-8 rounded-full text-mute hover:bg-sage/20 hover:text-forest"
              >
                <GitHubIcon />
              </a>
            </div>
          </>
        ) : (
          <>
            <a
              href={links.x}
              target="_blank"
              rel="noopener noreferrer"
              title="Follow @Mezucate on X"
              aria-label="Follow @Mezucate on X"
              className="grid place-items-center size-9 rounded-full text-mute hover:bg-sage/20 hover:text-forest"
            >
              <XIcon className="size-3.5" />
            </a>
            <Link
              href="/"
              title="Marketing site"
              className="grid place-items-center size-9 rounded-full text-mute hover:bg-sage/20 hover:text-forest"
              aria-label="Marketing site"
            >
              <ArrowLeft className="size-4" aria-hidden />
            </Link>
          </>
        )}
      </div>
    </aside>
  );
}
