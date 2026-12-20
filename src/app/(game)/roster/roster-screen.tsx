"use client";

import { useState } from "react";
import { XpBar } from "@/components/progress-bits";
import { Sprite } from "@/components/sprite";
import { scaledStats } from "@/game/battle/engine";
import { CHARACTER_LIST, getCharacter } from "@/game/data/characters";
import { useGame } from "@/lib/game-context";

export function RosterScreen() {
  const { player, mode, reset } = useGame();
  const [selected, setSelected] = useState(player?.roster[0]?.characterId ?? CHARACTER_LIST[0].id);
  if (!player) return null;

  const ownedMap = new Map(player.roster.map((r) => [r.characterId, r]));
  // Characters hidden by the admin only show for players who already own them.
  const visible = CHARACTER_LIST.filter((ch) => !ch.hidden || ownedMap.has(ch.id));
  const c = getCharacter(selected);
  const owned = ownedMap.get(selected);
  const stats = scaledStats(selected, owned?.level ?? 1, owned?.dupes ?? 0);

  return (
    <div className="grid lg:grid-cols-[1fr_420px] gap-8">
      <section className="space-y-4">
        <h1 className="font-pixel text-xs text-muted">
          COLLECTION {player.roster.length}/{visible.length}
        </h1>
        <div className="grid grid-cols-2 sm:grid-cols-4 gap-4">
          {visible.map((ch) => {
            const o = ownedMap.get(ch.id);
            return (
              <button
                key={ch.id}
                onClick={() => setSelected(ch.id)}
                className={`pixel-panel p-3 flex flex-col items-center gap-2 cursor-pointer ${
                  selected === ch.id ? "outline-4 outline-gem" : ""
                }`}
              >
                <span className={`font-pixel text-[0.55rem] rarity-${ch.rarity}`}>{ch.rarity}</span>
                <Sprite characterId={ch.id} height={120} silhouette={!o} />
                <span className="leading-none">{o ? ch.name : "???"}</span>
                {o && (
                  <span className="text-muted leading-none text-base">
                    Lv.{o.level}
                    {o.dupes > 0 && ` · +${o.dupes}`}
                  </span>
                )}
              </button>
            );
          })}
        </div>
        {/* Only for guests and the offline save: a registered account is never thrown away here. */}
        {(mode === "offline" || player.isGuest) && (
          <button
            className="text-muted text-base underline"
            onClick={() => {
              if (confirm(mode === "offline" ? "Reset all progress?" : "Leave this guest and start over? Its progress stays behind."))
                void reset();
            }}
          >
            {mode === "offline" ? "Reset local save" : "Start over as a new guest"}
          </button>
        )}
      </section>

      <aside className="pixel-panel p-6 space-y-4">
        <div className="flex gap-4 items-end">
          <Sprite characterId={c.id} height={180} silhouette={!owned} />
          <div className="space-y-1">
            <p className={`font-pixel text-[0.6rem] rarity-${c.rarity}`}>{c.rarity}</p>
            <h2 className="pixel-title text-base">{c.name}</h2>
            <p className="text-muted leading-none">{c.title}</p>
            <p className="text-muted leading-none capitalize">{c.role}</p>
            {owned && (
              <div className="pt-1 space-y-1">
                <p className="leading-none">Lv.{owned.level}</p>
                <XpBar level={owned.level} xp={owned.xp} wide />
              </div>
            )}
          </div>
        </div>
        <dl className="grid grid-cols-4 gap-2 text-center">
          {(["hp", "atk", "def", "spd"] as const).map((k) => (
            <div key={k} className="bg-ink/60 py-1">
              <dt className="font-pixel text-[0.5rem] text-muted uppercase">{k}</dt>
              <dd>{stats[k]}</dd>
            </div>
          ))}
        </dl>
        <ul className="space-y-3">
          {(["basic", "skill", "ultimate"] as const).map((slot) => {
            const s = c[slot];
            return (
              <li key={slot}>
                <p className="font-pixel text-[0.55rem] text-gem">
                  {slot.toUpperCase()} · {s.name}
                  {s.cooldown > 0 && <span className="text-muted"> · CD {s.cooldown}</span>}
                  {s.energyCost && <span className="text-energy"> · {s.energyCost} EN</span>}
                </p>
                <p className="leading-tight">{s.description}</p>
              </li>
            );
          })}
        </ul>
      </aside>
    </div>
  );
}
