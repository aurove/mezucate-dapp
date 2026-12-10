"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { APP_NAV } from "./nav";

export function AppTabBar() {
  const pathname = usePathname();

  return (
    <nav
      aria-label="Primary"
      className="md:hidden fixed inset-x-0 bottom-0 z-30 grid grid-cols-5 gap-0.5 border-t border-forest/10 bg-cream-2/95 backdrop-blur-md px-1.5 pt-2 pb-[calc(0.5rem+env(safe-area-inset-bottom,0px))]"
    >
      {APP_NAV.map((item) => {
        const active =
          pathname === item.href || pathname.startsWith(`${item.href}/`);
        return (
          <Link
            key={item.key}
            href={item.href}
            data-active={active ? "true" : "false"}
            className={[
              "flex flex-col items-center justify-center gap-1 min-h-[52px] rounded-xl text-[10px] font-semibold",
              active
                ? "bg-sage/25 text-forest"
                : "text-mute hover:text-forest",
            ].join(" ")}
          >
            <span className="text-base leading-none" aria-hidden>
              {item.icon}
            </span>
            <span>{item.label}</span>
          </Link>
        );
      })}
    </nav>
  );
}
