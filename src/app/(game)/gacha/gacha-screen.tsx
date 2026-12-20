"use client";

import { useState } from "react";
import { GemIcon } from "@/components/gem-count";
import { Sprite } from "@/components/sprite";
import { BANNERS } from "@/game/data/banners";
import { CHARACTERS, getCharacter } from "@/game/data/characters";
import { bannerPool, tierOdds } from "@/game/gacha";
import type { PullResult, Rarity } from "@/game/types";
import { useGame } from "@/lib/game-context";
import { useSettings } from "@/lib/settings";

const RARITY_ORDER: Rarity[] = ["UR", "SSR", "SR", "R"];
const formatPct = (n: number) => `${(n * 100).toFixed(2).replace(/\.?0+$/, "")}%`;

export function GachaScreen() {
  const { player, pull } = useGame();
  const { settings } = useSettings();
  const banner = BANNERS[0];
  const [confirming, setConfirming] = useState(false);
  const [results, setResults] = useState<PullResult[] | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  if (!player) return null;
  const pity = player.pity[banner.id] ?? 0;
  const pool = bannerPool(banner);
  const odds = pool.length > 0 ? tierOdds(banner, pool, 0) : {};
  // Featured characters the game knows and still shows (an admin may have hidden one).
  const featured = banner.featured.flatMap((id) => {
    const c = Object.hasOwn(CHARACTERS, id) ? CHARACTERS[id] : null;
    return c && !c.hidden ? [c] : [];
  });

  const cost10 = banner.costPerPull * 10;

  async function doPull(count: 1 | 10) {
    setConfirming(false);
    setBusy(true);
    setError(null);
    try {
      setResults(await pull(banner.id, count));
    } catch (e) {
      setError(e instanceof Error ? e.message : String(e));
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="space-y-8">
      <section className="pixel-panel p-6 md:p-8 grid md:grid-cols-[1fr_auto] gap-8 items-center overflow-hidden">
        <div className="space-y-4">
          <p className="font-pixel text-[0.55rem] text-muted">LIMITED BANNER</p>
          <h1 className="pixel-title text-xl md:text-2xl text-ssr">{banner.name}</h1>
          {featured.length > 0 && (
            <p>
              Featured:{" "}
              {featured.map((c) => (
                <span key={c.id} className={`rarity-${c.rarity} mr-2`}>
                  ★ {c.name}
                </span>
              ))}
            </p>
          )}
          <ul className="text-muted leading-tight">
            <li>
              {/* Real odds: tiers with no character in the banner are skipped (same rule as the server). */}
              {RARITY_ORDER.filter((r) => odds[r]).map((r, i) => (
                <span key={r}>
                  {i > 0 && " · "}
                  <span className={`rarity-${r}`}>{r}</span> {formatPct(odds[r]!)}
                </span>
              ))}
            </li>
            <li>
              Guaranteed SSR or better within {banner.hardPity} pulls — current pity{" "}
              <span className="text-text">
                {pity}/{banner.hardPity}
              </span>
            </li>
            <li>Duplicates add +5% stats</li>
          </ul>
          {/* "Ask before Summon ×10" setting: show the gems left before spending. */}
          {confirming ? (
            <div
              className="bg-ink/60 p-4 space-y-3"
              role="alertdialog"
              aria-label="Confirm summon"
              onKeyDown={(e) => e.key === "Escape" && setConfirming(false)}
            >
              <p>
                Spend <GemIcon size={12} /> {cost10.toLocaleString("en-US")} on 10 summons? You will have{" "}
                <GemIcon size={12} /> {Math.max(0, player.gems - cost10).toLocaleString("en-US")} left.
              </p>
              <div className="flex flex-wrap gap-6">
                <button className="pixel-btn gold" disabled={busy || player.gems < cost10} onClick={() => void doPull(10)} autoFocus>
                  Summon ×10
                </button>
                <button className="pixel-btn secondary" onClick={() => setConfirming(false)}>
                  Cancel
                </button>
              </div>
            </div>
          ) : (
            <div className="flex flex-wrap gap-6 pt-2">
              <PullButton
                label="Summon ×1"
                cost={banner.costPerPull}
                disabled={busy || player.gems < banner.costPerPull}
                onClick={() => void doPull(1)}
              />
              <PullButton
                label="Summon ×10"
                cost={cost10}
                gold
                disabled={busy || player.gems < cost10}
                onClick={() => (settings.confirmBigSummon ? setConfirming(true) : void doPull(10))}
              />
            </div>
          )}
          {error && <p className="text-crimson">{error}</p>}
        </div>
        <div className="flex items-end justify-center -mb-8">
          {featured.slice(0, 3).map((c, i) => (
            <Sprite key={c.id} characterId={c.id} height={260} flip={i === 0} />
          ))}
        </div>
      </section>

      {results && (
        <section className="space-y-4">
          <h2 className="font-pixel text-xs text-muted">RESULTS</h2>
          <div className="grid grid-cols-2 sm:grid-cols-5 gap-4">
            {results.map((r, i) => (
              <div
                key={i}
                className={`pixel-panel anim-reveal p-3 flex flex-col items-center gap-2 ${
                  r.rarity === "SSR" || r.rarity === "UR" ? "glow-ssr" : ""
                } ${r.rarity === "UR" ? "glow-ur" : ""}`}
                style={{ animationDelay: `${i * 120}ms` }}
              >
                <span className={`font-pixel text-[0.6rem] rarity-${r.rarity}`}>{r.rarity}</span>
                <Sprite characterId={r.characterId} height={110} />
                <span className="leading-none">{getCharacter(r.characterId).name}</span>
                <span className={`font-pixel text-[0.5rem] ${r.isNew ? "text-hp" : "text-muted"}`}>
                  {r.isNew ? "NEW!" : "DUPE +1"}
                </span>
              </div>
            ))}
          </div>
        </section>
      )}
    </div>
  );
}

function PullButton(props: {
  label: string;
  cost: number;
  gold?: boolean;
  disabled: boolean;
  onClick: () => void;
}) {
  return (
    <button
      className={`pixel-btn ${props.gold ? "gold" : ""} flex items-center gap-3`}
      disabled={props.disabled}
      onClick={props.onClick}
    >
      {props.label}
      <span className="flex items-center gap-1">
        <GemIcon size={12} />
        {props.cost}
      </span>
    </button>
  );
}
