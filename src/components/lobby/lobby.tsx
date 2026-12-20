"use client";

import Link from "next/link";
import { pixelDisplay as font } from "@/components/pixel-font";
import { useEffect, useState } from "react";
import { LobbyTheme, PixelIcon, useArtwork } from "@/components/pixel-icon";
import { Sprite } from "@/components/sprite";
import { scaledStats } from "@/game/battle/engine";
import { BANNERS } from "@/game/data/banners";
import { CHARACTER_LIST, getCharacter } from "@/game/data/characters";
import { STAGES } from "@/game/data/stages";
import { STAR2_GEMS, STAR3_GEMS } from "@/game/progression";
import type { OwnedCharacter } from "@/game/types";
import type { PlayerData } from "@/lib/api/types";
import { useGame } from "@/lib/game-context";
import { slots, type Theme } from "@/lib/lobby-assets";
import s from "./lobby.module.css";

const banner = BANNERS[0];
const rarityOrder = { UR: 3, SSR: 2, SR: 1, R: 0 } as const;

function power(o: OwnedCharacter) {
  const stats = scaledStats(o.characterId, o.level, o.dupes);
  return Math.round(stats.hp / 4 + stats.atk * 2 + stats.def * 2 + stats.spd);
}

function formatK(n: number) {
  return n >= 10_000 ? (n / 1000).toFixed(1) + "K" : n.toLocaleString("en-US");
}

function PlayerCard({ player, leader, offline }: { player: PlayerData; leader?: OwnedCharacter; offline: boolean }) {
  const total = player.roster.reduce((sum, o) => sum + power(o), 0);
  const maxPower = CHARACTER_LIST.reduce(
    (sum, c) => sum + power(player.roster.find(o => o.characterId === c.id) ?? { characterId: c.id, level: 1, dupes: 0, xp: 0 }),
    0,
  );
  return (
    <Link href="/roster" className={s.player}>
      <span className={s.portrait}>
        {leader && <Sprite characterId={leader.characterId} height="310%" />}
        {offline && <small>OFFLINE</small>}
      </span>
      <span className={s.stats}>
        <span><span className={s.name}>{player.isGuest ? "GUEST" : player.username ?? player.displayName}</span><em>{player.roster.length}/{CHARACTER_LIST.length}</em></span>
        <span><PixelIcon name="sword" /><strong>{formatK(total)}</strong>
          <span className={s.power}><i style={{ width: Math.min(100, total / maxPower * 100) + "%" }} /></span>
        </span>
      </span>
    </Link>
  );
}

function Currencies({ gems, guest }: { gems: number; guest: boolean }) {
  const news = [
    // Guests first: their save is deleted after 7 days without playing unless they register.
    ...(guest ? ["Guest save: register in Account to keep it!"] : []),
    "Clear new stages to earn gems!",
    "SSR rate " + Math.round(banner.ssrRate * 100) + "% · Guaranteed at " + banner.hardPity + " pulls!",
    "Featured: " + banner.featured.map(id => getCharacter(id).name).join(" & "),
  ];
  const [index, setIndex] = useState(0);
  useEffect(() => {
    const timer = setInterval(() => setIndex(i => (i + 1) % news.length), 6000);
    return () => clearInterval(timer);
  }, [news.length]);
  return (
    <section className={s.currencies}>
      <div className={s.balance}>
        <PixelIcon name="gem" /><span title={gems.toLocaleString("en-US")}>{formatK(gems)}</span>
        <Link href="/battle" aria-label="Clear stages to earn gems"><PixelIcon name="plus" /></Link>
      </div>
      <Link href="/gacha" className={s.pulls}>
        <PixelIcon name="star" /><strong>{formatK(Math.floor(gems / banner.costPerPull))}</strong> PULLS
      </Link>
      <div className={s.news}><PixelIcon name="speaker" /><span>{news[index]}</span></div>
    </section>
  );
}

function Chapter({ player }: { player: PlayerData }) {
  const cleared = new Set(player.clearedStages);
  const next = STAGES.find(stage => !cleared.has(stage.id));
  // Stars over the whole chapter (3 per stage); the gems shown are for your next star on the next stage to play.
  const stars = STAGES.reduce((sum, stage) => sum + (player.stageStars[stage.id] ?? 0), 0);
  const target = next ?? STAGES.find(stage => (player.stageStars[stage.id] ?? 0) < 3);
  const best = target ? player.stageStars[target.id] ?? 0 : 3;
  const gems = !target ? 0 : best < 1 ? target.firstClearGems : best < 2 ? STAR2_GEMS : STAR3_GEMS;
  return (
    <Link href="/battle" className={s.chapter}>
      <span className={s.details}>
        <span><PixelIcon name="chapter" /><strong>CHAPTER 1 REWARDS</strong></span>
        {next ? "Stage " + next.id + " · " + next.name : "Chapter complete!"}
        <span className={s.steps}>
          <span>{STAGES.map(stage => <i key={stage.id} data-done={cleared.has(stage.id)} />)}</span>
          <span title="Stars earned in this chapter">★ {stars}/{STAGES.length * 3}</span>
        </span>
      </span>
      <span className={s.reward}><PixelIcon name="gem" />{gems > 0 ? gems : "✓"}</span>
      <PixelIcon name="arrow" />
    </Link>
  );
}

function Banner({ player }: { player: PlayerData }) {
  const pity = player.pity[banner.id] ?? 0;
  return (
    <Link href="/gacha" className={s.banner}>
      <div className={s.featured}>{banner.featured.map(id => <Sprite key={id} characterId={id} height="145%" />)}</div>
      <div className={s.promo}>
        <span>LIMITED SUMMON</span>
        <h2>{banner.name}</h2>
        <div>SSR Pity &nbsp; {pity}/{banner.hardPity}</div>
        <span className={s.meter}><i style={{ width: pity / banner.hardPity * 100 + "%" }} /></span>
      </div>
    </Link>
  );
}

function Hero({ roster }: { roster: OwnedCharacter[] }) {
  const [index, setIndex] = useState(0);
  const current = roster[index % roster.length];
  if (!current) return null;
  const c = getCharacter(current.characterId);
  return (
    <>
      <button className={s.hero} title={roster.length > 1 ? "Tap to switch character" : c.name}
        onClick={() => setIndex(i => (i + 1) % roster.length)}>
        <span className="anim-idle"><Sprite key={c.id} characterId={c.id} height="100%" className="anim-reveal" /></span>
      </button>
      <div className={s.caption}>
        <div><span data-rarity={c.rarity}>{c.rarity}</span>{c.name}<em>Lv. {current.level}</em></div>
        <div>{c.title}{roster.length > 1 && " · " + (index % roster.length + 1) + "/" + roster.length}</div>
      </div>
    </>
  );
}

export function LobbyView({ player, theme, offline = false }: {
  player: PlayerData; theme: Theme; offline?: boolean;
}) {
  const [toast, setToast] = useState("");
  useEffect(() => {
    if (!toast) return;
    const timer = setTimeout(() => setToast(""), 1600);
    return () => clearTimeout(timer);
  }, [toast]);
  const roster = [...player.roster].sort((a, b) =>
    rarityOrder[getCharacter(b.characterId).rarity] - rarityOrder[getCharacter(a.characterId).rarity] || power(b) - power(a));
  return (
    <LobbyTheme.Provider value={theme}>
      <div className={s.scene + " " + font.className}>
        <PixelIcon name="background" className={s.backdrop} />
        <PlayerCard player={player} leader={roster[0]} offline={offline} />
        <Currencies gems={player.gems} guest={player.isGuest} />
        <nav className={s.nav}>
          <Link href="/battle"><PixelIcon name="battle" />Battle
            {STAGES.some(stage => !player.clearedStages.includes(stage.id)) && <PixelIcon name="alert" className={s.alert} />}
          </Link>
          {/* The "Login" slot opens the account (register / log in / log out) in Settings. */}
          <Link href="/settings#account" title={slots.login}><PixelIcon name="login" />{slots.login}</Link>
          {(["event", "shop", "mail"] as const).map(key => (
            <button key={key} onClick={() => setToast(slots[key] + ": coming soon!")}>
              <PixelIcon name={key} />{slots[key]}<PixelIcon name="lock" className={s.lock} />
            </button>
          ))}
          {/* The old "Admin" slot is the Settings gear; the admin link is inside Settings. */}
          <Link href="/settings" title={slots.admin}><PixelIcon name="admin" />{slots.admin}</Link>
        </nav>
        <Chapter player={player} />
        <Hero roster={roster} />
        <Banner player={player} />
        <nav className={s.actions}>
          <Link href="/roster" className={s.team} title="Collection & skills"><PixelIcon name="team" />TEAM</Link>
          <Link href="/gacha" className={s.summon} title={banner.costPerPull + " gems / pull"}>
            <PixelIcon name="summon" />SUMMON
            {player.gems >= banner.costPerPull && <PixelIcon name="alert" className={s.alert} />}
          </Link>
          <Link href="/battle" className={s.adventure} title="Story stages">
            <PixelIcon name="adventure" />ADVENTURE <span>››</span>
          </Link>
        </nav>
        {toast && <div className={s.toast} role="status">{toast}</div>}
      </div>
    </LobbyTheme.Provider>
  );
}

export function Lobby() {
  const { player, mode, error, refresh } = useGame();
  const theme = useArtwork(mode);

  return (
    <main className={s.viewport}>
      {error || !player ? (
        <div className={s.loading}>
          <PixelIcon name="background" className={s.backdrop} />
          {error ? <div className="pixel-panel p-6 space-y-4">
            <h1 className="font-pixel text-xs text-crimson">CONNECTION ERROR</h1>
            <p>{error}</p>
            <button className="pixel-btn" onClick={() => void refresh()}>Retry</button>
          </div> : <p className="pixel-title anim-blink text-ssr">LOADING...</p>}
        </div>
      ) : <LobbyView theme={theme} player={player} offline={mode === "offline"} />}
    </main>
  );
}
