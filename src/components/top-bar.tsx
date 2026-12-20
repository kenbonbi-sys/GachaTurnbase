"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { useGame } from "@/lib/game-context";
import { GemCount } from "./gem-count";
import { PixelIcon } from "./pixel-icon";

const NAV = [
  { href: "/gacha", label: "Summon" },
  { href: "/roster", label: "Collection" },
  { href: "/battle", label: "Battle" },
];
// Admin now lives inside Settings (the gear at the top right).

export function TopBar() {
  const { player, mode } = useGame();
  const pathname = usePathname();
  // Settings and its Admin pages are quiet: no game links or gems, only the title (back to the lobby),
  // the name and the gear.
  const inSettings = pathname.startsWith("/settings") || pathname.startsWith("/admin");

  return (
    <header className="sticky top-0 z-20 bg-ink/90 backdrop-blur border-b-4 border-ink">
      <div className="max-w-6xl mx-auto px-4 min-h-16 py-3 flex flex-wrap items-center gap-3 md:gap-6">
        <Link href="/home" className="pixel-title text-[.65rem] sm:text-sm text-ssr tracking-wider">
          ANIME BATTLE
        </Link>
        {!inSettings && <nav className="flex max-md:order-last max-md:w-full flex-wrap gap-4 font-pixel text-[0.6rem]">
          {NAV.map((n) => (
            <Link
              key={n.href}
              href={n.href}
              className={pathname.startsWith(n.href) ? "text-gem" : "text-muted hover:text-text"}
            >
              {n.label}
            </Link>
          ))}
        </nav>}
        {/* Right side, left to right: gems · player name (or GUEST) · settings gear */}
        <div className="ml-auto flex items-center gap-3 sm:gap-4 min-w-0">
          {mode === "offline" && (
            <span
              className="font-pixel text-[0.5rem] text-energy border-2 border-energy px-2 py-1"
              title="Supabase is not configured: progress is saved in this browser only"
            >
              OFFLINE MOCK
            </span>
          )}
          {player && !inSettings && <GemCount value={player.gems} />}
          {player?.isGuest ? (
            <Link
              href="/settings"
              className="font-pixel text-[0.55rem] text-text bg-crimson px-2 py-1 shadow-[0_0_0_2px_#0b0a14] shrink-0"
              title="Playing as a guest: register in Settings to keep your save"
            >
              GUEST
            </Link>
          ) : (
            player?.username && (
              <Link href="/settings" className="font-pixel text-[0.55rem] text-text truncate max-w-[6rem] sm:max-w-[10rem]" title={player.username}>
                {player.username}
              </Link>
            )
          )}
          <Link
            href="/settings"
            aria-label="Settings"
            title="Settings"
            aria-current={pathname.startsWith("/settings") ? "page" : undefined}
            className={`shrink-0 grid place-items-center w-10 h-10 ${
              pathname.startsWith("/settings") ? "bg-panel" : "opacity-80 hover:opacity-100"
            }`}
          >
            <PixelIcon name="admin" className="w-7 h-7" />
          </Link>
        </div>
      </div>
    </header>
  );
}
