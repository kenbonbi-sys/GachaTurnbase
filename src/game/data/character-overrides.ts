import type { Stats } from "../types";

// Values the admin page (/admin, local dev only) can change.
// They are stored in character-overrides.json; everything else about a character
// (skills, id, rarity) stays in characters.ts.
// NOTE: stats are only used in the browser today. If battles are ever verified on the
// server, that code must read the same stats.

export interface CharacterOverride {
  baseStats?: Stats;
  /** Bumped on every sprite upload so browsers load the new image. */
  spriteVersion?: number;
}

export type OverrideFile = Record<string, CharacterOverride>;

export const STAT_LIMITS: Record<keyof Stats, { min: number; max: number }> = {
  hp: { min: 1, max: 99999 },
  atk: { min: 0, max: 9999 },
  def: { min: 0, max: 9999 },
  spd: { min: 1, max: 999 },
};

export const STAT_KEYS = Object.keys(STAT_LIMITS) as (keyof Stats)[];

/** Returns an error message for one stat value, or null when it is valid. */
export function statError(key: keyof Stats, value: unknown): string | null {
  const { min, max } = STAT_LIMITS[key];
  if (typeof value !== "number" || !Number.isInteger(value)) return "Phải là số nguyên";
  if (value < min || value > max) return `Từ ${min} đến ${max}`;
  return null;
}

/** Returns a clean Stats object, or null when anything is missing or out of range. */
export function parseStats(value: unknown): Stats | null {
  if (typeof value !== "object" || value === null) return null;
  const v = value as Record<string, unknown>;
  for (const k of STAT_KEYS) if (statError(k, v[k]) !== null) return null;
  return { hp: v.hp as number, atk: v.atk as number, def: v.def as number, spd: v.spd as number };
}

export function parseSpriteVersion(value: unknown): number {
  return typeof value === "number" && Number.isInteger(value) && value >= 0 ? value : 0;
}
