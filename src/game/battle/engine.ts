// Turn-based battle engine. Pure functions over a serializable BattleState so it can
// run on the client now and be re-run on the server later to validate results.
//
// Turn order uses an action gauge: each unit needs ACTION_VALUE_BASE / spd "time" to act;
// the unit with the lowest remaining value acts next.

import { getCharacter } from "../data/characters";
import type { OwnedCharacter, Side, Skill, StageDef } from "../types";

const ACTION_VALUE_BASE = 10000;
const CRIT_CHANCE = 0.1;
const CRIT_MULT = 1.5;
const ENERGY_ON_HIT = 10;
const MAX_ENERGY = 100;
const MAX_TURNS = 200;

export type SkillSlot = "basic" | "skill" | "ultimate";

export interface Status {
  kind: "atk_up" | "stun";
  amount: number;
  turns: number;
}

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
}

export type BattleEvent =
  | { type: "turn_start"; uid: string }
  | { type: "action"; uid: string; slot: SkillSlot; skillName: string; targets: string[] }
  | { type: "damage"; uid: string; amount: number; crit: boolean }
  | { type: "heal"; uid: string; amount: number }
  | { type: "status"; uid: string; status: Status["kind"] }
  | { type: "stunned_skip"; uid: string }
  | { type: "ko"; uid: string }
  | { type: "end"; result: "victory" | "defeat" };

export interface BattleState {
  stageId: string;
  units: BattleUnit[];
  activeUid: string | null;
  turn: number;
  result: "ongoing" | "victory" | "defeat";
  rngState: number;
}

export interface BattleAction {
  slot: SkillSlot;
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

function makeUnit(side: Side, index: number, owned: OwnedCharacter): BattleUnit {
  const def = getCharacter(owned.characterId);
  const stats = scaledStats(owned.characterId, owned.level, owned.dupes);
  return {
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

export function createBattle(team: OwnedCharacter[], stage: StageDef, seed: number) {
  const state: BattleState = {
    stageId: stage.id,
    units: [
      ...team.map((c, i) => makeUnit("player", i, c)),
      ...stage.enemies.map((e, i) =>
        makeUnit("enemy", i, { characterId: e.characterId, level: e.level, dupes: 0 }),
      ),
    ],
    activeUid: null,
    turn: 0,
    result: "ongoing",
    rngState: seed >>> 0,
  };
  const events: BattleEvent[] = [];
  advance(state, events);
  return { state, events };
}

// ---------- Queries ----------

export const living = (state: BattleState, side?: Side) =>
  state.units.filter((u) => u.hp > 0 && (!side || u.side === side));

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

function effectiveAtk(unit: BattleUnit) {
  const bonus = unit.statuses
    .filter((s) => s.kind === "atk_up")
    .reduce((sum, s) => sum + s.amount, 0);
  return unit.atk * (1 + bonus);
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
    state.activeUid = next.uid;
    events.push({ type: "turn_start", uid: next.uid });

    const stun = next.statuses.find((s) => s.kind === "stun");
    if (stun) {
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
  unit.actionValue = ACTION_VALUE_BASE / unit.spd;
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
      const chosen = foes.find((u) => u.uid === targetUid);
      return [chosen ?? foes[0]];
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

  const atk = effectiveAtk(actor);
  for (const target of targets) {
    for (const effect of skill.effects) {
      if (target.hp <= 0) break;
      switch (effect.kind) {
        case "damage": {
          const crit = rand(state) < CRIT_CHANCE;
          const variance = 0.95 + rand(state) * 0.1;
          const mitigation = 100 / (100 + target.def);
          const amount = Math.max(
            1,
            Math.round(atk * effect.multiplier * mitigation * variance * (crit ? CRIT_MULT : 1)),
          );
          target.hp = Math.max(0, target.hp - amount);
          target.energy = Math.min(MAX_ENERGY, target.energy + ENERGY_ON_HIT);
          events.push({ type: "damage", uid: target.uid, amount, crit });
          if (target.hp === 0) events.push({ type: "ko", uid: target.uid });
          break;
        }
        case "heal": {
          const amount = Math.min(target.maxHp - target.hp, Math.round(atk * effect.ratioOfAtk));
          target.hp += amount;
          events.push({ type: "heal", uid: target.uid, amount });
          break;
        }
        case "buff_atk": {
          // +1 turn because the caster's own end-of-turn tick would otherwise eat a turn.
          const turns = target.uid === actor.uid ? effect.turns + 1 : effect.turns;
          target.statuses.push({ kind: "atk_up", amount: effect.amount, turns });
          events.push({ type: "status", uid: target.uid, status: "atk_up" });
          break;
        }
        case "stun": {
          if (rand(state) < effect.chance) {
            target.statuses.push({ kind: "stun", amount: 0, turns: effect.turns });
            events.push({ type: "status", uid: target.uid, status: "stun" });
          }
          break;
        }
      }
    }
  }

  endTurn(actor, action.slot);

  if (living(state, "enemy").length === 0) finish(state, events, "victory");
  else if (living(state, "player").length === 0) finish(state, events, "defeat");
  else advance(state, events);

  return { state, events };
}

// ---------- AI ----------

/** Simple enemy AI: ultimate > skill > basic, focusing the lowest-HP target. */
export function chooseAiAction(state: BattleState): BattleAction {
  const actor = activeUnit(state);
  if (!actor) throw new Error("No active unit");
  const foes = living(state, opponentSide(actor.side));
  const weakest = foes.reduce((a, b) => (b.hp / b.maxHp < a.hp / a.maxHp ? b : a));

  if (canUse(actor, "ultimate")) return { slot: "ultimate", targetUid: weakest.uid };
  if (canUse(actor, "skill")) {
    const skill = skillOf(actor, "skill");
    const isHeal = skill.effects.some((e) => e.kind === "heal");
    const allies = living(state, actor.side);
    const needsHeal = allies.some((a) => a.hp / a.maxHp < 0.7);
    if (!isHeal || needsHeal) return { slot: "skill", targetUid: weakest.uid };
  }
  return { slot: "basic", targetUid: weakest.uid };
}

/** Auto-battle helper: plays every turn with the AI. Useful for tests and auto mode. */
export function simulate(state: BattleState): BattleState {
  let s = state;
  while (s.result === "ongoing") s = performAction(s, chooseAiAction(s)).state;
  return s;
}
