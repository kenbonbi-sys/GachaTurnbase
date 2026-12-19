import type { CharacterDef, Stats } from "../types";
import overrides from "./character-overrides.json";
import { parseSpriteVersion, parseStats } from "./character-overrides";

// MVP mock roster. Combat kits live in code; id + rarity are mirrored in the
// `characters` table (supabase/seed.sql) so the gacha can run server-side.
// Keep both in sync when adding characters.

const basic = (name: string, description: string) => ({
  id: "basic",
  name,
  description,
  target: "single_enemy" as const,
  effects: [{ kind: "damage" as const, multiplier: 1 }],
  cooldown: 0,
  energyGain: 25,
});

export const CHARACTERS: Record<string, CharacterDef> = {
  sasuke: {
    id: "sasuke",
    name: "Sasuke",
    title: "Lightning Avenger",
    rarity: "SR",
    role: "attacker",
    sprite: "/sprites/sasuke.png",
    baseStats: { hp: 900, atk: 120, def: 50, spd: 110 },
    basic: basic("Katana Slash", "Deal 100% ATK to one enemy."),
    skill: {
      id: "skill",
      name: "Chidori",
      description: "Deal 200% ATK to one enemy and lower its DEF by 25% for 2 turns.",
      target: "single_enemy",
      effects: [
        { kind: "damage", multiplier: 2.0 },
        { kind: "def_down", amount: 0.25, turns: 2 },
      ],
      cooldown: 2,
      energyGain: 30,
    },
    ultimate: {
      id: "ultimate",
      name: "Kirin",
      description: "Deal 360% ATK to one enemy. +50% damage if it is stunned.",
      target: "single_enemy",
      effects: [{ kind: "damage", multiplier: 3.6, bonus: { when: "target_stunned", factor: 1.5 } }],
      cooldown: 0,
      energyCost: 100,
      energyGain: 0,
    },
  },
  itachi: {
    id: "itachi",
    name: "Itachi",
    title: "Crimson Illusionist",
    rarity: "SR",
    role: "mage",
    sprite: "/sprites/itachi.png",
    baseStats: { hp: 850, atk: 110, def: 55, spd: 115 },
    basic: basic("Kunai Throw", "Deal 100% ATK to one enemy."),
    skill: {
      id: "skill",
      name: "Amaterasu",
      description: "Deal 90% ATK to all enemies and burn them for 30% ATK at the start of their next 2 turns.",
      target: "all_enemies",
      effects: [
        { kind: "damage", multiplier: 0.9 },
        { kind: "burn", ratioOfAtk: 0.3, turns: 2 },
      ],
      cooldown: 3,
      energyGain: 30,
    },
    ultimate: {
      id: "ultimate",
      name: "Tsukuyomi",
      description: "Deal 280% ATK to one enemy, 70% chance to stun for 1 turn.",
      target: "single_enemy",
      effects: [
        { kind: "damage", multiplier: 2.8 },
        { kind: "stun", chance: 0.7, turns: 1 },
      ],
      cooldown: 0,
      energyCost: 100,
      energyGain: 0,
    },
  },
  madara: {
    id: "madara",
    name: "Madara",
    title: "Ghost of the Clan",
    rarity: "SSR",
    role: "tank",
    sprite: "/sprites/madara.png",
    baseStats: { hp: 1300, atk: 125, def: 80, spd: 100 },
    basic: basic("Gunbai Strike", "Deal 100% ATK to one enemy."),
    skill: {
      id: "skill",
      name: "Susanoo",
      description: "Gain a shield of 20% max HP and taunt enemies for 2 turns.",
      target: "self",
      effects: [
        { kind: "shield", ratioOfMaxHp: 0.2, turns: 2 },
        { kind: "taunt", turns: 2 },
      ],
      cooldown: 3,
      energyGain: 30,
    },
    ultimate: {
      id: "ultimate",
      name: "Tengai Shinsei",
      description: "Deal 240% ATK to all enemies and push their turns back by 30%.",
      target: "all_enemies",
      effects: [
        { kind: "damage", multiplier: 2.4 },
        { kind: "delay_turn", ratio: 0.3 },
      ],
      cooldown: 0,
      energyCost: 100,
      energyGain: 0,
    },
  },
  kaguya: {
    id: "kaguya",
    name: "Kaguya",
    title: "Rabbit Goddess",
    rarity: "SSR",
    role: "support",
    sprite: "/sprites/kaguya.png",
    baseStats: { hp: 1100, atk: 130, def: 60, spd: 105 },
    basic: basic("Hair Bind", "Deal 100% ATK to one enemy."),
    skill: {
      id: "skill",
      name: "Divine Blessing",
      description: "Heal all allies for 120% ATK and raise their ATK by 20% for 2 turns.",
      target: "all_allies",
      effects: [
        { kind: "heal", ratioOfAtk: 1.2 },
        { kind: "buff_atk", amount: 0.2, turns: 2 },
      ],
      cooldown: 3,
      energyGain: 30,
    },
    ultimate: {
      id: "ultimate",
      name: "Truth-Seeking Orb",
      description: "Deal 200% ATK to all enemies and lower their DEF by 20% for 2 turns.",
      target: "all_enemies",
      effects: [
        { kind: "damage", multiplier: 2.0 },
        { kind: "def_down", amount: 0.2, turns: 2 },
      ],
      cooldown: 0,
      energyCost: 100,
      energyGain: 0,
    },
  },
};

// Apply admin edits (character-overrides.json). Stats above are the defaults: an
// override is only used when it is valid, so a broken JSON entry cannot break battles.
for (const [id, c] of Object.entries(CHARACTERS)) {
  const o = (overrides as Record<string, unknown>)[id] as Record<string, unknown> | undefined;
  const stats = parseStats(o?.baseStats);
  if (stats) c.baseStats = stats;
  const v = parseSpriteVersion(o?.spriteVersion);
  c.sprite = `/sprites/${id}.png${v > 0 ? `?v=${v}` : ""}`;
}

export const CHARACTER_LIST = Object.values(CHARACTERS);

// Values before the online catalog is applied (code + JSON), so a value reset to
// NULL in the database goes back to these.
const DEFAULTS = Object.fromEntries(
  CHARACTER_LIST.map((c) => [c.id, { baseStats: { ...c.baseStats }, sprite: c.sprite }]),
);

/** Stats and sprite from code + JSON, ignoring the online catalog. */
export function getDefaults(id: string): { baseStats: Stats; sprite: string } {
  const d = DEFAULTS[id];
  return { baseStats: { ...d.baseStats }, sprite: d.sprite };
}

/** One row of the `characters` table (online mode). NULL = keep the default. */
export interface CatalogRow {
  id: string;
  hp: number | null;
  atk: number | null;
  def: number | null;
  spd: number | null;
  sprite_url: string | null;
}

/**
 * Applies admin edits stored in Supabase. Priority: database > character-overrides.json > code.
 * Invalid values are ignored, so a bad row can't break battles.
 */
export function applyCatalog(rows: CatalogRow[]) {
  for (const row of rows) {
    const c = CHARACTERS[row.id];
    if (!c || !Object.hasOwn(CHARACTERS, row.id)) continue;
    const stats = parseStats({ hp: row.hp, atk: row.atk, def: row.def, spd: row.spd });
    c.baseStats = stats ?? { ...DEFAULTS[row.id].baseStats };
    c.sprite = row.sprite_url ?? DEFAULTS[row.id].sprite;
  }
}

export function getCharacter(id: string): CharacterDef {
  const c = CHARACTERS[id];
  if (!c) throw new Error(`Unknown character: ${id}`);
  return c;
}
