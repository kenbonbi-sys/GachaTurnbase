"use client";

import { useEffect, useRef, useState } from "react";
import { GemIcon } from "@/components/gem-count";
import { Sprite } from "@/components/sprite";
import {
  type BattleEvent,
  type BattleState,
  type BattleUnit,
  type SkillSlot,
  activeUnit,
  canUse,
  chooseAiAction,
  createBattle,
  getUnit,
  living,
  performAction,
  skillOf,
} from "@/game/battle/engine";
import type { OwnedCharacter, StageDef } from "@/game/types";
import { useGame } from "@/lib/game-context";

const ENEMY_DELAY_MS = 750;
const FX_MS = 450;

interface Floater {
  id: number;
  uid: string;
  text: string;
  className: string;
}

interface Props {
  stage: StageDef;
  team: OwnedCharacter[];
  seed: number;
  onExit(): void;
  onRetry(): void;
}

export function BattleScene({ stage, team, seed, onExit, onRetry }: Props) {
  const { claimStageClear } = useGame();
  const [state, setState] = useState<BattleState>(() => createBattle(team, stage, seed).state);
  const [targetUid, setTargetUid] = useState<string | null>(null);
  const [auto, setAuto] = useState(false);
  const [busy, setBusy] = useState(false);
  const [log, setLog] = useState<string[]>([]);
  const [floaters, setFloaters] = useState<Floater[]>([]);
  const [fx, setFx] = useState<{ attacker?: string; hit: string[] }>({ hit: [] });
  const [reward, setReward] = useState<number | null>(null);
  const floaterId = useRef(0);
  const claimed = useRef(false);

  const actor = activeUnit(state);
  const isPlayerTurn = actor?.side === "player" && !auto;

  function apply(slot: SkillSlot, target?: string) {
    const { state: next, events } = performAction(state, { slot, targetUid: target });
    playEvents(state, events);
    setState(next);
    setBusy(true);
    setTimeout(() => setBusy(false), FX_MS);
  }

  function playEvents(before: BattleState, events: BattleEvent[]) {
    const name = (uid: string) => getUnit(before, uid).name;
    const lines: string[] = [];
    const newFloaters: Floater[] = [];
    const hit: string[] = [];
    let attacker: string | undefined;
    for (const e of events) {
      switch (e.type) {
        case "action":
          attacker = e.uid;
          lines.push(`${name(e.uid)} uses ${e.skillName}!`);
          break;
        case "damage":
          hit.push(e.uid);
          newFloaters.push({
            id: floaterId.current++,
            uid: e.uid,
            text: `${e.amount}${e.crit ? "!" : ""}`,
            className: e.crit ? "text-ssr text-2xl" : "text-text",
          });
          break;
        case "heal":
          newFloaters.push({ id: floaterId.current++, uid: e.uid, text: `+${e.amount}`, className: "text-hp" });
          break;
        case "status":
          newFloaters.push({
            id: floaterId.current++,
            uid: e.uid,
            text: e.status === "stun" ? "STUN" : "ATK↑",
            className: "text-energy text-base",
          });
          break;
        case "stunned_skip":
          lines.push(`${name(e.uid)} is stunned!`);
          break;
        case "ko":
          lines.push(`${name(e.uid)} is defeated.`);
          break;
        case "end":
          lines.push(e.result === "victory" ? "VICTORY!" : "DEFEAT...");
          break;
      }
    }
    const newestFirst = [...lines].reverse();
    setLog((l) => [...newestFirst, ...l].slice(0, 8));
    setFloaters((f) => [...f, ...newFloaters]);
    setFx({ attacker, hit });
    const ids = new Set(newFloaters.map((f) => f.id));
    setTimeout(() => setFloaters((f) => f.filter((x) => !ids.has(x.id))), 900);
    setTimeout(() => setFx({ hit: [] }), FX_MS);
  }

  // Enemy turns (and player turns in auto mode) are played by the AI.
  useEffect(() => {
    if (state.result !== "ongoing" || !actor || busy) return;
    if (actor.side === "player" && !auto) return;
    const t = setTimeout(() => {
      const action = chooseAiAction(state);
      apply(action.slot, action.targetUid);
    }, ENEMY_DELAY_MS);
    return () => clearTimeout(t);
    // eslint-disable-next-line react-hooks/exhaustive-deps -- apply is recreated every render
  }, [state, auto, busy]);

  // Grant first-clear reward once.
  useEffect(() => {
    if (state.result !== "victory" || claimed.current) return;
    claimed.current = true;
    claimStageClear(stage.id)
      .then(setReward)
      .catch(() => setReward(0));
  }, [state.result, stage.id, claimStageClear]);

  const enemies = living(state, "enemy");
  const target =
    enemies.find((e) => e.uid === targetUid) ?? enemies[0] ?? null;

  return (
    <div className="space-y-4">
      <div className="flex items-center justify-between">
        <h1 className="font-pixel text-xs">
          <span className="text-ssr">{stage.id}</span> {stage.name}
        </h1>
        <div className="flex gap-4 items-center">
          <label className="flex items-center gap-2 cursor-pointer select-none">
            <input type="checkbox" checked={auto} onChange={(e) => setAuto(e.target.checked)} />
            Auto
          </label>
          <button className="pixel-btn secondary" onClick={onExit}>
            Flee
          </button>
        </div>
      </div>

      {/* Arena */}
      <div className="pixel-panel relative overflow-hidden h-[380px] md:h-[420px] bg-gradient-to-b from-[#2b2360] via-[#3d2a5c] to-[#1d3a2a]">
        <div className="absolute inset-x-0 bottom-0 h-24 bg-[#173023] border-t-4 border-ink" />
        <div className="absolute inset-0 flex items-end justify-between px-4 md:px-12 pb-10">
          <UnitRow
            units={state.units.filter((u) => u.side === "player")}
            activeUid={state.activeUid}
            fx={fx}
            floaters={floaters}
          />
          <UnitRow
            units={state.units.filter((u) => u.side === "enemy")}
            activeUid={state.activeUid}
            fx={fx}
            floaters={floaters}
            targetUid={isPlayerTurn ? target?.uid : undefined}
            onTarget={isPlayerTurn ? setTargetUid : undefined}
            flip
          />
        </div>

        {state.result !== "ongoing" && (
          <div className="absolute inset-0 bg-ink/75 flex flex-col items-center justify-center gap-6">
            <p className={`pixel-title text-3xl ${state.result === "victory" ? "text-ssr" : "text-crimson"}`}>
              {state.result === "victory" ? "VICTORY" : "DEFEAT"}
            </p>
            {state.result === "victory" && (
              <p className="flex items-center gap-2 text-gem">
                {reward === null ? (
                  "Claiming reward..."
                ) : reward > 0 ? (
                  <>
                    First clear: <GemIcon /> +{reward}
                  </>
                ) : (
                  "Already cleared — no gems this time"
                )}
              </p>
            )}
            <div className="flex gap-6">
              <button className="pixel-btn" onClick={onRetry}>
                Retry
              </button>
              <button className="pixel-btn secondary" onClick={onExit}>
                Back
              </button>
            </div>
          </div>
        )}
      </div>

      {/* Command panel */}
      <div className="grid md:grid-cols-[1fr_320px] gap-4">
        <div className="pixel-panel p-4 min-h-[120px]">
          {actor && isPlayerTurn ? (
            <div className="space-y-3">
              <p className="font-pixel text-[0.6rem]">
                <span className="text-gem">{actor.name}</span>&apos;s turn
                {target && <span className="text-muted"> · target: {target.name}</span>}
              </p>
              <div className="flex flex-wrap gap-4">
                {(["basic", "skill", "ultimate"] as const).map((slot) => (
                  <SkillButton
                    key={slot}
                    unit={actor}
                    slot={slot}
                    disabled={busy || !canUse(actor, slot)}
                    onClick={() => apply(slot, target?.uid)}
                  />
                ))}
              </div>
            </div>
          ) : (
            <p className="font-pixel text-[0.6rem] text-muted anim-blink">
              {state.result === "ongoing" ? (auto ? "AUTO BATTLE..." : "ENEMY TURN...") : "BATTLE OVER"}
            </p>
          )}
        </div>
        <ol className="pixel-panel p-4 text-base leading-tight space-y-1 h-[120px] overflow-hidden">
          {log.map((l, i) => (
            <li key={i} className={i === 0 ? "text-text" : "text-muted"}>
              {l}
            </li>
          ))}
        </ol>
      </div>
    </div>
  );
}

function SkillButton({
  unit,
  slot,
  disabled,
  onClick,
}: {
  unit: BattleUnit;
  slot: SkillSlot;
  disabled: boolean;
  onClick(): void;
}) {
  const skill = skillOf(unit, slot);
  const cd = unit.cooldowns[slot];
  const style = slot === "ultimate" ? "gold" : slot === "skill" ? "" : "secondary";
  return (
    <button className={`pixel-btn ${style}`} disabled={disabled} onClick={onClick} title={skill.description}>
      {skill.name}
      {cd > 0 && <span> ({cd})</span>}
      {skill.energyCost && (
        <span>
          {" "}
          {unit.energy}/{skill.energyCost}
        </span>
      )}
    </button>
  );
}

function UnitRow({
  units,
  activeUid,
  fx,
  floaters,
  flip,
  targetUid,
  onTarget,
}: {
  units: BattleUnit[];
  activeUid: string | null;
  fx: { attacker?: string; hit: string[] };
  floaters: Floater[];
  flip?: boolean;
  targetUid?: string;
  onTarget?: (uid: string) => void;
}) {
  return (
    <div className={`flex items-end gap-2 md:gap-6 ${flip ? "flex-row" : "flex-row-reverse"}`}>
      {units.map((u) => {
        const dead = u.hp <= 0;
        const anim =
          fx.attacker === u.uid
            ? flip
              ? "anim-lunge-left"
              : "anim-lunge-right"
            : fx.hit.includes(u.uid)
              ? "anim-hit"
              : "";
        const hpPct = (u.hp / u.maxHp) * 100;
        const stunned = u.statuses.some((s) => s.kind === "stun");
        const buffed = u.statuses.some((s) => s.kind === "atk_up");
        return (
          <button
            key={u.uid}
            type="button"
            disabled={!onTarget || dead}
            onClick={() => onTarget?.(u.uid)}
            className={`relative flex flex-col items-center gap-1 ${onTarget && !dead ? "cursor-crosshair" : "cursor-default"} ${
              dead ? "opacity-25 grayscale" : ""
            }`}
          >
            {activeUid === u.uid && (
              <span className="absolute -top-6 font-pixel text-ssr text-xs anim-idle">▼</span>
            )}
            {targetUid === u.uid && (
              <span className="absolute -top-6 font-pixel text-crimson text-xs anim-blink">◎</span>
            )}
            <div className="w-28 md:w-32 space-y-1">
              <p className="font-pixel text-[0.5rem] text-center truncate">
                {u.name} <span className="text-muted">Lv{u.level}</span>
                {stunned && <span className="text-energy"> ✶</span>}
                {buffed && <span className="text-crimson"> ↑</span>}
              </p>
              <Bar pct={hpPct} className={hpPct < 30 ? "bg-hp-low" : "bg-hp"} />
              <Bar pct={u.energy} className="bg-energy" thin />
            </div>
            <div className={anim}>
              <Sprite characterId={u.characterId} height={150} flip={flip} className={dead ? "" : "anim-idle"} />
            </div>
            {floaters
              .filter((f) => f.uid === u.uid)
              .map((f, i) => (
                <span
                  key={f.id}
                  className={`absolute left-1/2 font-pixel anim-float pointer-events-none ${f.className}`}
                  style={{ top: 60 + i * 18, textShadow: "2px 2px 0 #0b0a14" }}
                >
                  {f.text}
                </span>
              ))}
          </button>
        );
      })}
    </div>
  );
}

function Bar({ pct, className, thin }: { pct: number; className: string; thin?: boolean }) {
  return (
    <div className={`bg-ink border-2 border-ink ${thin ? "h-2" : "h-3"}`}>
      <div className={`h-full transition-[width] duration-300 ${className}`} style={{ width: `${pct}%` }} />
    </div>
  );
}
