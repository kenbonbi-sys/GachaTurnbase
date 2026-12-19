// Rules for characters made in the admin page (stored in the `characters` table).
// One source of truth for: the admin form (labels, limits, defaults), validation before
// saving, and parsing when the game loads the catalog (a bad row never breaks the game).
//
// Skills are built only from effects the battle engine already supports (SkillEffect).
import {
  RARITIES,
  ROLES,
  SKILL_FX,
  type DamageCondition,
  type Rarity,
  type Role,
  type Skill,
  type SkillEffect,
  type SkillFx,
  type Stats,
  type TargetType,
} from "../types";
import { STAT_KEYS, statError } from "./character-overrides";

export const SKILL_SLOTS = ["basic", "skill", "ultimate"] as const;
export type SkillSlotName = (typeof SKILL_SLOTS)[number];

/** Character ids: lowercase letters, digits, "_" or "-"; also the storage folder name. */
export const ID_PATTERN = /^[a-z0-9_-]{2,32}$/;

export const TEXT_LIMITS = { name: 40, title: 60, skillName: 40, description: 200 } as const;
export const SKILL_LIMITS = {
  cooldown: { min: 0, max: 10 },
  energyCost: { min: 1, max: 100 },
  energyGain: { min: 0, max: 100 },
  effects: { min: 1, max: 6 },
} as const;

export const TARGETS: { value: TargetType; label: string; side: "enemy" | "ally" }[] = [
  { value: "single_enemy", label: "1 kẻ địch", side: "enemy" },
  { value: "all_enemies", label: "Toàn bộ kẻ địch", side: "enemy" },
  { value: "self", label: "Bản thân", side: "ally" },
  { value: "all_allies", label: "Toàn đội mình", side: "ally" },
];

export const DAMAGE_CONDITIONS: { value: DamageCondition; label: string }[] = [
  { value: "target_stunned", label: "Mục tiêu đang choáng" },
  { value: "target_burning", label: "Mục tiêu đang cháy" },
  { value: "target_below_half", label: "Mục tiêu dưới 50% HP" },
];

export interface ParamSpec {
  key: string;
  label: string;
  min: number;
  max: number;
  step: number;
  default: number;
  integer?: boolean;
}

type EffectKind = SkillEffect["kind"];

/** Every effect the engine supports: who it is for, its parameters and their limits. */
export const EFFECT_SPECS: Record<EffectKind, { label: string; side: "enemy" | "ally"; params: ParamSpec[] }> = {
  damage: {
    label: "Sát thương",
    side: "enemy",
    params: [{ key: "multiplier", label: "Hệ số ATK (1 = 100%)", min: 0.1, max: 10, step: 0.05, default: 1 }],
  },
  heal: {
    label: "Hồi máu",
    side: "ally",
    params: [{ key: "ratioOfAtk", label: "Hệ số ATK (1 = 100%)", min: 0.1, max: 5, step: 0.05, default: 1 }],
  },
  buff_atk: {
    label: "Tăng ATK",
    side: "ally",
    params: [
      { key: "amount", label: "Tăng (0.2 = +20%)", min: 0.05, max: 1, step: 0.05, default: 0.2 },
      { key: "turns", label: "Số lượt", min: 1, max: 5, step: 1, default: 2, integer: true },
    ],
  },
  stun: {
    label: "Choáng",
    side: "enemy",
    params: [
      { key: "chance", label: "Tỉ lệ (0.5 = 50%)", min: 0.05, max: 1, step: 0.05, default: 0.5 },
      { key: "turns", label: "Số lượt", min: 1, max: 2, step: 1, default: 1, integer: true },
    ],
  },
  burn: {
    label: "Đốt (burn)",
    side: "enemy",
    params: [
      { key: "ratioOfAtk", label: "Mỗi lượt (× ATK)", min: 0.05, max: 2, step: 0.05, default: 0.3 },
      { key: "turns", label: "Số lượt", min: 1, max: 5, step: 1, default: 2, integer: true },
    ],
  },
  def_down: {
    label: "Giảm DEF",
    side: "enemy",
    params: [
      { key: "amount", label: "Giảm (0.25 = −25%)", min: 0.05, max: 0.9, step: 0.05, default: 0.25 },
      { key: "turns", label: "Số lượt", min: 1, max: 5, step: 1, default: 2, integer: true },
    ],
  },
  shield: {
    label: "Khiên",
    side: "ally",
    params: [
      { key: "ratioOfMaxHp", label: "Lượng khiên (× HP tối đa)", min: 0.05, max: 1, step: 0.05, default: 0.2 },
      { key: "turns", label: "Số lượt", min: 1, max: 5, step: 1, default: 2, integer: true },
    ],
  },
  taunt: {
    label: "Khiêu khích (taunt)",
    side: "ally",
    params: [{ key: "turns", label: "Số lượt", min: 1, max: 3, step: 1, default: 2, integer: true }],
  },
  delay_turn: {
    label: "Đẩy lùi lượt",
    side: "enemy",
    params: [{ key: "ratio", label: "Đẩy lùi (0.3 = 30% lượt)", min: 0.05, max: 1, step: 0.05, default: 0.3 }],
  },
};

export const EFFECT_KINDS = Object.keys(EFFECT_SPECS) as EffectKind[];
export const BONUS_FACTOR = { min: 1.05, max: 3, step: 0.05, default: 1.5 } as const;

export const RARITY_LABELS: Record<Rarity, string> = { R: "R", SR: "SR", SSR: "SSR", UR: "UR" };
export const ROLE_LABELS: Record<Role, string> = {
  attacker: "Tấn công",
  mage: "Pháp sư",
  support: "Hỗ trợ",
  tank: "Đỡ đòn",
};
export const FX_LABELS: Record<SkillFx, string> = {
  slash: "Chém",
  spark: "Tia sét",
  fire: "Lửa",
  guard: "Phòng thủ",
  heal: "Hồi phục",
  eclipse: "Nhật thực",
  meteor: "Thiên thạch",
  orb: "Quả cầu",
  smoke: "Khói",
  shatter: "Vỡ vụn",
};

/** A skill as stored in the database (`kit` column). `icon` is a storage path, not a URL. */
export interface SkillData {
  name: string;
  description: string;
  target: TargetType;
  effects: SkillEffect[];
  cooldown: number;
  energyCost?: number;
  energyGain: number;
  fx?: SkillFx;
  icon?: string;
}
export type Kit = Record<SkillSlotName, SkillData>;

const isObj = (v: unknown): v is Record<string, unknown> => typeof v === "object" && v !== null && !Array.isArray(v);
const isNum = (v: unknown): v is number => typeof v === "number" && Number.isFinite(v);
const inRange = (v: unknown, min: number, max: number, integer = false) =>
  isNum(v) && v >= min && v <= max && (!integer || Number.isInteger(v));
const isText = (v: unknown, max: number, allowEmpty = false) =>
  typeof v === "string" && v.length <= max && (allowEmpty || v.trim().length > 0);

// ------------------------------------------------------------------ validation (messages in Vietnamese)

export function effectErrors(e: unknown): string[] {
  if (!isObj(e) || typeof e.kind !== "string" || !Object.hasOwn(EFFECT_SPECS, e.kind)) return ["Loại hiệu ứng không hợp lệ"];
  const spec = EFFECT_SPECS[e.kind as EffectKind];
  const errors: string[] = [];
  for (const p of spec.params) {
    if (!inRange(e[p.key], p.min, p.max, p.integer)) {
      errors.push(`${spec.label}: "${p.label}" phải ${p.integer ? "là số nguyên " : ""}từ ${p.min} đến ${p.max}`);
    }
  }
  if (e.kind === "damage" && e.bonus !== undefined) {
    const b = e.bonus;
    if (!isObj(b) || !DAMAGE_CONDITIONS.some((c) => c.value === b.when)) errors.push("Sát thương thưởng: điều kiện không hợp lệ");
    else if (!inRange(b.factor, BONUS_FACTOR.min, BONUS_FACTOR.max)) {
      errors.push(`Sát thương thưởng: hệ số từ ${BONUS_FACTOR.min} đến ${BONUS_FACTOR.max}`);
    }
  }
  return errors;
}

export function skillErrors(s: unknown, slot: SkillSlotName): string[] {
  const where = { basic: "Đánh thường", skill: "Kỹ năng", ultimate: "Tuyệt kỹ" }[slot];
  if (!isObj(s)) return [`${where}: thiếu dữ liệu`];
  const errors: string[] = [];
  const push = (m: string) => errors.push(`${where}: ${m}`);
  if (!isText(s.name, TEXT_LIMITS.skillName)) push(`tên từ 1 đến ${TEXT_LIMITS.skillName} ký tự`);
  if (!isText(s.description, TEXT_LIMITS.description, true)) push(`mô tả tối đa ${TEXT_LIMITS.description} ký tự`);
  const target = TARGETS.find((t) => t.value === s.target);
  if (!target) push("mục tiêu không hợp lệ");
  const L = SKILL_LIMITS;
  if (!inRange(s.cooldown, L.cooldown.min, L.cooldown.max, true)) push(`hồi chiêu từ ${L.cooldown.min} đến ${L.cooldown.max} lượt`);
  if (!inRange(s.energyGain, L.energyGain.min, L.energyGain.max, true)) push(`năng lượng nhận từ ${L.energyGain.min} đến ${L.energyGain.max}`);
  if (slot === "ultimate" && !inRange(s.energyCost, L.energyCost.min, L.energyCost.max, true)) {
    push(`tuyệt kỹ cần năng lượng từ ${L.energyCost.min} đến ${L.energyCost.max}`);
  }
  if (slot !== "ultimate" && s.energyCost !== undefined && s.energyCost !== null) push("chỉ tuyệt kỹ mới tốn năng lượng");
  if (slot === "basic" && s.cooldown !== 0) push("đánh thường không có hồi chiêu");
  if (s.fx !== undefined && s.fx !== null && !(SKILL_FX as readonly unknown[]).includes(s.fx)) push("kiểu hiệu ứng hình ảnh không hợp lệ");
  if (s.icon !== undefined && s.icon !== null && typeof s.icon !== "string") push("icon không hợp lệ");
  if (!Array.isArray(s.effects) || s.effects.length < L.effects.min || s.effects.length > L.effects.max) {
    push(`cần từ ${L.effects.min} đến ${L.effects.max} hiệu ứng`);
  } else {
    for (const e of s.effects) for (const m of effectErrors(e)) push(m);
    // Engine applies every effect to every target: a heal on enemies would heal them.
    if (target) {
      for (const e of s.effects) {
        const kind = isObj(e) ? (e.kind as EffectKind) : undefined;
        if (kind && Object.hasOwn(EFFECT_SPECS, kind) && EFFECT_SPECS[kind].side !== target.side) {
          push(
            `"${EFFECT_SPECS[kind].label}" dành cho ${EFFECT_SPECS[kind].side === "enemy" ? "kẻ địch" : "phe mình"}, không hợp với mục tiêu "${target.label}"`,
          );
        }
      }
    }
  }
  return errors;
}

export function kitErrors(kit: unknown): string[] {
  if (!isObj(kit)) return ["Thiếu bộ kỹ năng"];
  return SKILL_SLOTS.flatMap((slot) => skillErrors(kit[slot], slot));
}

/** Everything the admin can set on a character (a new one must pass all of it). */
export interface CharacterDraft {
  id: string;
  name: string;
  title: string;
  rarity: Rarity;
  role: Role;
  baseStats: Stats;
  kit: Kit;
}

export function characterErrors(d: unknown): string[] {
  if (!isObj(d)) return ["Thiếu dữ liệu nhân vật"];
  const errors: string[] = [];
  if (typeof d.id !== "string" || !ID_PATTERN.test(d.id)) {
    errors.push("Mã nhân vật: 2–32 ký tự, chỉ chữ thường không dấu, số, _ hoặc -");
  }
  if (!isText(d.name, TEXT_LIMITS.name)) errors.push(`Tên: từ 1 đến ${TEXT_LIMITS.name} ký tự`);
  if (!isText(d.title, TEXT_LIMITS.title, true)) errors.push(`Danh hiệu: tối đa ${TEXT_LIMITS.title} ký tự`);
  if (!(RARITIES as readonly unknown[]).includes(d.rarity)) errors.push("Độ hiếm không hợp lệ");
  if (!(ROLES as readonly unknown[]).includes(d.role)) errors.push("Vai trò không hợp lệ");
  const stats = isObj(d.baseStats) ? d.baseStats : {};
  for (const k of STAT_KEYS) {
    const m = statError(k, stats[k]);
    if (m) errors.push(`${k.toUpperCase()}: ${m}`);
  }
  errors.push(...kitErrors(d.kit));
  return errors;
}

// ------------------------------------------------------------------ parsing (clean copies, unknown keys dropped)

function cleanEffect(e: SkillEffect): SkillEffect {
  const out: Record<string, unknown> = { kind: e.kind };
  for (const p of EFFECT_SPECS[e.kind].params) out[p.key] = (e as unknown as Record<string, unknown>)[p.key];
  if (e.kind === "damage" && e.bonus) out.bonus = { when: e.bonus.when, factor: e.bonus.factor };
  return out as unknown as SkillEffect;
}

function cleanSkill(s: SkillData): SkillData {
  return {
    name: s.name.trim(),
    description: s.description.trim(),
    target: s.target,
    effects: s.effects.map(cleanEffect),
    cooldown: s.cooldown,
    ...(s.energyCost !== undefined && s.energyCost !== null ? { energyCost: s.energyCost } : {}),
    energyGain: s.energyGain,
    ...(s.fx ? { fx: s.fx } : {}),
    ...(typeof s.icon === "string" && s.icon ? { icon: s.icon } : {}),
  };
}

/** A valid kit as a clean object, or null when anything is wrong. */
export function parseKit(kit: unknown): Kit | null {
  if (kitErrors(kit).length > 0) return null;
  const k = kit as Kit;
  return { basic: cleanSkill(k.basic), skill: cleanSkill(k.skill), ultimate: cleanSkill(k.ultimate) };
}

/** Kit (database form) → the three engine skills. `iconUrl` turns a stored icon path into a URL. */
export function kitToSkills(kit: Kit, iconUrl: (path: string) => string | null = () => null): Record<SkillSlotName, Skill> {
  const make = (slot: SkillSlotName): Skill => {
    const s = kit[slot];
    const icon = s.icon ? iconUrl(s.icon) : null;
    return {
      id: slot,
      name: s.name,
      description: s.description,
      target: s.target,
      effects: s.effects.map(cleanEffect),
      cooldown: s.cooldown,
      ...(s.energyCost !== undefined ? { energyCost: s.energyCost } : {}),
      energyGain: s.energyGain,
      ...(icon ? { icon } : {}),
      ...(s.fx ? { fx: s.fx } : {}),
    };
  };
  return { basic: make("basic"), skill: make("skill"), ultimate: make("ultimate") };
}

/** The three engine skills → kit (database form), e.g. to start editing a built-in character. */
export function skillsToKit(c: Record<SkillSlotName, Skill>): Kit {
  const make = (s: Skill): SkillData => ({
    name: s.name,
    description: s.description,
    target: s.target,
    effects: s.effects.map(cleanEffect),
    cooldown: s.cooldown,
    ...(s.energyCost !== undefined ? { energyCost: s.energyCost } : {}),
    energyGain: s.energyGain,
    ...(s.fx ? { fx: s.fx } : {}),
  });
  return { basic: make(c.basic), skill: make(c.skill), ultimate: make(c.ultimate) };
}

// ------------------------------------------------------------------ helpers for the admin form

export function defaultEffect(kind: EffectKind): SkillEffect {
  const out: Record<string, unknown> = { kind };
  for (const p of EFFECT_SPECS[kind].params) out[p.key] = p.default;
  return out as unknown as SkillEffect;
}

/** A playable starting kit for a new character (one hit, one stronger hit, one ultimate). */
export function starterKit(): Kit {
  return {
    basic: { name: "Strike", description: "Deal 100% ATK to one enemy.", target: "single_enemy", effects: [defaultEffect("damage")], cooldown: 0, energyGain: 25, fx: "slash" },
    skill: {
      name: "Power Strike",
      description: "Deal 200% ATK to one enemy.",
      target: "single_enemy",
      effects: [{ kind: "damage", multiplier: 2 }],
      cooldown: 2,
      energyGain: 30,
      fx: "spark",
    },
    ultimate: {
      name: "Finisher",
      description: "Deal 350% ATK to one enemy.",
      target: "single_enemy",
      effects: [{ kind: "damage", multiplier: 3.5 }],
      cooldown: 0,
      energyCost: 100,
      energyGain: 0,
      fx: "meteor",
    },
  };
}

const pct = (n: number) => `${Math.round(n * 100)}%`;
const turns = (n: number) => `${n} turn${n > 1 ? "s" : ""}`;
const WHO: Record<TargetType, string> = {
  single_enemy: "one enemy",
  all_enemies: "all enemies",
  self: "self",
  all_allies: "all allies",
};
const WHEN: Record<DamageCondition, string> = {
  target_stunned: "the target is stunned",
  target_burning: "the target is burning",
  target_below_half: "the target is below 50% HP",
};

/** English sentence for a skill (the game UI is in English), for the admin's "write it for me" button. */
export function describeSkill(s: Pick<SkillData, "target" | "effects">): string {
  const who = WHO[s.target];
  const parts = s.effects.map((e) => {
    switch (e.kind) {
      case "damage":
        return `deal ${pct(e.multiplier)} ATK to ${who}` + (e.bonus ? ` (+${pct(e.bonus.factor - 1)} if ${WHEN[e.bonus.when]})` : "");
      case "heal":
        return `heal ${who} for ${pct(e.ratioOfAtk)} ATK`;
      case "buff_atk":
        return `raise ATK of ${who} by ${pct(e.amount)} for ${turns(e.turns)}`;
      case "stun":
        return `${pct(e.chance)} chance to stun for ${turns(e.turns)}`;
      case "burn":
        return `burn for ${pct(e.ratioOfAtk)} ATK at the start of their next ${turns(e.turns)}`;
      case "def_down":
        return `lower DEF by ${pct(e.amount)} for ${turns(e.turns)}`;
      case "shield":
        return `shield of ${pct(e.ratioOfMaxHp)} max HP for ${turns(e.turns)}`;
      case "taunt":
        return `taunt enemies for ${turns(e.turns)}`;
      case "delay_turn":
        return `push their turns back by ${pct(e.ratio)}`;
    }
  });
  const text = parts.join(", ");
  return text.charAt(0).toUpperCase() + text.slice(1) + ".";
}

/** Grey silhouette shown when a character's picture is missing or failed to load. */
export const PLACEHOLDER_SPRITE =
  "data:image/svg+xml;utf8," +
  encodeURIComponent(
    '<svg xmlns="http://www.w3.org/2000/svg" width="96" height="192" viewBox="0 0 24 48" shape-rendering="crispEdges">' +
      '<rect x="8" y="2" width="8" height="8" fill="#4b4380"/><rect x="6" y="11" width="12" height="17" fill="#4b4380"/>' +
      '<rect x="3" y="12" width="3" height="12" fill="#4b4380"/><rect x="18" y="12" width="3" height="12" fill="#4b4380"/>' +
      '<rect x="7" y="28" width="4" height="16" fill="#4b4380"/><rect x="13" y="28" width="4" height="16" fill="#4b4380"/>' +
      '<rect x="10" y="5" width="4" height="2" fill="#9b93c9"/></svg>',
  );
