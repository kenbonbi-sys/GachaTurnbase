// Levels, XP and stage stars. Pure rules shared by the offline save (local-api.ts) and,
// as a mirror, by the database function public.claim_battle_result
// (supabase/migrations/20261220000000_progression.sql) and its update for reserves,
// public.claim_battle_result_v2 (supabase/migrations/20261221010000_reserve_xp.sql).
// MUST stay in sync with that SQL: xpToNext, MAX_LEVEL, reserveXp, star rules and star gem bonuses.

import type { BattleState } from "./battle/engine";
import type { StageDef } from "./types";

export const MAX_LEVEL = 30;
export const STAR2_GEMS = 40;
export const STAR3_GEMS = 80;

/** XP needed to go from `level` to `level + 1`. */
export function xpToNext(level: number): number {
  return 30 + 15 * (level - 1);
}

/** Reserves (the benched partner of each column) get half the stage XP. Mirrors the SQL. */
export function reserveXp(stageXp: number): number {
  return Math.floor(stageXp / 2);
}

/** Adds XP, levelling up as many times as it covers. At MAX_LEVEL the XP stays 0. */
export function applyXp(level: number, xp: number, gain: number) {
  let lv = level;
  let cur = xp + Math.max(0, gain);
  while (lv < MAX_LEVEL && cur >= xpToNext(lv)) {
    cur -= xpToNext(lv);
    lv += 1;
  }
  // Same as the SQL: anything at or past the cap becomes MAX_LEVEL with 0 XP.
  if (lv >= MAX_LEVEL) {
    lv = MAX_LEVEL;
    cur = 0;
  }
  return { level: lv, xp: cur, levelUps: Math.max(0, lv - level) };
}

export interface StarCheck {
  won: boolean;
  noKo: boolean;
  fast: boolean;
  stars: 0 | 1 | 2 | 3;
}

/**
 * Stars = 1 for winning, +1 if nobody on your team was defeated (reserves included: a fighter
 * who fell and was replaced still counts), +1 if you won before the enemy had `turnLimit` turns.
 */
export function computeStars(state: BattleState, stage: StageDef): StarCheck {
  const won = state.result === "victory";
  const noKo = state.units.filter((u) => u.side === "player").every((u) => u.hp > 0);
  const fast = state.enemyTurns <= stage.turnLimit;
  const stars = (won ? 1 + (noKo ? 1 : 0) + (fast ? 1 : 0) : 0) as StarCheck["stars"];
  return { won, noKo: won && noKo, fast: won && fast, stars };
}

/** Gems for reaching `newStars` on a stage where the best so far was `oldStars` (0 = never cleared). */
export function starGems(stage: StageDef, oldStars: number, newStars: number): number {
  let gems = 0;
  if (oldStars < 1 && newStars >= 1) gems += stage.firstClearGems;
  if (oldStars < 2 && newStars >= 2) gems += STAR2_GEMS;
  if (oldStars < 3 && newStars >= 3) gems += STAR3_GEMS;
  return gems;
}
