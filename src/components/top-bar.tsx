"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { useGame } from "@/lib/game-context";
import { GemCount } from "./gem-count";

const NAV = [
  { href: "/gacha", label: "Summon" },
  { href: "/roster", label: "Collection" },
  { href: "/battle", label: "Battle" },
  // The admin page only works with `npm run dev`, so the link is hidden in production.
  ...(process.env.NODE_ENV === "development" ? [{ href: "/admin", label: "Admin" }] : []),
];

export function TopBar() {
  const { player, mode } = useGame();
  const pathname = usePathname();

  return (
    <header className="sticky top-0 z-20 bg-ink/90 backdrop-blur border-b-4 border-ink">
      <div className="max-w-6xl mx-auto px-4 min-h-16 py-3 flex flex-wrap items-center gap-3 md:gap-6">
        <Link href="/home" className="pixel-title text-[.65rem] sm:text-sm text-ssr tracking-wider">
          ANIME BATTLE
        </Link>
        <nav className="flex max-md:order-last max-md:w-full flex-wrap gap-4 font-pixel text-[0.6rem]">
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
          {player?.isGuest ? (
            <Link
              href="/settings"
              className="font-pixel text-[0.55rem] text-text bg-crimson px-2 py-1 shadow-[0_0_0_2px_#0b0a14]"
              title="Playing as a guest: register in Settings to keep your save"
            >
              GUEST
            </Link>
          ) : (
            player?.username && (
              <Link href="/settings" className="font-pixel text-[0.55rem] text-text truncate max-w-[10rem]" title={player.username}>
                {player.username}
              </Link>
            )
          )}
        </div>
      </div>
    </header>
  );
}
