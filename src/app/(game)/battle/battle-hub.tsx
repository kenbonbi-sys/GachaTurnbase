"use client";

import { useState } from "react";
import { GemIcon } from "@/components/gem-count";
import { Sprite } from "@/components/sprite";
import { getCharacter } from "@/game/data/characters";
import { STAGES } from "@/game/data/stages";
import type { OwnedCharacter, StageDef } from "@/game/types";
import { useGame } from "@/lib/game-context";
import { BattleScene } from "./battle-scene";

const MAX_TEAM = 3;

/** Stage select → team select → battle. */
export function BattleHub() {
  const { player } = useGame();
  const [stage, setStage] = useState<StageDef | null>(null);
  const [team, setTeam] = useState<string[]>([]);
  const [battle, setBattle] = useState<{ team: OwnedCharacter[]; seed: number } | null>(null);
  if (!player) return null;

  const cleared = new Set(player.clearedStages);
  const unlocked = (s: StageDef) => s.order === 1 || cleared.has(STAGES[s.order - 2].id);

  if (stage && battle) {
    return (
      <BattleScene
        key={battle.seed}
        stage={stage}
        team={battle.team}
        seed={battle.seed}
        onExit={() => setBattle(null)}
        onRetry={() => setBattle({ ...battle, seed: (Math.random() * 2 ** 32) >>> 0 })}
      />
    );
  }

  const toggle = (id: string) =>
    setTeam((t) =>
      t.includes(id) ? t.filter((x) => x !== id) : t.length < MAX_TEAM ? [...t, id] : t,
    );

  const start = () => {
    const roster = new Map(player.roster.map((r) => [r.characterId, r]));
    setBattle({
      team: team.map((id) => roster.get(id)!),
      seed: (Math.random() * 2 ** 32) >>> 0,
    });
  };

  return (
    <div className="grid lg:grid-cols-2 gap-8">
      <section className="space-y-4">
        <h1 className="font-pixel text-xs text-muted">1. CHOOSE STAGE</h1>
        {STAGES.map((s) => {
          const open = unlocked(s);
          return (
            <button
              key={s.id}
              disabled={!open}
              onClick={() => setStage(s)}
              className={`pixel-panel w-full p-4 flex items-center gap-4 text-left ${
                stage?.id === s.id ? "outline-4 outline-gem" : ""
              } ${open ? "cursor-pointer" : "opacity-40 cursor-not-allowed"}`}
            >
              <span className="font-pixel text-xs text-ssr w-10">{s.id}</span>
              <span className="flex-1">
                <span className="block leading-none">{open ? s.name : "LOCKED"}</span>
                <span className="text-muted text-base">
                  Enemies:{" "}
                  {s.enemies.map((e) => `${getCharacter(e.characterId).name} Lv.${e.level}`).join(", ")}
                </span>
              </span>
              {cleared.has(s.id) ? (
                <span className="font-pixel text-[0.5rem] text-hp">CLEARED</span>
              ) : (
                <span className="flex items-center gap-1 text-gem">
                  <GemIcon size={12} />
                  {s.firstClearGems}
                </span>
              )}
            </button>
          );
        })}
      </section>

      <section className="space-y-4">
        <h1 className="font-pixel text-xs text-muted">
          2. PICK TEAM ({team.length}/{MAX_TEAM})
        </h1>
        <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
          {player.roster.map((o) => {
            const c = getCharacter(o.characterId);
            const idx = team.indexOf(o.characterId);
            return (
              <button
                key={o.characterId}
                onClick={() => toggle(o.characterId)}
                className={`pixel-panel p-2 flex flex-col items-center cursor-pointer relative ${
                  idx >= 0 ? "outline-4 outline-ssr" : ""
                }`}
              >
                {idx >= 0 && (
                  <span className="absolute top-1 left-2 font-pixel text-[0.6rem] text-ssr">
                    {idx + 1}
                  </span>
                )}
                <Sprite characterId={c.id} height={100} />
                <span className="leading-none">{c.name}</span>
                <span className={`font-pixel text-[0.5rem] rarity-${c.rarity}`}>{c.rarity}</span>
              </button>
            );
          })}
        </div>
        <button className="pixel-btn crimson w-full" disabled={!stage || team.length === 0} onClick={start}>
          {stage ? `▶ Fight ${stage.id}` : "Select a stage"}
        </button>
      </section>
    </div>
  );
}
