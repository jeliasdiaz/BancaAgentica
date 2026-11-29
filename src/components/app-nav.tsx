"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import type { ReactNode } from "react";

// The app's navigation: a tab bar where the thumb lands. /aprobar/[id] and /como-funciona hide it so its two
// decision buttons own the bottom of the screen; that page has its own way back to Inicio.

const TABS: { href: string; label: string; icon: ReactNode }[] = [
  {
    href: "/",
    label: "Inicio",
    icon: <path d="M4 10.5 12 4l8 6.5V19a1 1 0 0 1-1 1h-4.5v-5.5h-5V20H5a1 1 0 0 1-1-1v-8.5Z" />,
  },
  {
    href: "/mandato",
    label: "Reglas",
    icon: <path d="M12 3.5 5 6v5.5c0 4.2 2.9 7.6 7 9 4.1-1.4 7-4.8 7-9V6l-7-2.5ZM9 12l2.2 2.2L15.5 10" />,
  },
  {
    href: "/simulador",
    label: "Probar",
    icon: <path d="M8 5.5v13l10-6.5-10-6.5Z" />,
  },
  {
    href: "/conectar",
    label: "Conectar",
    icon: <path d="M10 14a4 4 0 0 0 5.66 0l3-3a4 4 0 0 0-5.66-5.66l-1 1M14 10a4 4 0 0 0-5.66 0l-3 3a4 4 0 0 0 5.66 5.66l1-1" />,
  },
];

export function AppNav() {
  const pathname = usePathname();
  if (pathname.startsWith("/aprobar") || pathname.startsWith("/como-funciona")) return null;

  return (
    <>
      <div aria-hidden className="h-[calc(4.5rem+env(safe-area-inset-bottom))]" />
      <nav
        aria-label="Principal"
        className="fixed inset-x-0 bottom-0 z-10 border-t border-line bg-surface/95 pb-[env(safe-area-inset-bottom)] backdrop-blur-md"
      >
        <ul className="mx-auto grid max-w-xl grid-cols-4">
          {TABS.map((tab) => {
            const active = tab.href === "/" ? pathname === "/" : pathname.startsWith(tab.href);
            return (
              <li key={tab.href}>
                <Link
                  href={tab.href}
                  aria-current={active ? "page" : undefined}
                  className={`group flex h-16 flex-col items-center justify-center gap-1 rounded-xl text-xs no-underline transition-colors ${
                    active ? "font-semibold text-accent" : "font-medium text-ink-2 hover:text-ink"
                  }`}
                >
                  <span
                    aria-hidden
                    className={`grid h-8 w-14 place-items-center rounded-full transition-colors ${
                      active ? "bg-accent-tint" : "group-hover:bg-line/60"
                    }`}
                  >
                  <svg
                    viewBox="0 0 24 24"
                    fill="none"
                    stroke="currentColor"
                    strokeWidth="1.75"
                    strokeLinecap="round"
                    strokeLinejoin="round"
                    aria-hidden
                    className="size-6"
                  >
                    {tab.icon}
                  </svg>
                  </span>
                  {tab.label}
                </Link>
              </li>
            );
          })}
        </ul>
      </nav>
    </>
  );
}
