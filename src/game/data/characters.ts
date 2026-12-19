import { RARITIES, ROLES, type CharacterDef, type Rarity, type Role, type Stats } from "../types";
import overrides from "./character-overrides.json";
import { parseSpriteVersion, parseStats } from "./character-overrides";
import { PLACEHOLDER_SPRITE, TEXT_LIMITS, kitToSkills, parseKit, starterKit } from "./character-schema";

// Built-in roster. Online, the `characters` table can override any of these and add new
// characters made in the admin page (see applyCatalog). Offline, this list is the game.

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

/**
 * Every known character, sorted for display. The same array object for the whole session:
 * applyCatalog refills it in place, so screens that imported it see characters added online.
 * Hidden characters stay in it (players who own them still need them).
 */
export const CHARACTER_LIST: CharacterDef[] = Object.values(CHARACTERS);

// Built-in characters before the online catalog is applied (code + JSON). A value reset to
// NULL in the database goes back to these.
const BUILT_IN_ORDER = Object.keys(CHARACTERS);
const DEFAULTS: Record<string, CharacterDef> = Object.fromEntries(
  CHARACTER_LIST.map((c) => [c.id, structuredClone(c)]),
);

export const isBuiltIn = (id: string) => Object.hasOwn(DEFAULTS, id);

/** A copy of a built-in character as written in the code (+ JSON), or null for admin-made ones. */
export function getBuiltIn(id: string): CharacterDef | null {
  return isBuiltIn(id) ? structuredClone(DEFAULTS[id]) : null;
}

/** Stats and sprite from code + JSON, ignoring the online catalog (current values for admin-made characters). */
export function getDefaults(id: string): { baseStats: Stats; sprite: string } {
  const d = Object.hasOwn(DEFAULTS, id) ? DEFAULTS[id] : CHARACTERS[id];
  if (!d) return { baseStats: { ...FALLBACK_STATS }, sprite: PLACEHOLDER_SPRITE };
  return { baseStats: { ...d.baseStats }, sprite: d.sprite };
}

const FALLBACK_STATS: Stats = { hp: 900, atk: 110, def: 55, spd: 105 };

/**
 * One row of the `characters` table, as the game reads it. For built-in characters NULL
 * means "keep the value in the code"; admin-made characters must have every field.
 */
export interface CatalogRow {
  id: string;
  name?: string | null;
  title?: string | null;
  rarity?: string | null;
  role?: string | null;
  hp: number | null;
  atk: number | null;
  def: number | null;
  spd: number | null;
  sprite_url: string | null;
  /** Skills in database form (see character-schema.ts). */
  kit?: unknown;
  /** false = hidden by the admin. */
  enabled?: boolean | null;
  sort_order?: number | null;
}

const validText = (v: unknown, max: number, allowEmpty = false): v is string =>
  typeof v === "string" && v.length <= max && (allowEmpty || v.trim().length > 0);
const validRarity = (v: unknown): v is Rarity => (RARITIES as readonly unknown[]).includes(v);
const validRole = (v: unknown): v is Role => (ROLES as readonly unknown[]).includes(v);

/** Builds the character for one catalog row. Never throws: bad data falls back to safe values. */
function fromRow(row: CatalogRow, iconUrl: (path: string) => string | null): CharacterDef {
  const builtIn = isBuiltIn(row.id) ? structuredClone(DEFAULTS[row.id]) : null;
  const stats = parseStats({ hp: row.hp, atk: row.atk, def: row.def, spd: row.spd });
  const kit = row.kit === null || row.kit === undefined ? null : parseKit(row.kit);
  const name = validText(row.name, TEXT_LIMITS.name) ? row.name.trim() : null;
  const rarity = validRarity(row.rarity) ? row.rarity : null;
  const role = validRole(row.role) ? row.role : null;
  const order = typeof row.sort_order === "number" && Number.isFinite(row.sort_order) ? row.sort_order : undefined;

  if (builtIn) {
    if (row.kit !== null && row.kit !== undefined && !kit) console.warn(`[catalog] ${row.id}: invalid kit, using built-in skills`);
    return {
      ...builtIn,
      ...(name ? { name } : {}),
      ...(validText(row.title, TEXT_LIMITS.title, true) ? { title: row.title.trim() } : {}),
      ...(rarity ? { rarity } : {}),
      ...(role ? { role } : {}),
      baseStats: stats ?? builtIn.baseStats,
      sprite: row.sprite_url ?? builtIn.sprite,
      ...(kit ? kitToSkills(kit, iconUrl) : {}),
      hidden: row.enabled === false,
      ...(order !== undefined ? { sortOrder: order } : {}),
    };
  }

  // Admin-made character. If something is broken it still exists (players may own it),
  // but hidden and with plain skills, so it can never crash a screen or a battle.
  const complete = name && rarity && role && stats && kit;
  if (!complete) console.warn(`[catalog] ${row.id}: incomplete or invalid data, shown as a placeholder`);
  return {
    id: row.id,
    name: name ?? row.id,
    title: validText(row.title, TEXT_LIMITS.title, true) ? row.title.trim() : "",
    rarity: rarity ?? "R",
    role: role ?? "attacker",
    sprite: row.sprite_url ?? PLACEHOLDER_SPRITE,
    baseStats: stats ?? { ...FALLBACK_STATS },
    ...kitToSkills(kit ?? starterKit(), iconUrl),
    hidden: !complete || row.enabled === false,
    ...(order !== undefined ? { sortOrder: order } : {}),
  };
}

function sortKey(c: CharacterDef) {
  if (c.sortOrder !== undefined) return c.sortOrder;
  const i = BUILT_IN_ORDER.indexOf(c.id);
  return i >= 0 ? i : 1_000_000;
}

/** Re-sorts CHARACTER_LIST in place from CHARACTERS. */
function rebuildList() {
  const all = Object.values(CHARACTERS).sort((a, b) => sortKey(a) - sortKey(b) || a.name.localeCompare(b.name));
  CHARACTER_LIST.splice(0, CHARACTER_LIST.length, ...all);
}

/**
 * Applies the online catalog (Supabase `characters` table). Priority: database >
 * character-overrides.json > code. Rows for unknown ids add new characters. Calling it
 * again with fresh rows replaces the previous result (built-ins not in `rows` keep their
 * code values). `iconUrl` turns a stored skill-icon path into a public URL.
 */
export function applyCatalog(rows: CatalogRow[], iconUrl: (path: string) => string | null = () => null) {
  for (const row of rows) {
    if (typeof row.id !== "string" || !/^[a-z0-9_-]{2,32}$/.test(row.id)) continue;
    CHARACTERS[row.id] = fromRow(row, iconUrl);
  }
  rebuildList();
}

/**
 * Drops owned entries the game does not know (e.g. an admin-made character when the online
 * catalog failed to load), so no screen ever asks for an unknown character. The player's
 * data is not changed: the character comes back on the next successful load.
 */
export function knownOnly<T extends { characterId: string }>(roster: T[]): T[] {
  const known = roster.filter((r) => Object.hasOwn(CHARACTERS, r.characterId));
  if (known.length < roster.length) console.warn("[catalog] skipped unknown owned characters");
  return known;
}

/** Back to the built-in roster only (drops online edits and admin-made characters). */
export function resetCatalog() {
  for (const id of Object.keys(CHARACTERS)) if (!isBuiltIn(id)) delete CHARACTERS[id];
  for (const id of BUILT_IN_ORDER) CHARACTERS[id] = structuredClone(DEFAULTS[id]);
  rebuildList();
}

export function getCharacter(id: string): CharacterDef {
  const c = Object.hasOwn(CHARACTERS, id) ? CHARACTERS[id] : undefined;
  if (!c) throw new Error(`Unknown character: ${id}`);
  return c;
}
