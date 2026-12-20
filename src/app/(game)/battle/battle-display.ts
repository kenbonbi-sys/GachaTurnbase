import { getUnit, hasStatus, living, type BattleEvent, type BattleState, type BattleUnit, type SkillSlot } from "../../../game/battle/engine";

export const desktopQuery = "(min-width: 1024px) and (min-height: 560px)";

// Columns and rows of the 4 × 3 skills.webp sheet. Independent of roster order.
const columns: Record<string, number> = { sasuke: 0, itachi: 1, madara: 2, kaguya: 3 };
const rows: Record<SkillSlot, number> = { basic: 0, skill: 1, ultimate: 2 };

export function tilePosition(id: string, slot: SkillSlot) {
  const col = columns[id];
  if (!Object.hasOwn(columns, id)) return null;
  return (col * 100 / 3) + "% " + (rows[slot] * 50) + "%";
}

export function singleTargets(state: BattleState) {
  const enemies = living(state, "enemy");
  const taunters = enemies.filter(unit => hasStatus(unit, "taunt"));
  return taunters.length ? taunters : enemies;
}

export interface Playback {
  before: BattleState;
  events: BattleEvent[];
}

export type Impact = "slash" | "spark" | "fire" | "guard" | "heal" | "eclipse" | "meteor" | "orb" | "smoke" | "shatter";
const magic: Record<string, [Impact, Impact]> = {
  sasuke: ["spark", "spark"], itachi: ["fire", "eclipse"],
  madara: ["guard", "meteor"], kaguya: ["heal", "orb"],
};

export interface Cue {
  effect?: Impact;
  hit?: boolean;
  casting?: SkillSlot;
  out?: BattleUnit;
  ko?: boolean;
  numbers: { text: string; kind: string }[];
}

// Damage and heal amounts. The "damage numbers" setting hides only these, never
// BLOCK / STUN / DELAY / KO / TAG IN, which explain what happened.
const amountKinds = new Set(["damage", "crit", "burn", "heal"]);
export const isAmount = (n: { kind: string }) => amountKinds.has(n.kind);

// Keep cues on the original column even if an automatic substitution removes the
// victim from the field before React paints. Only engine events decide who was hit.
export function playbackCues({ before, events }: Playback) {
  const byUid = new Map<string, Cue>();
  function cue(uid: string): Cue {
    let item = byUid.get(uid);
    if (!item) {
      item = { numbers: [] };
      byUid.set(uid, item);
    }
    return item;
  }
  for (const ev of events) {
    switch (ev.type) {
      case "action": {
        cue(ev.uid).casting = ev.slot;
        const spells = magic[getUnit(before, ev.uid).characterId];
        const effect = ev.slot === "basic" ? "slash" : spells?.[ev.slot === "skill" ? 0 : 1] ?? "slash";
        for (const uid of ev.targets) cue(uid).effect = effect;
        break;
      }
      case "damage": {
        const item = cue(ev.uid);
        if (ev.absorbed) {
          item.numbers.push({ text: "BLOCK " + ev.absorbed, kind: "block" });
          if (!ev.amount) item.effect = "guard";
        }
        if (ev.amount > 0) {
          item.hit = true;
          const burn = ev.source === "burn";
          if (burn) item.effect = "fire";
          item.numbers.push({ text: (burn ? "BURN " : "") + ev.amount + (ev.crit ? "!" : ""),
            kind: burn ? "burn" : ev.crit ? "crit" : "damage" });
        }
        break;
      }
      case "heal":
        if (ev.amount) cue(ev.uid).numbers.push({ text: "+" + ev.amount, kind: "heal" });
        break;
      case "stunned_skip":
        cue(ev.uid).numbers.push({ text: "STUN", kind: "block" });
        break;
      case "turn_delayed":
        cue(ev.uid).numbers.push({ text: "DELAY", kind: "block" });
        break;
      case "ko":
        cue(ev.uid).ko = true;
        break;
      case "swap": {
        const from = cue(ev.outUid);
        const to = cue(ev.inUid);
        to.out = getUnit(before, ev.outUid);
        to.effect = from.ko ? "shatter" : "smoke";
        to.numbers.push(...from.numbers, { text: from.ko ? "KO" : "TAG IN", kind: from.ko ? "ko" : "tag" });
        break;
      }
    }
  }
  return byUid;
}
