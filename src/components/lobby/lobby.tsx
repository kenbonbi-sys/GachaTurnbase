"use client";

import Link from "next/link";
import { useEffect, useState } from "react";
import { GemIcon } from "@/components/gem-count";
import { PixelIcon, type IconName } from "@/components/pixel-icon";
import { Sprite } from "@/components/sprite";
import { scaledStats } from "@/game/battle/engine";
import { BANNERS } from "@/game/data/banners";
import { CHARACTER_LIST, getCharacter } from "@/game/data/characters";
import { STAGES } from "@/game/data/stages";
import type { OwnedCharacter } from "@/game/types";
import type { PlayerData } from "@/lib/api/types";
import { useGame } from "@/lib/game-context";
import { LobbyScene } from "./lobby-scene";

const BANNER = BANNERS[0];
const RARITY_ORDER = { SSR: 2, SR: 1 } as const;

function power(o: OwnedCharacter) {
  const s = scaledStats(o.characterId, o.level, o.dupes);
  return Math.round(s.hp / 4 + s.atk * 2 + s.def * 2 + s.spd);
}

function formatK(n: number) {
  return n >= 10_000 ? `${(n / 1000).toFixed(1)}K` : n.toLocaleString("en-US");
}

/** Owned characters, best first: SSR before SR, then by power. */
function sortedRoster(player: PlayerData) {
  return [...player.roster].sort(
    (a, b) =>
      RARITY_ORDER[getCharacter(b.characterId).rarity] - RARITY_ORDER[getCharacter(a.characterId).rarity] ||
      power(b) - power(a),
  );
}

// ------------------------------------------------------------------ small pieces

function RedDot() {
  return (
    <span className="absolute -top-1.5 -right-1.5 z-10 flex h-4 w-4 items-center justify-center bg-crimson font-pixel text-[0.45rem] text-text shadow-[0_0_0_2px_#0b0a14]">
      !
    </span>
  );
}

function HudPanel({ className = "", children }: { className?: string; children: React.ReactNode }) {
  return (
    <div className={`bg-ink/70 backdrop-blur-sm shadow-[0_0_0_3px_#0b0a14,inset_0_0_0_2px_#4b438066] ${className}`}>
      {children}
    </div>
  );
}

function PlayerCard({ player, mode }: { player: PlayerData; mode: "online" | "offline" }) {
  const leader = sortedRoster(player)[0];
  const total = player.roster.reduce((sum, o) => sum + power(o), 0);
  // Bar fills toward the power of a fully collected roster at the same levels.
  const maxPower = CHARACTER_LIST.reduce(
    (sum, c) => sum + power(player.roster.find((o) => o.characterId === c.id) ?? { characterId: c.id, level: 1, dupes: 0 }),
    0,
  );

  return (
    <Link href="/roster" className="group flex items-center gap-3">
      <div className="relative h-16 w-16 shrink-0 overflow-hidden bg-panel-light shadow-[0_0_0_3px_#0b0a14,0_0_0_5px_#ffc94d]">
        {leader && (
          <div className="absolute left-1/2 top-0 -translate-x-1/2">
            <Sprite characterId={leader.characterId} height={190} />
          </div>
        )}
        <span className="absolute bottom-0 left-0 bg-ink/80 px-1 font-pixel text-[0.45rem] text-ssr">
          {player.roster.length}/{CHARACTER_LIST.length}
        </span>
      </div>
      <HudPanel className="min-w-0 flex-1 px-3 py-2 group-hover:brightness-110">
        <div className="flex items-center gap-2">
          <span className="truncate font-pixel text-[0.6rem] text-text">{player.displayName}</span>
          {mode === "offline" && (
            <span className="font-pixel text-[0.4rem] text-energy border border-energy px-1">OFFLINE</span>
          )}
        </div>
        <div className="mt-2 flex items-center gap-2">
          <PixelIcon name="sword" size={14} />
          <div className="relative h-3 flex-1 bg-ink shadow-[0_0_0_2px_#0b0a14]">
            <div
              className="h-full bg-[linear-gradient(to_bottom,#ff8a5c,#e0344b)]"
              style={{ width: `${Math.min(100, (total / maxPower) * 100)}%` }}
            />
          </div>
          <span className="font-pixel text-[0.55rem] text-ssr">{formatK(total)}</span>
        </div>
      </HudPanel>
    </Link>
  );
}

function CurrencyBar({ gems }: { gems: number }) {
  const pulls = Math.floor(gems / BANNER.costPerPull);
  return (
    <div className="flex flex-wrap justify-center gap-3">
      <HudPanel className="flex items-center gap-2 py-1 pl-2 pr-1">
        <GemIcon size={18} />
        <span className="min-w-16 font-pixel text-[0.6rem] text-gem">{gems.toLocaleString("en-US")}</span>
        <Link
          href="/battle"
          title="Clear stages to earn gems"
          className="flex h-6 w-6 items-center justify-center bg-hp font-pixel text-xs text-ink shadow-[0_0_0_2px_#0b0a14] hover:brightness-110"
        >
          +
        </Link>
      </HudPanel>
      <HudPanel className="flex items-center gap-2 py-1 pl-2 pr-3" >
        <PixelIcon name="star" size={18} />
        <span className="font-pixel text-[0.6rem] text-ssr">{pulls}</span>
        <span className="font-pixel text-[0.45rem] text-muted">PULLS</span>
      </HudPanel>
    </div>
  );
}

function Ticker() {
  const news = [
    `Banner ${BANNER.name}: SSR rate ${Math.round(BANNER.ssrRate * 100)}%, guaranteed SSR every ${BANNER.hardPity} pulls!`,
    `Featured: ${BANNER.featured.map((id) => getCharacter(id).name).join(" & ")}`,
    `Clear Adventure stages for first-clear gems`,
  ].join("   ✦   ");
  return (
    <HudPanel className="flex items-center gap-2 overflow-hidden px-2 py-1">
      <PixelIcon name="speaker" size={16} className="shrink-0" />
      <div className="relative flex-1 overflow-hidden">
        {/* Two identical copies: sliding by half the width loops seamlessly. */}
        <p className="anim-marquee whitespace-nowrap text-lg leading-none text-text">
          {[0, 1].map((i) => (
            <span key={i} aria-hidden={i === 1} className="pr-16">
              {news}
            </span>
          ))}
        </p>
      </div>
    </HudPanel>
  );
}

interface IconLink {
  icon: IconName;
  label: string;
  href?: string;
  dot?: boolean;
}

function IconGrid({ items, onSoon }: { items: IconLink[]; onSoon(label: string): void }) {
  return (
    <div className="grid grid-cols-4 gap-x-2 gap-y-3 md:grid-cols-3 lg:grid-cols-4">
      {items.map((it) => {
        const inner = (
          <>
            <span className="relative flex h-12 w-12 items-center justify-center bg-panel/80 shadow-[0_0_0_3px_#0b0a14,inset_0_-4px_0_#00000055,inset_0_3px_0_#ffffff22] transition group-hover:-translate-y-0.5 group-hover:brightness-125">
              <PixelIcon name={it.icon} size={30} className={it.href ? undefined : "opacity-50 grayscale"} />
              {it.dot && <RedDot />}
              {!it.href && (
                <span className="absolute -top-1.5 -left-1.5 bg-panel-light px-0.5 font-pixel text-[0.35rem] text-muted shadow-[0_0_0_2px_#0b0a14]">
                  SOON
                </span>
              )}
            </span>
            <span className="text-center text-base leading-none text-text [text-shadow:2px_2px_0_#0b0a14,-1px_-1px_0_#0b0a14,1px_-1px_0_#0b0a14,-1px_1px_0_#0b0a14]">
              {it.label}
            </span>
          </>
        );
        const cls = "group flex flex-col items-center gap-1.5";
        return it.href ? (
          <Link key={it.label} href={it.href} className={cls}>
            {inner}
          </Link>
        ) : (
          <button key={it.label} type="button" className={`${cls} cursor-pointer`} onClick={() => onSoon(it.label)}>
            {inner}
          </button>
        );
      })}
    </div>
  );
}

function ChapterRewards({ player }: { player: PlayerData }) {
  const cleared = new Set(player.clearedStages);
  const next = STAGES.find((s) => !cleared.has(s.id));
  const done = STAGES.filter((s) => cleared.has(s.id)).length;
  return (
    <Link href="/battle" className="group block">
      <p className="pixel-title mb-1 text-[0.5rem] text-ssr">CHAPTER 1 REWARDS</p>
      <HudPanel className="relative flex items-center gap-3 p-2 group-hover:brightness-110">
        {next && <RedDot />}
        <span className="flex h-12 w-12 shrink-0 flex-col items-center justify-center bg-[linear-gradient(135deg,#6a3488,#2d1f5e)] shadow-[0_0_0_2px_#0b0a14,0_0_0_4px_#b388ff]">
          <GemIcon size={20} />
          <span className="font-pixel text-[0.45rem] text-gem">{next?.firstClearGems ?? "✓"}</span>
        </span>
        <span className="min-w-0 flex-1">
          <span className="block truncate text-lg leading-none text-text">
            {next ? `Stage ${next.id} · ${next.name}` : "Chapter complete!"}
          </span>
          <span className="mt-1.5 flex items-center gap-2">
            <span className="relative h-2.5 flex-1 bg-ink shadow-[0_0_0_2px_#0b0a14]">
              <span
                className="absolute inset-y-0 left-0 bg-[linear-gradient(to_bottom,#ffe08a,#f0a93c)]"
                style={{ width: `${(done / STAGES.length) * 100}%` }}
              />
            </span>
            <span className="font-pixel text-[0.45rem] text-muted">
              {done}/{STAGES.length}
            </span>
          </span>
        </span>
        <span className="font-pixel text-xs text-ssr">▶</span>
      </HudPanel>
    </Link>
  );
}

function BannerCard({ player }: { player: PlayerData }) {
  const pity = player.pity[BANNER.id] ?? 0;
  return (
    <Link
      href="/gacha"
      className="group relative block h-28 overflow-hidden bg-[linear-gradient(110deg,#3b1f6e_0%,#7a2a6a_55%,#f08a5d_100%)] shadow-[0_0_0_3px_#0b0a14,inset_0_0_0_2px_#ffc94d88] hover:brightness-110"
    >
      <div className="absolute -bottom-3 right-0 flex items-end">
        {BANNER.featured.map((id, i) => (
          <Sprite key={id} characterId={id} height={i === 0 ? 120 : 132} className={i === 0 ? "-mr-6" : ""} />
        ))}
      </div>
      <div className="relative p-2">
        <p className="font-pixel text-[0.4rem] text-ssr">LIMITED SUMMON</p>
        <p className="pixel-title mt-1 text-[0.65rem] leading-tight text-text">
          {BANNER.name.split(" ").map((w) => (
            <span key={w} className="block">
              {w}
            </span>
          ))}
        </p>
        <p className="mt-2 inline-block bg-ink/80 px-1 font-pixel text-[0.4rem] text-gem">
          SSR PITY {pity}/{BANNER.hardPity}
        </p>
      </div>
    </Link>
  );
}

interface ModeCardProps {
  href: string;
  label: string;
  sub: string;
  characterId?: string;
  bg: string;
  dot?: boolean;
  big?: boolean;
}

function ModeCard({ href, label, sub, characterId, bg, dot, big }: ModeCardProps) {
  return (
    <Link href={href} className={`group relative block ${big ? "h-24 md:h-28" : "h-20 md:h-24"}`}>
      <div
        className="absolute inset-0 -skew-x-12 overflow-hidden shadow-[0_0_0_3px_#0b0a14,inset_0_0_0_2px_#ffffff44] transition group-hover:brightness-110 group-active:translate-y-0.5"
        style={{ background: bg }}
      >
        <div className="absolute inset-0 skew-x-12 bg-[repeating-linear-gradient(90deg,#ffffff10_0_2px,transparent_2px_8px)]" />
      </div>
      {characterId && (
        <div className="pointer-events-none absolute -top-6 right-1 bottom-0 flex items-end overflow-hidden opacity-90">
          <Sprite characterId={characterId} height={big ? 128 : 120} />
        </div>
      )}
      <div className="relative flex h-full flex-col items-start justify-end p-3 pl-4">
        <span className={`pixel-title leading-none text-text ${big ? "text-sm md:text-base" : "text-sm md:text-base"}`}>
          {label}
        </span>
        <span className="mt-1 bg-ink/60 px-1 font-pixel text-[0.4rem] text-text">{sub}</span>
      </div>
      {dot && <RedDot />}
    </Link>
  );
}

function Hero({ player }: { player: PlayerData }) {
  const roster = sortedRoster(player);
  const [index, setIndex] = useState(0);
  const current = roster[index % roster.length];
  if (!current) return null;
  const c = getCharacter(current.characterId);

  return (
    <div className="relative flex h-full min-h-72 flex-col items-center justify-end">
      {/* Aura */}
      <div
        className={`absolute bottom-10 left-1/2 aspect-square w-[min(80%,420px)] -translate-x-1/2 rounded-full blur-2xl ${
          c.rarity === "SSR" ? "bg-ssr/25" : "bg-sr/25"
        }`}
      />
      <button
        type="button"
        title={roster.length > 1 ? "Tap to switch character" : c.name}
        onClick={() => setIndex((i) => (i + 1) % roster.length)}
        className="relative z-10 cursor-pointer"
      >
        <span className="block anim-idle">
          <Sprite key={c.id} characterId={c.id} height="clamp(220px, 48vh, 440px)" className="anim-reveal" />
        </span>
        {/* Platform */}
        <span className="absolute -bottom-2 left-1/2 -z-10 h-5 w-[130%] -translate-x-1/2 bg-ink/60 [clip-path:polygon(8%_0,92%_0,100%_50%,92%_100%,8%_100%,0_50%)]" />
      </button>
      <div className="relative z-10 mt-4 flex items-center gap-2 bg-ink/75 px-3 py-1 shadow-[0_0_0_3px_#0b0a14]">
        <span className={`font-pixel text-[0.55rem] rarity-${c.rarity}`}>{c.rarity}</span>
        <span className="pixel-title text-[0.65rem] text-text">{c.name}</span>
        <span className="text-lg leading-none text-muted">
          Lv.{current.level} · {c.title}
        </span>
        {roster.length > 1 && (
          <span className="font-pixel text-[0.4rem] text-muted">
            {(index % roster.length) + 1}/{roster.length}
          </span>
        )}
      </div>
    </div>
  );
}

// ------------------------------------------------------------------ lobby

export function Lobby() {
  const { player, mode, error, refresh } = useGame();
  const [toast, setToast] = useState<string | null>(null);

  useEffect(() => {
    if (!toast) return;
    const t = setTimeout(() => setToast(null), 1600);
    return () => clearTimeout(t);
  }, [toast]);

  const canPull = (player?.gems ?? 0) >= BANNER.costPerPull;
  const stageLeft = player ? STAGES.some((s) => !player.clearedStages.includes(s.id)) : false;
  const ssrOwned = player?.roster.find((o) => getCharacter(o.characterId).rarity === "SSR")?.characterId;

  const icons: IconLink[] = [
    { icon: "star", label: "Summon", href: "/gacha", dot: canPull },
    { icon: "cards", label: "Team", href: "/roster" },
    { icon: "sword", label: "Battle", href: "/battle", dot: stageLeft },
    { icon: "gift", label: "Event" },
    { icon: "bag", label: "Shop" },
    { icon: "calendar", label: "Login" },
    { icon: "mail", label: "Mail" },
    // The admin page is reachable on the deployed site too, but only linked while developing.
    ...(process.env.NODE_ENV === "development" ? [{ icon: "gear", label: "Admin", href: "/admin" } as IconLink] : []),
  ];

  return (
    <div className="relative min-h-dvh w-full overflow-x-hidden md:h-dvh md:overflow-hidden">
      <LobbyScene />

      {error ? (
        <div className="relative z-10 flex min-h-dvh items-center justify-center p-4">
          <HudPanel className="max-w-lg space-y-4 p-6 text-center">
            <p className="font-pixel text-xs text-crimson">CONNECTION ERROR</p>
            <p className="text-muted">{error}</p>
            <button className="pixel-btn" onClick={() => void refresh()}>
              Retry
            </button>
          </HudPanel>
        </div>
      ) : !player ? (
        <div className="relative z-10 flex min-h-dvh flex-col items-center justify-center gap-4">
          <h1 className="pixel-title text-3xl text-ssr md:text-5xl">ANIME BATTLE</h1>
          <p className="anim-blink font-pixel text-xs text-muted">LOADING...</p>
        </div>
      ) : (
        <div className="lobby-grid relative z-10 grid h-full gap-4 p-3 md:p-4">
          <div className="[grid-area:player] md:max-w-80">
            <PlayerCard player={player} mode={mode} />
          </div>

          <div className="space-y-2 [grid-area:top]">
            <CurrencyBar gems={player.gems} />
            <Ticker />
          </div>

          <div className="[grid-area:icons] md:justify-self-end">
            <IconGrid items={icons} onSoon={(label) => setToast(`${label}: coming soon!`)} />
          </div>

          <div className="flex flex-col justify-between gap-4 [grid-area:left] md:max-w-80">
            <ChapterRewards player={player} />
            <BannerCard player={player} />
          </div>

          <div className="min-h-0 [grid-area:hero]">
            <Hero player={player} />
          </div>

          <div className="grid grid-cols-2 gap-x-5 gap-y-4 self-end px-3 [grid-area:modes] md:pl-6">
            <div className="col-span-2">
              <ModeCard
                href="/roster"
                label="TEAM"
                sub="Collection & skills"
                characterId={player.roster[0]?.characterId}
                bg="linear-gradient(100deg,#1f6f5a,#3fb57d)"
              />
            </div>
            <ModeCard
              href="/gacha"
              label="SUMMON"
              sub={`${BANNER.costPerPull} gems / pull`}
              characterId={BANNER.featured[1]}
              bg="linear-gradient(100deg,#6a2a8a,#d0508a)"
              dot={canPull}
              big
            />
            <ModeCard
              href="/battle"
              label="ADVENTURE"
              sub="Story stages"
              characterId={ssrOwned ?? BANNER.featured[0]}
              bg="linear-gradient(100deg,#b0302f,#f08a3c)"
              dot={stageLeft}
              big
            />
          </div>
        </div>
      )}

      {toast && (
        <div className="pointer-events-none fixed left-1/2 top-1/3 z-30 -translate-x-1/2 bg-ink/90 px-4 py-3 font-pixel text-[0.6rem] text-ssr shadow-[0_0_0_3px_#ffc94d] anim-reveal">
          {toast}
        </div>
      )}
    </div>
  );
}
