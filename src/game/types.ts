// Core game types. Pure data — no React, no Supabase.

export type Rarity = "SR" | "SSR";
export type Role = "attacker" | "mage" | "support" | "tank";
export type Side = "player" | "enemy";

export interface Stats {
  hp: number;
  atk: number;
  def: number;
  spd: number;
}

export type TargetType = "single_enemy" | "all_enemies" | "self" | "all_allies";

export type SkillEffect =
  | { kind: "damage"; multiplier: number }
  | { kind: "heal"; ratioOfAtk: number }
  | { kind: "buff_atk"; amount: number; turns: number }
  | { kind: "stun"; chance: number; turns: number };

export interface Skill {
  id: string;
  name: string;
  description: string;
  target: TargetType;
  effects: SkillEffect[];
  /** Turns to wait after use (0 = no cooldown). */
  cooldown: number;
  /** Energy needed to cast (ultimates). */
  energyCost?: number;
  /** Energy gained on use. */
  energyGain: number;
}

export interface CharacterDef {
  id: string;
  name: string;
  title: string;
  rarity: Rarity;
  role: Role;
  sprite: string;
  baseStats: Stats;
  basic: Skill;
  skill: Skill;
  ultimate: Skill;
}

export interface OwnedCharacter {
  characterId: string;
  level: number;
  dupes: number;
}

export interface StageDef {
  id: string;
  name: string;
  order: number;
  enemies: { characterId: string; level: number }[];
  /** Gems for the first clear. Must match the `stages` table in Supabase. */
  firstClearGems: number;
}

export interface BannerDef {
  id: string;
  name: string;
  costPerPull: number;
  ssrRate: number;
  /** Pull number at which an SSR is guaranteed. */
  hardPity: number;
  featured: string[];
}

export interface PullResult {
  characterId: string;
  rarity: Rarity;
  isNew: boolean;
}
