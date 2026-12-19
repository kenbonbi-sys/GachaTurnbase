"use client";

import { useState } from "react";
import { GemIcon } from "@/components/gem-count";
import { MiniStar, XpBar } from "@/components/progress-bits";
import { Sprite } from "@/components/sprite";
import { STAR2_GEMS, STAR3_GEMS, reserveXp } from "@/game/progression";
import { BUDDY_ATK_BONUS, MAX_FRONT, MAX_TEAM, type TeamPair } from "@/game/battle/engine";
import { getCharacter } from "@/game/data/characters";
import { STAGES } from "@/game/data/stages";
import type { StageDef } from "@/game/types";
import { useGame } from "@/lib/game-context";
import { arenaFor, builtInAsset } from "@/lib/lobby-assets";
import { desktopQuery } from "./battle-display";
import { BattleScene } from "./battle-scene";

/** Formation slots: 0-2 = field units of columns 1-3, 3-5 = their reserves. */
type Slots = (string | null)[];
const EMPTY: Slots = Array(MAX_TEAM).fill(null);

/** Adds a character to the first free field slot, else the first free reserve slot behind a field unit. */
function place(slots: Slots, id: string): Slots {
  const next = [...slots];
  const front = next.findIndex((s, i) => i < MAX_FRONT && s === null);
  if (front >= 0) next[front] = id;
  else {
    const back = next.findIndex((s, i) => i >= MAX_FRONT && s === null);
    if (back < 0) return slots;
    next[back] = id;
  }
  return next;
}

/** Removes a character. A column never keeps a reserve without a field unit: the reserve moves up. */
function remove(slots: Slots, id: string): Slots {
  const next = slots.map((s) => (s === id ? null : s));
  for (let col = 0; col < MAX_FRONT; col++) {
    if (next[col] === null && next[MAX_FRONT + col] !== null) {
      next[col] = next[MAX_FRONT + col];
      next[MAX_FRONT + col] = null;
    }
  }
  return next;
}

function swapColumn(slots: Slots, col: number): Slots {
  const next = [...slots];
  [next[col], next[MAX_FRONT + col]] = [next[MAX_FRONT + col], next[col]];
  return next;
}

/** Stage select → formation (up to 3 on the field + 3 reserves) → battle. */
export function BattleHub() {
  const { player } = useGame();
  // Start on the furthest stage you can play that you haven't cleared yet.
  const [stage, setStage] = useState<StageDef | null>(() => {
    if (!player) return null;
    const done = new Set(player.clearedStages);
    const open = STAGES.filter((s) => s.order === 1 || done.has(STAGES[s.order - 2].id));
    return open.find((s) => !done.has(s.id)) ?? open[open.length - 1] ?? null;
  });
  // A player with a single character always fights with it: pre-select it.
  const [slots, setSlots] = useState<Slots>(() =>
    player && player.roster.length === 1 ? place(EMPTY, player.roster[0].characterId) : EMPTY,
  );
  // Only the seed is stored: the team is rebuilt from the latest roster for every battle,
  // so levels gained in the last fight count in the next one.
  const [battle, setBattle] = useState<{ seed: number } | null>(null);
  if (!player) return null;

  const cleared = new Set(player.clearedStages);
  const unlocked = (s: StageDef) => s.order === 1 || cleared.has(STAGES[s.order - 2].id);
  const roster = new Map(player.roster.map((r) => [r.characterId, r]));
  // Characters no longer owned (e.g. after a reset) are dropped.
  const team = slots.map((id) => (id && roster.has(id) ? id : null));
  const picked = team.filter(Boolean).length;

  const newSeed = () => ({ seed: (Math.random() * 2 ** 32) >>> 0 });
  const pairs = (): TeamPair[] => {
    const out: TeamPair[] = [];
    for (let col = 0; col < MAX_FRONT; col++) {
      const front = team[col];
      const back = team[MAX_FRONT + col];
      if (front) out.push({ front: roster.get(front)!, back: back ? roster.get(back)! : null });
    }
    return out;
  };

  if (stage && battle) {
    return (
      <BattleScene
        key={battle.seed}
        stage={stage}
        team={pairs()}
        seed={battle.seed}
        onExit={() => setBattle(null)}
        onRetry={() => setBattle(newSeed())}
        nextStage={STAGES.find((s) => s.order === stage.order + 1) ?? null}
        onNext={(next) => {
          setStage(next);
          setBattle(newSeed());
        }}
      />
    );
  }

  const toggle = (id: string) => setSlots((s) => (s.includes(id) ? remove(s, id) : place(s, id)));

  const start = () => setBattle(newSeed());

  return (
    <div className="grid lg:grid-cols-2 gap-8">
      {stage && (
        <>
          <link rel="preload" as="image" media={desktopQuery} href={builtInAsset(arenaFor(stage.id))} />
          <link rel="preload" as="image" media={desktopQuery} href="/battle/skills.webp" />
        </>
      )}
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
              <span className="flex flex-col items-end gap-1 shrink-0">
                {/* Best stars so far; the next star you don't have yet shows its gems */}
                <span className="flex" role="img" aria-label={`${player.stageStars[s.id] ?? 0} of 3 stars`}>
                  {[1, 2, 3].map((n) => (
                    <MiniStar key={n} on={(player.stageStars[s.id] ?? 0) >= n} />
                  ))}
                </span>
                {open && nextStarGems(s, player.stageStars[s.id] ?? 0) > 0 && (
                  <span className="flex items-center gap-1 text-gem text-base" title="Gems for your next star">
                    <GemIcon size={12} />+{nextStarGems(s, player.stageStars[s.id] ?? 0)}
                  </span>
                )}
                <span className="text-muted text-base leading-none">+{s.xpReward} XP</span>
              </span>
            </button>
          );
        })}
      </section>

      <section className="space-y-4">
        <h1 className="font-pixel text-xs text-muted">
          2. FORMATION ({picked}/{MAX_TEAM})
        </h1>
        <p className="text-muted text-base leading-tight">
          Up to 3 fight on the field. Each can have a reserve behind it: tag it in during the
          battle, and it steps in on its own if its partner falls. A unit with a living reserve
          gets +{Math.round(BUDDY_ATK_BONUS * 100)}% ATK. After a win, field fighters get the stage XP
          and reserves get half{stage ? ` (+${stage.xpReward} / +${reserveXp(stage.xpReward)} XP)` : ""}.
        </p>

        <div className="grid grid-cols-3 gap-3" data-testid="formation">
          {Array.from({ length: MAX_FRONT }, (_, col) => (
            <FormationColumn
              key={col}
              col={col}
              front={team[col]}
              back={team[MAX_FRONT + col]}
              onRemove={toggle}
              onSwap={() => setSlots((s) => swapColumn(s, col))}
            />
          ))}
        </div>

        <h2 className="font-pixel text-[0.55rem] text-muted">TAP TO ADD / REMOVE</h2>
        <div className="grid grid-cols-3 sm:grid-cols-6 gap-3">
          {player.roster.map((o) => {
            const c = getCharacter(o.characterId);
            const idx = team.indexOf(o.characterId);
            const full = idx < 0 && picked >= MAX_TEAM;
            return (
              <button
                key={o.characterId}
                onClick={() => toggle(o.characterId)}
                disabled={full}
                className={`pixel-panel p-2 flex flex-col items-center relative ${
                  idx >= 0 ? (idx < MAX_FRONT ? "outline-4 outline-ssr" : "outline-4 outline-gem") : ""
                } ${full ? "opacity-40 cursor-not-allowed" : "cursor-pointer"}`}
              >
                {idx >= 0 && (
                  <span
                    className={`absolute top-1 left-1 font-pixel text-[0.45rem] ${idx < MAX_FRONT ? "text-ssr" : "text-gem"}`}
                  >
                    {idx < MAX_FRONT ? `F${idx + 1}` : `R${idx - MAX_FRONT + 1}`}
                  </span>
                )}
                <Sprite characterId={c.id} height={72} />
                <span className="leading-none text-base">{c.name}</span>
                <span className={`font-pixel text-[0.45rem] rarity-${c.rarity}`}>
                  {c.rarity} Lv{o.level}
                </span>
                <XpBar level={o.level} xp={o.xp} />
              </button>
            );
          })}
        </div>
        <button className="pixel-btn crimson w-full" disabled={!stage || picked === 0} onClick={start}>
          {stage ? `▶ Fight ${stage.id}` : "Select a stage"}
        </button>
      </section>
    </div>
  );
}

function FormationColumn({
  col,
  front,
  back,
  onRemove,
  onSwap,
}: {
  col: number;
  front: string | null;
  back: string | null;
  onRemove(id: string): void;
  onSwap(): void;
}) {
  return (
    <div className="pixel-panel p-2 flex flex-col items-center gap-2">
      <span className="font-pixel text-[0.45rem] text-muted">COLUMN {col + 1}</span>
      <Slot label="FIELD" id={front} tone="text-ssr" onRemove={onRemove} />
      <button
        type="button"
        className="font-pixel text-[0.5rem] text-muted hover:text-text disabled:opacity-30"
        disabled={!front || !back}
        onClick={onSwap}
        title="Swap field and reserve"
      >
        ⇅ SWAP
      </button>
      <Slot label="RESERVE" id={back} tone="text-gem" small onRemove={onRemove} />
    </div>
  );
}

function Slot({
  label,
  id,
  tone,
  small,
  onRemove,
}: {
  label: string;
  id: string | null;
  tone: string;
  small?: boolean;
  onRemove(id: string): void;
}) {
  const h = small ? 52 : 72;
  return (
    <button
      type="button"
      disabled={!id}
      onClick={() => id && onRemove(id)}
      title={id ? "Remove" : undefined}
      className="w-full bg-ink/50 flex flex-col items-center justify-end py-1 cursor-pointer disabled:cursor-default"
      style={{ minHeight: h + 28 }}
    >
      <span className={`font-pixel text-[0.4rem] ${tone}`}>{label}</span>
      {id ? (
        <>
          <Sprite characterId={id} height={h} />
          <span className="leading-none text-base">{getCharacter(id).name}</span>
        </>
      ) : (
        <span className="text-muted text-base flex-1 flex items-center">— empty —</span>
      )}
    </button>
  );
}

/** Gems for the next star you don't have yet on this stage (0 when it has all 3). */
function nextStarGems(s: StageDef, best: number) {
  return best < 1 ? s.firstClearGems : best < 2 ? STAR2_GEMS : best < 3 ? STAR3_GEMS : 0;
}
