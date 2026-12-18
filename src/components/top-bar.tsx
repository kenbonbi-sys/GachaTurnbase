"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { useGame } from "@/lib/game-context";
import { GemCount } from "./gem-count";

const NAV = [
  { href: "/gacha", label: "Summon" },
  { href: "/roster", label: "Collection" },
  { href: "/battle", label: "Battle" },
];

export function TopBar() {
  const { player, mode } = useGame();
  const pathname = usePathname();

  return (
    <header className="sticky top-0 z-20 bg-ink/90 backdrop-blur border-b-4 border-ink">
      <div className="max-w-6xl mx-auto px-4 h-16 flex items-center gap-6">
        <Link href="/" className="pixel-title text-sm text-ssr tracking-wider">
          ANIME BATTLE
        </Link>
        <nav className="flex gap-4 font-pixel text-[0.6rem]">
          {NAV.map((n) => (
            <Link
              key={n.href}
              href={n.href}
              className={pathname.startsWith(n.href) ? "text-gem" : "text-muted hover:text-text"}
            >
              {n.label}
            </Link>
          ))}
        </nav>
        <div className="ml-auto flex items-center gap-4">
          {mode === "offline" && (
            <span
              className="font-pixel text-[0.5rem] text-energy border-2 border-energy px-2 py-1"
              title="Supabase is not configured: progress is saved in this browser only"
            >
              OFFLINE MOCK
            </span>
          )}
          {player && <GemCount value={player.gems} />}
        </div>
      </div>
    </header>
  );
}
