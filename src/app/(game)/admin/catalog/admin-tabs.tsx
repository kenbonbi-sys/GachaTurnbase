"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";

const TABS = [
  { href: "/admin", label: "Lobby & Stats" },
  { href: "/admin/characters", label: "Nhân vật" },
  { href: "/admin/banner", label: "Banner" },
];

export function AdminTabs() {
  const pathname = usePathname();
  return (
    <nav className="flex flex-wrap gap-2 border-b-4 border-ink pb-2" aria-label="Admin">
      {TABS.map((t) => {
        const active = t.href === "/admin" ? pathname === "/admin" : pathname.startsWith(t.href);
        return (
          <Link
            key={t.href}
            href={t.href}
            aria-current={active ? "page" : undefined}
            className={`text-lg leading-none px-3 py-2 border-2 ${active ? "border-ssr text-ssr bg-panel-light" : "border-line text-muted hover:text-text"}`}
          >
            {t.label}
          </Link>
        );
      })}
    </nav>
  );
}
