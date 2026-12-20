"use client";

import { useEffect, useRef, useState, type CSSProperties, type ReactNode } from "react";
import { pixelDisplay } from "@/components/pixel-font";
import { LobbyTheme, PixelIcon, useArtwork } from "@/components/pixel-icon";
import { Sprite } from "@/components/sprite";
import { TopBar } from "@/components/top-bar";
import {
  activeUnit, canSwap, canUse, getUnit, hasStatus, partnerOf, reserveOf, skillOf, turnOrder, STATUS_LABEL,
  type BattleState, type BattleUnit, type SkillSlot, type StatusKind,
} from "@/game/battle/engine";
import type { StageDef } from "@/game/types";
import { arenaFor } from "@/lib/lobby-assets";
import { useGame } from "@/lib/game-context";
import { playbackCues, singleTargets, tilePosition, type Cue, type Playback } from "./battle-display";
import { Atmosphere, ImpactFx } from "./battle-fx";
import s from "./arena.module.css";

type Command = SkillSlot | "swap";
interface Props {
  stage: StageDef;
  state: BattleState;
  playback?: Playback;
  auto: boolean;
  busy: boolean;
  targetUid: string | null;
  /** Stars, gems and XP after a win (null otherwise). */
  rewards: ReactNode;
  /** Retry waits until a win is saved. */
  retryDisabled?: boolean;
  /** After a win: go straight to the next stage. */
  next?: { label: string; disabled: boolean; onClick(): void };
  log: string[];
  setAuto(value: boolean): void;
  /** Battle speed setting (1, 2 or 3): divides every battle animation time. */
  speed: number;
  /** Show damage and heal amounts (the "Damage numbers" setting). */
  amounts: boolean;
  onTarget(uid: string): void;
  apply(slot: Command, target?: string): void;
  onRetry(): void;
  onExit(): void;
}

const commands: Command[] = ["basic", "skill", "ultimate", "swap"];
const targetTypes = { single_enemy: "One enemy", all_enemies: "All enemies", self: "Self", all_allies: "All allies" };

function Face({ unit }: { unit: BattleUnit }) {
  return (
    <span className={s.face} data-side={unit.side} title={unit.name + (unit.side === "enemy" ? " · Enemy" : " · Ally")}>
      <Sprite characterId={unit.characterId} height="275%" flip={unit.side === "enemy"} />
    </span>
  );
}

function Gauge({ unit }: { unit: BattleUnit }) {
  return (
    <span className={s.gauges}>
      <span role="meter" aria-label="HP" aria-valuenow={unit.hp} aria-valuemin={0} aria-valuemax={unit.maxHp}
        data-low={unit.hp < unit.maxHp * .3}>
        <i style={{ width: unit.hp / unit.maxHp * 100 + "%" }} />
      </span>
      <span role="meter" aria-label="Energy" aria-valuenow={unit.energy} aria-valuemin={0} aria-valuemax={100}>
        <i style={{ width: unit.energy + "%" }} />
      </span>
    </span>
  );
}

// Pixel silhouettes stay distinct even when several effects are active at once.
const sigils: Record<StatusKind, [string, string]> = {
  burn: ["#ff7859", "M5 1h2v2h2v3h1V4h1v6H9v1H3v-1H1V5h2v2h1V4h1z"],
  shield: ["#c5adff", "M1 2h3V1h4v1h3v5h-1v2H8v1H7v1H5v-1H4V9H2V7H1zM3 4v3h2v2h1V4z"],
  taunt: ["#ff6279", "M2 1h8v2h1v6H9v2H3V9H1V3h1zM5 2v5h2V2zM5 8v2h2V8z"],
  atk_up: ["#4af4b0", "M1 6l5-5 5 5H8v5H4V6z"],
  def_down: ["#ff9752", "M1 6l5 5 5-5H8V1H4v5z"],
  stun: ["#ffde50", "M6 0l2 4h4L9 7l1 4-4-2-4 2 1-4-3-3h4z"],
};

function Fighter({ unit, reserve, active, selected, select, cue, replayId, amounts }: {
  unit: BattleUnit; reserve?: BattleUnit; active: boolean; selected: boolean;
  select?: () => void; cue?: Cue; replayId: string; amounts: boolean;
}) {
  const dead = unit.hp === 0;
  const flip = unit.side === "enemy";
  const summary = unit.name + " · " + unit.hp + "/" + unit.maxHp + " HP · " + unit.energy + "/100 energy";
  return (
    <div className={s.column} data-side={unit.side} data-unit={unit.uid} data-active={active} data-selected={selected}
      data-dead={dead} data-guarded={!dead && hasStatus(unit, "shield")}>
      <button type="button" className={s.fighter} disabled={!select || dead}
        aria-label={summary} title={summary} aria-pressed={flip ? selected : undefined} onClick={select}>
        <span className={s.vitals}>
          <span className={s.unitName}>
            {unit.name}<small>{dead ? "KO" : "Lv. " + unit.level}</small>
            {!dead && <span className={s.readout}>{unit.hp} / {unit.maxHp} HP</span>}
          </span>
          <Gauge unit={unit} />
          {!dead && <span className={s.statuses} aria-label="statuses">
            {unit.statuses.map(status => {
              const [color, path] = sigils[status.kind];
              const label = STATUS_LABEL[status.kind] + " · " + status.turns + " turns" +
                (status.kind === "shield" ? " · " + status.amount + " HP" : "");
              return <span key={status.kind} style={{color}} title={label} aria-label={label} data-status={status.kind}>
                <svg viewBox="0 0 12 12" fill="currentColor" shapeRendering="crispEdges" aria-hidden>
                  <path d={path} fillRule="evenodd" />
                </svg>{status.turns}
              </span>;
            })}
          </span>}
        </span>
        <span className={s.ground} />
        <span className={s.figure}>
          <span className={s.motion} key={cue ? replayId : undefined} data-cast={cue?.casting} data-hit={cue?.hit} data-enter={!!cue?.out}>
            <span className={dead ? "" : "anim-idle"}>
              <Sprite characterId={unit.characterId} height="100%" flip={flip} />
            </span>
          </span>
          {cue && <ImpactFx key={"fx-" + replayId} cue={cue} amounts={amounts} />}
        </span>
      </button>
      {reserve && <div className={s.reserve} data-dead={!reserve.hp} title={reserve.name + " · " + reserve.hp + "/" + reserve.maxHp + " HP"}>
        <Face unit={reserve} />
        <div><span>R · {reserve.name}{!reserve.hp && " KO"}</span><Gauge unit={reserve} /></div>
      </div>}
    </div>
  );
}

function TurnStrip({ state, actor }: { state: BattleState; actor: BattleUnit }) {
  const queue = turnOrder(state, 5);
  return (
    <div className={s.queue} aria-label="Predicted turn order" title="Predicted order · delays, KOs and swaps may change it">
      <span className={s.turn}>TURN<b>{state.turn}</b></span>
      <Face unit={actor} /><span className={s.chevron}>›</span>
      {queue.map((id, i) => <Face key={i} unit={getUnit(state, id)} />)}
    </div>
  );
}

function SkillTile({ actor, slot, index, locked, cast, state }: {
  actor: BattleUnit; slot: Command; index: number; locked: boolean; cast(): void; state: BattleState;
}) {
  const partner = reserveOf(state, actor);
  const skill = slot !== "swap" ? skillOf(actor, slot) : null;
  const cd = slot === "swap" ? actor.swapCooldown : actor.cooldowns[slot];
  const position = slot !== "swap" && tilePosition(actor.characterId, slot);
  const blocked = slot === "swap" ? !canSwap(state) : !canUse(actor, slot);
  const name = skill?.name ?? (partner ? "Swap · " + partner.name : "Swap");
  const info = cd ? "Ready in " + cd : skill ? skill.energyCost ? actor.energy + "/" + skill.energyCost + " EN"
    : "+" + skill.energyGain + " EN" : !partner ? "No reserve" : blocked ? "Locked" : "Tag in";
  const description = skill?.description ?? (
    !partner ? "No living reserve in this column." :
    cd ? "Wait " + cd + (cd === 1 ? " more turn" : " more turns") + " before switching again." :
    hasStatus(partner, "stun") ? partner.name + " is stunned and cannot tag in." :
    "Switch to " + partner.name + " and act now. The outgoing unit keeps its HP, cooldowns and effects."
  );
  const id = "skill-info-" + slot;
  return (
    <button type="button" className={s.skill} aria-disabled={locked || blocked} data-locked={blocked}
      data-slot={slot} aria-label={name} aria-describedby={id} onClick={() => { if (!locked && !blocked) cast(); }}>
      <kbd>{index + 1}</kbd>
      {position ? <span className={s.tile} style={{ backgroundPosition: position }} /> :
        partner && slot === "swap" ? <Face unit={partner} /> : <PixelIcon name={slot === "swap" ? "team" : "sword"} />}
      <span className={s.skillName}>{name}</span>
      <small>{info}</small>
      <span className={s.tooltip} id={id} role="tooltip">
        <b>{name}</b>{skill && <em>{targetTypes[skill.target]}</em>}
        <span>{description}</span>
      </span>
    </button>
  );
}

function Report({ log }: { log: string[] }) {
  const [expanded, setExpanded] = useState(false);
  return (
    <aside className={s.report} data-open={expanded}>
      <button type="button" aria-expanded={expanded} onClick={() => setExpanded(!expanded)}>
        <PixelIcon name="chapter" />Battle log<span>{expanded ? "−" : "+"}</span>
      </button>
      <ol aria-live="polite">{log.length ? log.slice(0, expanded ? 8 : 3).map((line, i) =>
        <li key={i}>{line}</li>) : <li>Battle started!</li>}</ol>
    </aside>
  );
}

function Outcome({ won, rewards, retryDisabled, next, onRetry, onExit }:
  Pick<Props, "rewards" | "retryDisabled" | "next" | "onRetry" | "onExit"> & { won: boolean }) {
  return (
    <div className={s.end}>
      <section className={s.result} data-won={won} role="status">
        <PixelIcon name="battle" />
        <h2>{won ? "VICTORY" : "DEFEAT"}</h2>
        {won && <div className={s.rewards}>{rewards}</div>}
        <div className={s.buttons}>
          <button onClick={onExit}>Back</button>
          {/* Playing a stage again stays possible after a win: it is how you earn its other stars. */}
          <button onClick={onRetry} disabled={retryDisabled} autoFocus={!next}
            className={next ? undefined : s.primary}>{won ? "Play again" : "Retry"}</button>
          {next && <button onClick={next.onClick} disabled={next.disabled} autoFocus className={s.primary}>{next.label}</button>}
        </div>
      </section>
    </div>
  );
}

export function DesktopBattle(props: Props) {
  const { state, stage, auto, busy, setAuto, onExit, onRetry, rewards, retryDisabled, next, log, playback, onTarget, targetUid, apply, speed, amounts } = props;
  const dialog = useRef<HTMLDialogElement>(null);
  const [menu, setMenu] = useState(false);
  const { mode } = useGame();
  const theme = useArtwork(mode);
  const arena = arenaFor(stage.id);
  const actor = activeUnit(state);
  const manual = actor?.side === "player" && !auto;
  const targets = singleTargets(state);
  const target = targets.find(u => u.uid === targetUid) ?? targets[0];
  const cues = playback && playbackCues(playback);
  const replayId = playback ? playback.before.turn + "-" + playback.before.activeUid : "initial";
  const spell = playback?.events.find(event => event.type === "action" && event.slot !== "basic");
  const allies = state.units.filter(u => u.side === "player" && !u.benched)
    .sort((a,b) => (a.column ?? 0) - (b.column ?? 0));
  const enemies = state.units.filter(u => u.side === "enemy");

  useEffect(() => {
    const node = dialog.current!;
    node.showModal();
    return () => node.close();
  }, []);

  return (
    <LobbyTheme.Provider value={theme}>
      <dialog ref={dialog} aria-label={stage.name} className={s.arena + " " + pixelDisplay.className}
        data-stage={arena} data-busy={busy} style={{ "--speed": speed } as CSSProperties} onCancel={event => { event.preventDefault(); setMenu(false); }}
        onKeyDown={event => {
          if (menu || !manual || busy || event.repeat || event.ctrlKey || event.altKey || event.metaKey) return;
          const cmd = commands[Number(event.key) - 1];
          if (cmd && (cmd === "swap" ? canSwap(state) : canUse(actor, cmd))) apply(cmd, target?.uid);
        }}>
        <PixelIcon name={arena} className={s.scenery} />
        <Atmosphere arena={arena} />
        <header className={s.top}>
          <h1 className={s.stage}><PixelIcon name="battle" />
            <span><small>STAGE {stage.id}</small>{stage.name}</span>
          </h1>
          {actor && <TurnStrip state={state} actor={actor} />}
          {actor && <div className={s.controls}>
            <button type="button" aria-pressed={auto} onClick={() => setAuto(!auto)}>
              <span className={s.play} />Auto
            </button>
            <button type="button" onClick={onExit}><span className={s.exit}>↪</span> Flee</button>
            <button type="button" aria-label="Game menu" aria-expanded={menu} onClick={() => setMenu(!menu)}>
              <span className={s.menuIcon} />
            </button>
          </div>}
        </header>
        {menu && actor && <div className={s.menu}><TopBar /></div>}
        {busy && spell?.type === "action" &&
          <div key={replayId} className={s.spell} data-ultimate={spell.slot === "ultimate"}>{spell.skillName}</div>}
        <div className={s.field}>
          {[allies, enemies].map((units, i) => (
            <div key={i} className={s.line}>
              {units.map(unit => {
                const partner = partnerOf(state, unit);
                return <Fighter key={unit.uid} unit={unit} active={actor?.uid === unit.uid}
                  reserve={partner?.benched ? partner : undefined}
                  selected={manual && target?.uid === unit.uid}
                  select={manual && targets.includes(unit) ? () => onTarget(unit.uid) : undefined}
                  replayId={replayId} cue={cues?.get(unit.uid)} amounts={amounts} />;
              })}
            </div>
          ))}
        </div>
        {actor && <footer className={s.dock}>
          <div className={s.actor} data-side={actor.side}>
            <Face unit={actor} />
            <div>
              <small>{auto ? "AUTO BATTLE" : manual ? "YOUR TURN" : "ENEMY TURN"}</small>
              <strong>{actor.name}</strong>
              <span>{actor.hp} / {actor.maxHp} HP</span>
              <span>{actor.energy} / 100 EN</span>
            </div>
          </div>
          <div className={s.commands}>
            {commands.map((slot,i) => <SkillTile key={slot} slot={slot} actor={actor} index={i} state={state}
              locked={!manual || busy} cast={() => apply(slot, target?.uid)} />)}
          </div>
          <Report log={log} />
        </footer>}
        {state.result !== "ongoing" && <Outcome won={state.result === "victory"} rewards={rewards} retryDisabled={retryDisabled} next={next} onExit={onExit} onRetry={onRetry} />}
      </dialog>
    </LobbyTheme.Provider>
  );
}
