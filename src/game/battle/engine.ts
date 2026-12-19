// Turn-based battle engine. Pure functions over a serializable BattleState so it can
// run on the client now and be re-run on the server later to validate results.
//
// Turn order uses an action gauge: each unit needs ACTION_VALUE_BASE / spd "time" to act;
// the unit with the lowest remaining value acts next. On a tie, the unit listed first
// (players before enemies, then by slot) acts first.
//
// Status rules (see addStatus):
// - Statuses tick down at the end of their owner's own turn. One the caster puts on itself
//   gets +1 turn, so "2 turns" always means two of its following turns.
// - The same status does not stack: re-applying it keeps the stronger amount and the longer
//   duration. A stunned unit cannot be stunned again until the stun wears off (no stun-lock).
// - Burn ticks at the start of the burning unit's turn, before it acts (also when stunned).
//   It ignores DEF but a shield absorbs it, and it can KO.
// - Shields absorb damage before HP. Taunt forces enemies' single-target skills onto the taunter.
//
// Formation (players only; loosely inspired by "main + support" team games, no assets reused):
// - Up to MAX_TEAM characters in MAX_FRONT columns: one unit on the field per column and an
//   optional reserve partner behind it.
// - On its turn, a field unit may tag in its reserve (BattleAction slot "swap"): the reserve
//   takes the field and acts in that same turn; the tagged-out unit goes to the bench. It is
//   not a turn of its own, so the turn counter does not move. The incoming unit then has a
//   swap cooldown, so pairs cannot flip back and forth every turn.
// - Benched units keep HP, energy, cooldowns, statuses and gauge frozen: nothing ticks and
//   nothing can hit them. Burn resumes ticking once they are back on the field.
// - When a field unit is KO'd, its living reserve steps in automatically with a fresh gauge.
// - A field unit backed by a living reserve gets the buddy bonus (+BUDDY_ATK_BONUS ATK).
// - The battle is lost only when no player unit is left on the field (a KO'd unit's reserve
//   always steps in first).

import { getCharacter } from "../data/characters";
import type { DamageCondition, OwnedCharacter, Side, Skill, StageDef } from "../types";

const ACTION_VALUE_BASE = 10000;
const CRIT_CHANCE = 0.1;
const CRIT_MULT = 1.5;
const ENERGY_ON_HIT = 10;
const MAX_ENERGY = 100;
const MAX_TURNS = 200;

/** Units on the field per side, and the most a player team can bring (field + reserves). */
export const MAX_FRONT = 3;
export const MAX_TEAM = 6;
/** ATK bonus for a field unit while its reserve partner is alive on the bench. */
export const BUDDY_ATK_BONUS = 0.1;
/** After a tag-in, the incoming unit's own turns before it may tag out again. */
export const SWAP_COOLDOWN = 2;

export type SkillSlot = "basic" | "skill" | "ultimate";

export interface Status {
  kind: "atk_up" | "stun" | "burn" | "def_down" | "shield" | "taunt";
  /**
   * atk_up / def_down: fraction (0.2 = 20%). burn: damage per tick.
   * shield: damage it can still absorb. stun / taunt: unused (0).
   */
  amount: number;
  turns: number;
}

export type StatusKind = Status["kind"];

/** Short labels for floating text and logs. */
export const STATUS_LABEL: Record<StatusKind, string> = {
  atk_up: "ATK↑",
  stun: "STUN",
  burn: "BURN",
  def_down: "DEF↓",
  shield: "SHIELD",
  taunt: "TAUNT",
};

export interface BattleUnit {
  uid: string;
  characterId: string;
  name: string;
  sprite: string;
  side: Side;
  level: number;
  maxHp: number;
  hp: number;
  atk: number;
  def: number;
  spd: number;
  energy: number;
  cooldowns: Record<SkillSlot, number>;
  statuses: Status[];
  actionValue: number;
  /** Formation column (0-2). A front unit and its reserve share a column. */
  column?: number;
  /** On the bench: not on the field, cannot act or be targeted. HP, cooldowns, energy and statuses are kept frozen. */
  benched?: boolean;
  /** Own turns before this unit may tag its partner in again (counts down at end of its turns). */
  swapCooldown?: number;
}

/** One formation column: a unit on the field and an optional reserve partner. */
export interface TeamPair {
  front: OwnedCharacter;
  back?: OwnedCharacter | null;
}

export type BattleEvent =
  | { type: "turn_start"; uid: string }
  | { type: "action"; uid: string; slot: SkillSlot; skillName: string; targets: string[] }
  /**
   * HP lost. `absorbed` = damage a shield took instead (omitted when 0).
   * `source` is "burn" for burn ticks (omitted for direct hits).
   */
  | { type: "damage"; uid: string; amount: number; crit: boolean; absorbed?: number; source?: "burn" }
  | { type: "heal"; uid: string; amount: number }
  | { type: "status"; uid: string; status: StatusKind }
  | { type: "turn_delayed"; uid: string }
  /** `outUid` goes to the bench and `inUid` takes the field: a tag-in by choice, or because `outUid` was KO'd. */
  | { type: "swap"; outUid: string; inUid: string; reason: "tag" | "ko" }
  | { type: "stunned_skip"; uid: string }
  | { type: "ko"; uid: string }
  | { type: "end"; result: "victory" | "defeat" };

export interface BattleState {
  stageId: string;
  units: BattleUnit[];
  activeUid: string | null;
  turn: number;
  /** Turns the enemy side has had (stunned ones too). Used for the 3rd star: a stronger team ends it sooner. */
  enemyTurns: number;
  result: "ongoing" | "victory" | "defeat";
  rngState: number;
}

export interface BattleAction {
  /** A skill, or "swap" to tag in the active unit's reserve partner (see canSwap). */
  slot: SkillSlot | "swap";
  targetUid?: string;
}

// ---------- RNG (state lives in BattleState so the battle is reproducible) ----------

function rand(state: BattleState): number {
  state.rngState = (state.rngState + 0x6d2b79f5) >>> 0;
  let t = state.rngState;
  t = Math.imul(t ^ (t >>> 15), t | 1);
  t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
  return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
}

// ---------- Setup ----------

export function scaledStats(characterId: string, level: number, dupes = 0) {
  const base = getCharacter(characterId).baseStats;
  const mult = (1 + 0.1 * (level - 1)) * (1 + 0.05 * dupes);
  return {
    hp: Math.round(base.hp * mult),
    atk: Math.round(base.atk * mult),
    def: Math.round(base.def * mult),
    spd: base.spd,
  };
}

function makeUnit(side: Side, index: number, owned: OwnedCharacter, column = index, benched = false): BattleUnit {
  const def = getCharacter(owned.characterId);
  const stats = scaledStats(owned.characterId, owned.level, owned.dupes);
  return {
    column,
    benched,
    swapCooldown: 0,
    uid: `${side}-${index}`,
    characterId: def.id,
    name: def.name,
    sprite: def.sprite,
    side,
    level: owned.level,
    maxHp: stats.hp,
    hp: stats.hp,
    atk: stats.atk,
    def: stats.def,
    spd: stats.spd,
    energy: 0,
    cooldowns: { basic: 0, skill: 0, ultimate: 0 },
    statuses: [],
    actionValue: ACTION_VALUE_BASE / stats.spd,
  };
}

/**
 * Plain team list → formation: the first MAX_FRONT characters take the field (columns
 * 0-2), the next ones become reserves of columns 0, 1, 2 in order. Lists of up to 3
 * behave exactly like before the formation existed.
 */
export function toFormation(team: OwnedCharacter[]): TeamPair[] {
  if (team.length > MAX_TEAM) throw new Error(`A team has at most ${MAX_TEAM} characters`);
  const front = team.slice(0, MAX_FRONT);
  return front.map((f, i) => ({ front: f, back: team[MAX_FRONT + i] ?? null }));
}

export function createBattle(team: OwnedCharacter[] | TeamPair[], stage: StageDef, seed: number) {
  const pairs: TeamPair[] =
    team.length > 0 && "front" in team[0] ? (team as TeamPair[]) : toFormation(team as OwnedCharacter[]);
  if (pairs.length === 0 || pairs.length > MAX_FRONT) {
    throw new Error(`A formation needs 1-${MAX_FRONT} columns`);
  }
  // Field units first (uids player-0..2, same as before), then reserves (player-3..5),
  // so speed ties keep resolving in the same order as older battles.
  const playerUnits = [
    ...pairs.map((p, col) => makeUnit("player", col, p.front)),
    ...pairs.flatMap((p, col) => (p.back ? [makeUnit("player", MAX_FRONT + col, p.back, col, true)] : [])),
  ];
  const state: BattleState = {
    stageId: stage.id,
    units: [
      ...playerUnits,
      ...stage.enemies.map((e, i) =>
        makeUnit("enemy", i, { characterId: e.characterId, level: e.level, dupes: 0, xp: 0 }),
      ),
    ],
    activeUid: null,
    turn: 0,
    enemyTurns: 0,
    result: "ongoing",
    rngState: seed >>> 0,
  };
  const events: BattleEvent[] = [];
  advance(state, events);
  return { state, events };
}

// ---------- Queries ----------

/** Units alive on the field (not benched). */
export const living = (state: BattleState, side?: Side) =>
  state.units.filter((u) => u.hp > 0 && !u.benched && (!side || u.side === side));

/** The other unit in the same formation column, if any. */
export const partnerOf = (state: BattleState, unit: BattleUnit) =>
  unit.column === undefined
    ? undefined
    : state.units.find((u) => u.uid !== unit.uid && u.side === unit.side && u.column === unit.column);

/** The reserve that `unit` could tag in: alive, on the bench, in its column. */
export function reserveOf(state: BattleState, unit: BattleUnit) {
  const p = partnerOf(state, unit);
  return p && p.benched && p.hp > 0 ? p : undefined;
}

/**
 * Whether the active unit may tag in its reserve now: the reserve is alive and not
 * stunned, the active unit is not stunned, and its swap cooldown is over.
 */
export function canSwap(state: BattleState): boolean {
  const actor = activeUnit(state);
  if (!actor || state.result !== "ongoing") return false;
  const reserve = reserveOf(state, actor);
  return !!reserve && (actor.swapCooldown ?? 0) === 0 && !hasStatus(actor, "stun") && !hasStatus(reserve, "stun");
}

export const getUnit = (state: BattleState, uid: string) => {
  const u = state.units.find((x) => x.uid === uid);
  if (!u) throw new Error(`Unknown unit ${uid}`);
  return u;
};

export const activeUnit = (state: BattleState) =>
  state.activeUid ? getUnit(state, state.activeUid) : null;

export function skillOf(unit: BattleUnit, slot: SkillSlot): Skill {
  return getCharacter(unit.characterId)[slot];
}

export function canUse(unit: BattleUnit, slot: SkillSlot): boolean {
  const skill = skillOf(unit, slot);
  if (unit.cooldowns[slot] > 0) return false;
  if (skill.energyCost && unit.energy < skill.energyCost) return false;
  return true;
}

const opponentSide = (side: Side): Side => (side === "player" ? "enemy" : "player");

export const hasStatus = (unit: BattleUnit, kind: StatusKind) => unit.statuses.some((s) => s.kind === kind);

const statusAmount = (unit: BattleUnit, kind: StatusKind) =>
  unit.statuses.find((s) => s.kind === kind)?.amount ?? 0;

/** ATK with buffs, plus the buddy bonus while a living reserve backs this unit up. */
export function effectiveAtk(state: BattleState, unit: BattleUnit) {
  const buddy = !unit.benched && reserveOf(state, unit) ? BUDDY_ATK_BONUS : 0;
  return unit.atk * (1 + statusAmount(unit, "atk_up") + buddy);
}

function effectiveDef(unit: BattleUnit) {
  return unit.def * Math.max(0, 1 - statusAmount(unit, "def_down"));
}

export function meetsCondition(unit: BattleUnit, when: DamageCondition): boolean {
  switch (when) {
    case "target_stunned":
      return hasStatus(unit, "stun");
    case "target_burning":
      return hasStatus(unit, "burn");
    case "target_below_half":
      return unit.hp / unit.maxHp < 0.5;
  }
}

/**
 * Predicts who acts in the next `count` turns after the current one, assuming nobody
 * dies and no turn is delayed. Stunned units still use up their slot, so they are listed.
 */
export function turnOrder(state: BattleState, count: number): string[] {
  const sim = living(state).map((u) => ({
    uid: u.uid,
    spd: u.spd,
    // The active unit's gauge resets once it has acted.
    av: u.uid === state.activeUid ? ACTION_VALUE_BASE / u.spd : u.actionValue,
  }));
  const order: string[] = [];
  while (sim.length > 0 && order.length < count) {
    const next = sim.reduce((a, b) => (b.av < a.av ? b : a));
    const elapsed = next.av;
    for (const u of sim) u.av -= elapsed;
    order.push(next.uid);
    next.av = ACTION_VALUE_BASE / next.spd;
  }
  return order;
}

/** Adds a status, following the no-stacking rules at the top of this file. Returns false if it had no effect. */
function addStatus(target: BattleUnit, status: Status): boolean {
  const existing = target.statuses.find((s) => s.kind === status.kind);
  if (!existing) {
    target.statuses.push(status);
    return true;
  }
  if (status.kind === "stun") return false;
  existing.amount = Math.max(existing.amount, status.amount);
  existing.turns = Math.max(existing.turns, status.turns);
  return true;
}

/** Applies damage through any shield, then to HP. Emits damage (and ko) events. */
function dealDamage(
  target: BattleUnit,
  raw: number,
  events: BattleEvent[],
  opts: { crit?: boolean; source?: "burn" } = {},
) {
  let amount = raw;
  let absorbed = 0;
  const shield = target.statuses.find((s) => s.kind === "shield");
  if (shield) {
    absorbed = Math.min(shield.amount, amount);
    shield.amount -= absorbed;
    amount -= absorbed;
    if (shield.amount <= 0) target.statuses = target.statuses.filter((s) => s !== shield);
  }
  target.hp = Math.max(0, target.hp - amount);
  events.push({
    type: "damage",
    uid: target.uid,
    amount,
    crit: opts.crit ?? false,
    ...(absorbed > 0 ? { absorbed } : {}),
    ...(opts.source ? { source: opts.source } : {}),
  });
  if (target.hp === 0) events.push({ type: "ko", uid: target.uid });
}

/** A KO'd field unit leaves the field and its living reserve steps in with a fresh gauge. */
function stepInReserves(state: BattleState, events: BattleEvent[]) {
  for (const down of state.units) {
    if (down.hp > 0 || down.benched) continue;
    const reserve = reserveOf(state, down);
    if (!reserve) continue;
    down.benched = true;
    reserve.benched = false;
    reserve.actionValue = ACTION_VALUE_BASE / reserve.spd;
    events.push({ type: "swap", outUid: down.uid, inUid: reserve.uid, reason: "ko" });
  }
}

/** Brings in reserves for KO'd units, then ends the battle if one side is wiped out. Returns true when it ended. */
function checkEnd(state: BattleState, events: BattleEvent[]): boolean {
  stepInReserves(state, events);
  if (living(state, "enemy").length === 0) finish(state, events, "victory");
  else if (living(state, "player").length === 0) finish(state, events, "defeat");
  return state.result !== "ongoing";
}

// ---------- Turn flow ----------

/** Moves the action gauge forward to the next unit that can act, skipping stunned ones. */
function advance(state: BattleState, events: BattleEvent[]) {
  while (state.result === "ongoing") {
    if (state.turn >= MAX_TURNS) {
      finish(state, events, "defeat");
      return;
    }
    const alive = living(state);
    const next = alive.reduce((a, b) => (b.actionValue < a.actionValue ? b : a));
    const elapsed = next.actionValue;
    for (const u of alive) u.actionValue -= elapsed;
    state.turn += 1;
    if (next.side === "enemy") state.enemyTurns += 1;
    state.activeUid = next.uid;
    events.push({ type: "turn_start", uid: next.uid });

    const burn = next.statuses.find((s) => s.kind === "burn");
    if (burn) {
      dealDamage(next, burn.amount, events, { source: "burn" });
      if (next.hp === 0) {
        state.activeUid = null;
        if (checkEnd(state, events)) return;
        continue;
      }
    }

    if (hasStatus(next, "stun")) {
      events.push({ type: "stunned_skip", uid: next.uid });
      endTurn(next);
      continue;
    }
    return;
  }
}

function endTurn(unit: BattleUnit, usedSlot?: SkillSlot) {
  for (const slot of ["basic", "skill", "ultimate"] as SkillSlot[]) {
    if (slot !== usedSlot && unit.cooldowns[slot] > 0) unit.cooldowns[slot] -= 1;
  }
  unit.statuses = unit.statuses
    .map((s) => ({ ...s, turns: s.turns - 1 }))
    .filter((s) => s.turns > 0);
  if ((unit.swapCooldown ?? 0) > 0) unit.swapCooldown! -= 1;
  unit.actionValue = ACTION_VALUE_BASE / unit.spd;
}

/** Tag-in: the active unit's reserve takes the field and acts in this same turn. */
function performSwap(state: BattleState, events: BattleEvent[]) {
  if (!canSwap(state)) throw new Error("Cannot swap now");
  const out = activeUnit(state)!;
  const incoming = reserveOf(state, out)!;
  out.benched = true;
  incoming.benched = false;
  incoming.actionValue = 0;
  incoming.swapCooldown = SWAP_COOLDOWN;
  state.activeUid = incoming.uid;
  events.push({ type: "swap", outUid: out.uid, inUid: incoming.uid, reason: "tag" });
  return { state, events };
}

function finish(state: BattleState, events: BattleEvent[], result: "victory" | "defeat") {
  state.result = result;
  state.activeUid = null;
  events.push({ type: "end", result });
}

function resolveTargets(state: BattleState, actor: BattleUnit, skill: Skill, targetUid?: string) {
  const foes = living(state, opponentSide(actor.side));
  const allies = living(state, actor.side);
  switch (skill.target) {
    case "single_enemy": {
      // A taunting foe must be hit (the chosen one if several taunt).
      const taunters = foes.filter((u) => hasStatus(u, "taunt"));
      const pool = taunters.length > 0 ? taunters : foes;
      const chosen = pool.find((u) => u.uid === targetUid);
      return [chosen ?? pool[0]];
    }
    case "all_enemies":
      return foes;
    case "self":
      return [actor];
    case "all_allies":
      return allies;
  }
}

/**
 * Applies the active unit's action and advances to the next turn.
 * Returns a new state (the input is not mutated) plus the events to animate.
 */
export function performAction(prev: BattleState, action: BattleAction) {
  const state: BattleState = structuredClone(prev);
  const events: BattleEvent[] = [];
  const actor = activeUnit(state);
  if (!actor || state.result !== "ongoing") return { state, events };
  if (action.slot === "swap") return performSwap(state, events);
  if (!canUse(actor, action.slot)) throw new Error(`${actor.name} cannot use ${action.slot} now`);

  const skill = skillOf(actor, action.slot);
  const targets = resolveTargets(state, actor, skill, action.targetUid);
  events.push({
    type: "action",
    uid: actor.uid,
    slot: action.slot,
    skillName: skill.name,
    targets: targets.map((t) => t.uid),
  });

  if (skill.energyCost) actor.energy -= skill.energyCost;
  actor.energy = Math.min(MAX_ENERGY, actor.energy + skill.energyGain);
  if (skill.cooldown > 0) actor.cooldowns[action.slot] = skill.cooldown;

  const atk = effectiveAtk(state, actor);
  for (const target of targets) {
    // +1 turn on the caster's own statuses: its end-of-turn tick would otherwise eat one.
    const turnsFor = (turns: number) => (target.uid === actor.uid ? turns + 1 : turns);
    const applyStatus = (kind: StatusKind, amount: number, turns: number) => {
      if (addStatus(target, { kind, amount, turns: turnsFor(turns) })) {
        events.push({ type: "status", uid: target.uid, status: kind });
      }
    };

    for (const effect of skill.effects) {
      if (target.hp <= 0) break;
      switch (effect.kind) {
        case "damage": {
          const crit = rand(state) < CRIT_CHANCE;
          const variance = 0.95 + rand(state) * 0.1;
          const mitigation = 100 / (100 + effectiveDef(target));
          const bonus = effect.bonus && meetsCondition(target, effect.bonus.when) ? effect.bonus.factor : 1;
          const amount = Math.max(
            1,
            Math.round(atk * effect.multiplier * bonus * mitigation * variance * (crit ? CRIT_MULT : 1)),
          );
          dealDamage(target, amount, events, { crit });
          target.energy = Math.min(MAX_ENERGY, target.energy + ENERGY_ON_HIT);
          break;
        }
        case "heal": {
          const amount = Math.min(target.maxHp - target.hp, Math.round(atk * effect.ratioOfAtk));
          target.hp += amount;
          events.push({ type: "heal", uid: target.uid, amount });
          break;
        }
        case "buff_atk":
          applyStatus("atk_up", effect.amount, effect.turns);
          break;
        case "stun":
          if (rand(state) < effect.chance) applyStatus("stun", 0, effect.turns);
          break;
        case "burn":
          applyStatus("burn", Math.max(1, Math.round(atk * effect.ratioOfAtk)), effect.turns);
          break;
        case "def_down":
          applyStatus("def_down", effect.amount, effect.turns);
          break;
        case "shield":
          applyStatus("shield", Math.round(target.maxHp * effect.ratioOfMaxHp), effect.turns);
          break;
        case "taunt":
          applyStatus("taunt", 0, effect.turns);
          break;
        case "delay_turn":
          target.actionValue += (effect.ratio * ACTION_VALUE_BASE) / target.spd;
          events.push({ type: "turn_delayed", uid: target.uid });
          break;
      }
    }
  }

  endTurn(actor, action.slot);

  if (!checkEnd(state, events)) advance(state, events);

  return { state, events };
}

// ---------- AI ----------

const weakestOf = (units: BattleUnit[]) =>
  units.reduce((a, b) => (b.hp / b.maxHp < a.hp / a.maxHp ? b : a));

/**
 * Simple AI (enemies, and players in auto mode): ultimate > skill > basic.
 * Target: a taunter if one is up, else a foe that triggers the skill's damage bonus,
 * else the lowest-HP foe. Heals wait until an ally is hurt; self-guard skills (shield,
 * taunt) wait until the current one has worn off.
 */
export function chooseAiAction(state: BattleState): BattleAction {
  const actor = activeUnit(state);
  if (!actor) throw new Error("No active unit");
  const foes = living(state, opponentSide(actor.side));

  const targetFor = (slot: SkillSlot) => {
    const taunter = foes.find((u) => hasStatus(u, "taunt"));
    if (taunter) return taunter.uid;
    const bonus = skillOf(actor, slot).effects.find((e) => e.kind === "damage" && e.bonus);
    if (bonus?.kind === "damage" && bonus.bonus) {
      const when = bonus.bonus.when;
      const matching = foes.filter((u) => meetsCondition(u, when));
      if (matching.length > 0) return weakestOf(matching).uid;
    }
    return weakestOf(foes).uid;
  };

  // Tag in the reserve to save a badly hurt unit, or to fire the reserve's ready
  // ultimate when the active unit has none.
  const reserve = reserveOf(state, actor);
  if (reserve && canSwap(state)) {
    const hurt = actor.hp / actor.maxHp < 0.35 && reserve.hp / reserve.maxHp > 0.6;
    const reserveUlt = canUse(reserve, "ultimate") && !canUse(actor, "ultimate");
    if (hurt || reserveUlt) return { slot: "swap" };
  }

  if (canUse(actor, "ultimate")) return { slot: "ultimate", targetUid: targetFor("ultimate") };
  if (canUse(actor, "skill")) {
    const skill = skillOf(actor, "skill");
    const isHeal = skill.effects.some((e) => e.kind === "heal");
    const needsHeal = living(state, actor.side).some((a) => a.hp / a.maxHp < 0.7);
    const guardUp = skill.target === "self" && (hasStatus(actor, "taunt") || hasStatus(actor, "shield"));
    if ((!isHeal || needsHeal) && !guardUp) return { slot: "skill", targetUid: targetFor("skill") };
  }
  return { slot: "basic", targetUid: targetFor("basic") };
}

/** Auto-battle helper: plays every turn with the AI. Useful for tests and auto mode. */
export function simulate(state: BattleState): BattleState {
  let s = state;
  while (s.result === "ongoing") s = performAction(s, chooseAiAction(s)).state;
  return s;
}
