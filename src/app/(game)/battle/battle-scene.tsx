"use client";

import { useEffect, useRef, useState, useSyncExternalStore } from "react";
import { DesktopBattle } from "./desktop-battle";
import { desktopQuery, type Playback } from "./battle-display";
import { GemIcon } from "@/components/gem-count";
import { Sprite } from "@/components/sprite";
import {
  type BattleEvent,
  type BattleState,
  type BattleUnit,
  type SkillSlot,
  type TeamPair,
  STATUS_LABEL,
  activeUnit,
  canSwap,
  canUse,
  partnerOf,
  reserveOf,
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
const desktopSnapshot = () => window.matchMedia(desktopQuery).matches;
const serverSnapshot = () => false;

function subscribeDesktop(listener: () => void) {
  const media = window.matchMedia(desktopQuery);
  media.addEventListener("change", listener);
  return () => media.removeEventListener("change", listener);
}

interface Floater {
  id: number;
  uid: string;
  text: string;
  className: string;
}

interface Props {
  stage: StageDef;
  /** A plain list (first 3 on the field, the rest as reserves) or an explicit formation. */
  team: OwnedCharacter[] | TeamPair[];
  seed: number;
  onExit(): void;
  onRetry(): void;
}

export function BattleScene({ stage, team, seed, onExit, onRetry }: Props) {
  const { claimStageClear } = useGame();
  const desktop = useSyncExternalStore(subscribeDesktop, desktopSnapshot, serverSnapshot);
  const [playback, setPlayback] = useState<Playback>();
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

  function apply(slot: SkillSlot | "swap", target?: string) {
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
            text: STATUS_LABEL[e.status],
            className: "text-energy text-base",
          });
          break;
        case "swap":
          lines.push(
            e.reason === "tag"
              ? `${name(e.inUid)} tags in for ${name(e.outUid)}!`
              : `${name(e.inUid)} steps in for ${name(e.outUid)}!`,
          );
          newFloaters.push({ id: floaterId.current++, uid: e.inUid, text: "IN!", className: "text-gem text-base" });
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
    if (desktop) {
      setPlayback({ before, events });
      return;
    }
    setPlayback(undefined);
    setFloaters((f) => [...f, ...newFloaters]);
    setFx({ attacker, hit });
    const ids = new Set(newFloaters.map((f) => f.id));
    setTimeout(() => setFloaters((f) => f.filter((x) => !ids.has(x.id))), 900);
    setTimeout(() => setFx({ hit: [] }), FX_MS);
  }

  // Retire transient art even when the player pauses or resizes between turns.
  useEffect(() => {
    if (!playback) return;
    const timer = setTimeout(() => setPlayback(undefined), 900);
    return () => clearTimeout(timer);
  }, [playback]);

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

  if (desktop) {
    return (
      <DesktopBattle state={state} stage={stage} playback={playback} auto={auto} busy={busy}
        targetUid={targetUid} reward={reward} log={log} setAuto={setAuto} onTarget={setTargetUid}
        apply={apply} onRetry={onRetry} onExit={onExit} />
    );
  }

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
      {/* Phones: enemies on top, own team below, 3 slots per row. md+: the two sides face each other. */}
      <div className="pixel-panel relative overflow-hidden md:h-[440px] bg-gradient-to-b from-[#2b2360] via-[#3d2a5c] to-[#1d3a2a]">
        <div className="absolute inset-x-0 bottom-0 h-24 bg-[#173023] border-t-4 border-ink" />
        <div className="relative flex flex-col-reverse gap-2 px-1 pt-2 pb-2 md:absolute md:inset-0 md:flex-row md:items-end md:justify-between md:gap-0 md:px-6 xl:px-12 md:pb-4 md:pt-0">
          <UnitRow
            // Field units only, by column (a KO'd unit with a reserve has left the field).
            units={state.units
              .filter((u) => u.side === "player" && !u.benched)
              .sort((a, b) => (a.column ?? 0) - (b.column ?? 0))}
            reserveFor={(u) => {
              const p = partnerOf(state, u);
              return p?.benched ? p : undefined;
            }}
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
                <SwapButton state={state} disabled={busy} onClick={() => apply("swap")} />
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

function SwapButton({ state, disabled, onClick }: { state: BattleState; disabled: boolean; onClick(): void }) {
  const actor = activeUnit(state);
  const reserve = actor && reserveOf(state, actor);
  if (!actor || !reserve) return null; // no living reserve in this column
  const cd = actor.swapCooldown ?? 0;
  const why =
    cd > 0
      ? `${actor.name} just tagged in: wait ${cd} more turn${cd > 1 ? "s" : ""}`
      : reserve.statuses.some((s) => s.kind === "stun")
        ? `${reserve.name} is stunned`
        : `${reserve.name} takes the field and acts now. ${actor.name} keeps HP, cooldowns and effects on the bench.`;
  return (
    <button className="pixel-btn blue" disabled={disabled || !canSwap(state)} onClick={onClick} title={why}>
      ⇄ {reserve.name}
      {cd > 0 && <span> ({cd})</span>}
    </button>
  );
}

function ReserveCard({ unit }: { unit: BattleUnit }) {
  const hpPct = (unit.hp / unit.maxHp) * 100;
  return (
    <div
      className={`h-10 w-full md:w-24 xl:w-32 flex items-center gap-1 bg-ink/80 px-1 py-0.5 ${
        unit.hp <= 0 ? "opacity-40 grayscale" : ""
      }`}
      title={`Reserve: ${unit.name}`}
    >
      <Sprite characterId={unit.characterId} height={36} />
      <div className="flex-1 min-w-0 space-y-0.5">
        <p className="font-pixel text-[0.4rem] text-gem truncate">
          R · {unit.name}
          {unit.hp <= 0 && <span className="text-crimson"> KO</span>}
        </p>
        <Bar pct={hpPct} className={hpPct < 30 ? "bg-hp-low" : "bg-hp"} thin />
      </div>
    </div>
  );
}

function UnitRow({
  units,
  reserveFor,
  activeUid,
  fx,
  floaters,
  flip,
  targetUid,
  onTarget,
}: {
  units: BattleUnit[];
  /** The benched partner shown under a field unit (players only). */
  reserveFor?: (u: BattleUnit) => BattleUnit | undefined;
  activeUid: string | null;
  fx: { attacker?: string; hit: string[] };
  floaters: Floater[];
  flip?: boolean;
  targetUid?: string;
  onTarget?: (uid: string) => void;
}) {
  return (
    <div
      className={`grid grid-cols-3 items-end gap-1 pt-6 md:flex md:pt-0 md:gap-3 xl:gap-6 ${
        flip ? "md:flex-row" : "md:flex-row-reverse"
      }`}
    >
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
            className={`relative min-w-0 flex flex-col items-center gap-1 ${onTarget && !dead ? "cursor-crosshair" : "cursor-default"} ${
              dead ? "opacity-25 grayscale" : ""
            }`}
          >
            {activeUid === u.uid && (
              <span className="absolute -top-6 font-pixel text-ssr text-xs anim-idle">▼</span>
            )}
            {targetUid === u.uid && (
              <span className="absolute -top-6 font-pixel text-crimson text-xs anim-blink">◎</span>
            )}
            <div className="w-full md:w-24 xl:w-32 space-y-1">
              <p className="font-pixel text-[0.5rem] text-center truncate">
                {u.name} <span className="text-muted">Lv{u.level}</span>
                {stunned && <span className="text-energy"> ✶</span>}
                {buffed && <span className="text-crimson"> ↑</span>}
              </p>
              <Bar pct={hpPct} className={hpPct < 30 ? "bg-hp-low" : "bg-hp"} />
              <Bar pct={u.energy} className="bg-energy" thin />
              {/* Every active status, so burn / shield / taunt / DEF↓ are visible too. Fixed height
                  (two lines: all 6 kinds fit even on a ~110px phone slot), so bars never jump. */}
              <p className="h-6 flex flex-wrap content-start justify-center gap-0.5 overflow-hidden" aria-label="statuses">
                {u.statuses.map((s) => (
                  <span key={s.kind} className="bg-ink/80 px-0.5 font-pixel text-[0.35rem] leading-3 text-energy">
                    {STATUS_LABEL[s.kind]}
                  </span>
                ))}
              </p>
            </div>
            <div className={anim}>
              {/* The idle bob animates `transform`, so it lives on a wrapper: on the <img> itself it
                  would override the scaleX(-1) that makes enemies face the player team. */}
              <div className={dead ? "" : "anim-idle"}>
                {/* 150px on desktop, shrinks with the screen on phones (≈90px at 375px wide). */}
                <Sprite characterId={u.characterId} height="min(150px, 24vw)" flip={flip} />
              </div>
            </div>
            {reserveFor &&
              (() => {
                const reserve = reserveFor(u);
                // Same-height spacer without a reserve, so the field units stay aligned.
                return reserve ? <ReserveCard unit={reserve} /> : <div className="h-10" aria-hidden />;
              })()}
            {/* Enemies have no reserves: on md+ (sides face each other) keep their feet level with the player row. */}
            {!reserveFor && <div className="hidden md:block h-10" aria-hidden />}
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
