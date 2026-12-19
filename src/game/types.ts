// Core game types. Pure data — no React, no Supabase.

/** Rarity tiers, from most common to rarest. */
export const RARITIES = ["R", "SR", "SSR", "UR"] as const;
export type Rarity = (typeof RARITIES)[number];

export const ROLES = ["attacker", "mage", "support", "tank"] as const;
export type Role = (typeof ROLES)[number];
export type Side = "player" | "enemy";

export interface Stats {
  hp: number;
  atk: number;
  def: number;
  spd: number;
}

export type TargetType = "single_enemy" | "all_enemies" | "self" | "all_allies";

/** Conditions that raise a damage effect's multiplier (see DamageBonus). */
export type DamageCondition = "target_stunned" | "target_burning" | "target_below_half";

export interface DamageBonus {
  when: DamageCondition;
  /** Extra factor applied on top of the multiplier, e.g. 1.5 = +50% damage. */
  factor: number;
}

export type SkillEffect =
  | { kind: "damage"; multiplier: number; bonus?: DamageBonus }
  | { kind: "heal"; ratioOfAtk: number }
  | { kind: "buff_atk"; amount: number; turns: number }
  | { kind: "stun"; chance: number; turns: number }
  /** Damage over time: `ratioOfAtk` × caster ATK at the start of each of the target's turns. Ignores DEF. */
  | { kind: "burn"; ratioOfAtk: number; turns: number }
  /** Lowers the target's DEF by `amount` (0.25 = −25%). */
  | { kind: "def_down"; amount: number; turns: number }
  /** Absorbs damage up to `ratioOfMaxHp` × the target's max HP. */
  | { kind: "shield"; ratioOfMaxHp: number; turns: number }
  /** Enemies' single-target skills must hit this unit. */
  | { kind: "taunt"; turns: number }
  /** Pushes the target back on the turn gauge by `ratio` of a full turn. */
  | { kind: "delay_turn"; ratio: number };

/** Visual impact styles the battle screen can draw for a skill (chosen by the admin). */
export const SKILL_FX = ["slash", "spark", "fire", "guard", "heal", "eclipse", "meteor", "orb", "smoke", "shatter"] as const;
export type SkillFx = (typeof SKILL_FX)[number];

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
  /** Icon image URL set by the admin. When missing, the battle screen uses its built-in icons. */
  icon?: string;
  /** Impact animation set by the admin. When missing, the battle screen picks its own. */
  fx?: SkillFx;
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
  /** Hidden by the admin: not in the gacha, and not listed to players who do not own it. */
  hidden?: boolean;
  /** Display order set by the admin (lower first). */
  sortOrder?: number;
}

export interface OwnedCharacter {
  characterId: string;
  level: number;
  dupes: number;
  /** XP inside the current level (0 at max level). */
  xp: number;
}

export interface StageDef {
  id: string;
  name: string;
  order: number;
  enemies: { characterId: string; level: number }[];
  /** Gems for the first clear. Must match the `stages` table in Supabase. */
  firstClearGems: number;
  /** XP each fighter on the field gets for a win (reserves get half). Must match `stages.xp_reward` in Supabase. */
  xpReward: number;
  /** 3rd star: win before the enemy side has had more than this many turns (client only). */
  turnLimit: number;
}

export interface BannerDef {
  id: string;
  name: string;
  costPerPull: number;
  /** Chance of each tier per pull (sums to 1). Tiers with no character in the pool are skipped. */
  rates: Record<Rarity, number>;
  /** Chance of SSR or better (rates.SSR + rates.UR). Kept for screens that show one number. */
  ssrRate: number;
  /** Pull number at which an SSR or better is guaranteed. */
  hardPity: number;
  featured: string[];
  /**
   * Characters in the banner with their weight inside their tier. Online it comes from the
   * `banner_pool` table; when missing (offline), every listed character has weight 1.
   */
  pool?: { characterId: string; weight: number }[];
}

export interface PullResult {
  characterId: string;
  rarity: Rarity;
  isNew: boolean;
}
