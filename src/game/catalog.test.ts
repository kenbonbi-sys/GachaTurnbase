import { afterEach, describe, expect, it } from "vitest";
import { createBattle, simulate } from "./battle/engine";
import { BANNERS, applyBannerCatalog, parseRates } from "./data/banners";
import {
  type Kit,
  characterErrors,
  describeSkill,
  effectErrors,
  kitErrors,
  parseKit,
  skillsToKit,
  starterKit,
} from "./data/character-schema";
import { CHARACTERS, CHARACTER_LIST, applyCatalog, getCharacter, getDefaults, knownOnly, resetCatalog } from "./data/characters";
import { getStage } from "./data/stages";
import { bannerPool, rollOnce, tierOdds } from "./gacha";
import type { BannerDef } from "./types";

const original = structuredClone(BANNERS);
afterEach(() => {
  resetCatalog();
  BANNERS.splice(0, BANNERS.length, ...structuredClone(original));
});

const newRow = (over: Record<string, unknown> = {}) => ({
  id: "naruto",
  name: "Naruto",
  title: "Nine-Tails Jinchuriki",
  rarity: "UR",
  role: "attacker",
  hp: 1200,
  atk: 140,
  def: 60,
  spd: 112,
  sprite_url: "https://cdn.example/naruto/1.png",
  kit: starterKit(),
  enabled: true,
  sort_order: 5,
  ...over,
});

describe("character schema", () => {
  it("accepts every built-in kit", () => {
    for (const id of ["sasuke", "itachi", "madara", "kaguya"]) {
      expect(kitErrors(skillsToKit(getCharacter(id)))).toEqual([]);
    }
  });

  it("checks effect parameters against their limits", () => {
    expect(effectErrors({ kind: "damage", multiplier: 2 })).toEqual([]);
    expect(effectErrors({ kind: "damage", multiplier: 50 })).toHaveLength(1);
    expect(effectErrors({ kind: "burn", ratioOfAtk: 0.3, turns: 1.5 })).toHaveLength(1);
    expect(effectErrors({ kind: "explode" })).toEqual(["Loại hiệu ứng không hợp lệ"]);
    expect(effectErrors({ kind: "damage", multiplier: 1, bonus: { when: "target_stunned", factor: 9 } })).toHaveLength(1);
  });

  it("rejects effects aimed at the wrong side, and slot rules", () => {
    const kit = starterKit();
    kit.skill = { ...kit.skill, target: "all_enemies", effects: [{ kind: "heal", ratioOfAtk: 1 }] };
    kit.basic = { ...kit.basic, cooldown: 2 };
    kit.ultimate = { ...kit.ultimate, energyCost: undefined };
    const errors = kitErrors(kit);
    expect(errors.some((e) => e.includes("Hồi máu"))).toBe(true);
    expect(errors.some((e) => e.includes("đánh thường không có hồi chiêu"))).toBe(true);
    expect(errors.some((e) => e.includes("tuyệt kỹ cần năng lượng"))).toBe(true);
  });

  it("validates a whole character draft", () => {
    const draft = { id: "naruto", name: "Naruto", title: "", rarity: "UR", role: "attacker", baseStats: { hp: 1200, atk: 140, def: 60, spd: 112 }, kit: starterKit() };
    expect(characterErrors(draft)).toEqual([]);
    expect(characterErrors({ ...draft, id: "Naruto Uzumaki" })).toHaveLength(1);
    expect(characterErrors({ ...draft, rarity: "LR", baseStats: { hp: 0, atk: 1, def: 1, spd: 1 } })).toHaveLength(2);
  });

  it("parseKit drops unknown keys and keeps icon paths", () => {
    const raw = structuredClone(starterKit()) as Kit & { extra?: number };
    (raw.basic as unknown as Record<string, unknown>).evil = "<script>";
    raw.skill.icon = "naruto/icon-skill-1.png";
    const kit = parseKit(raw)!;
    expect(kit).not.toBeNull();
    expect(Object.keys(kit.basic)).not.toContain("evil");
    expect(kit.skill.icon).toBe("naruto/icon-skill-1.png");
    expect(parseKit({ ...raw, ultimate: null })).toBeNull();
  });

  it("writes an English description", () => {
    expect(describeSkill({ target: "all_enemies", effects: [{ kind: "damage", multiplier: 0.9 }, { kind: "burn", ratioOfAtk: 0.3, turns: 2 }] })).toBe(
      "Deal 90% ATK to all enemies, burn for 30% ATK at the start of their next 2 turns.",
    );
  });
});

describe("online catalog", () => {
  it("adds a new character the engine can fight with", () => {
    applyCatalog([newRow()], (p) => `https://cdn.example/${p}`);
    const c = getCharacter("naruto");
    expect(c).toMatchObject({ name: "Naruto", rarity: "UR", hidden: false, baseStats: { hp: 1200, atk: 140, def: 60, spd: 112 } });
    expect(CHARACTER_LIST.map((x) => x.id)).toContain("naruto");
    const end = simulate(createBattle([{ characterId: "naruto", level: 10, dupes: 0, xp: 0 }], getStage("1-1"), 3).state);
    expect(["victory", "defeat"]).toContain(end.result);
  });

  it("resolves skill icons through the given function", () => {
    const kit = starterKit();
    kit.ultimate.icon = "naruto/icon-ultimate-7.png";
    applyCatalog([newRow({ kit })], (p) => `https://cdn.example/${p}`);
    expect(getCharacter("naruto").ultimate.icon).toBe("https://cdn.example/naruto/icon-ultimate-7.png");
    expect(getCharacter("naruto").ultimate.fx).toBe("meteor");
  });

  it("overrides a built-in character and falls back for NULL columns", () => {
    applyCatalog([{ id: "sasuke", name: "Sasuke U.", rarity: "SSR", hp: null, atk: null, def: null, spd: null, sprite_url: null, kit: null, enabled: true }]);
    const s = getCharacter("sasuke");
    expect(s).toMatchObject({ name: "Sasuke U.", rarity: "SSR", title: "Lightning Avenger" });
    expect(s.baseStats).toEqual(getDefaults("sasuke").baseStats);
    expect(s.skill.name).toBe("Chidori");
  });

  it("a broken row becomes a hidden placeholder instead of crashing", () => {
    applyCatalog([newRow({ id: "broken", kit: { basic: "nope" }, hp: -5 })]);
    const b = getCharacter("broken");
    expect(b.hidden).toBe(true);
    expect(b.skill.effects.length).toBeGreaterThan(0);
    expect(getDefaults("broken").baseStats.hp).toBeGreaterThan(0); // admin page helper does not throw
  });

  it("hidden characters stay in the list but leave the gacha", () => {
    applyCatalog([newRow({ enabled: false })]);
    expect(getCharacter("naruto").hidden).toBe(true);
    expect(bannerPool(BANNERS[0]).map((p) => p.characterId)).not.toContain("naruto");
  });

  it("sorts by the admin order, built-ins first by default", () => {
    applyCatalog([newRow({ sort_order: -1 })]);
    expect(CHARACTER_LIST[0].id).toBe("naruto");
    resetCatalog();
    expect(CHARACTER_LIST.map((c) => c.id)).toEqual(["sasuke", "itachi", "madara", "kaguya"]);
    expect(Object.keys(CHARACTERS)).not.toContain("naruto");
  });

  it("drops owned characters the game does not know instead of crashing screens", () => {
    const owned = [
      { characterId: "sasuke", level: 1, dupes: 0, xp: 0 },
      { characterId: "naruto", level: 3, dupes: 1 },
    ];
    expect(knownOnly(owned).map((o) => o.characterId)).toEqual(["sasuke"]); // catalog not loaded
    applyCatalog([newRow()]);
    expect(knownOnly(owned)).toHaveLength(2);
  });

  it("ignores rows with an invalid id", () => {
    applyCatalog([newRow({ id: "../evil" })]);
    expect(Object.hasOwn(CHARACTERS, "../evil")).toBe(false);
  });
});

describe("banner catalog", () => {
  it("parseRates needs four odds summing to 1", () => {
    expect(parseRates({ R: 0.55, SR: 0.32, SSR: 0.1, UR: 0.03 })).not.toBeNull();
    expect(parseRates({ R: 0.5, SR: 0.32, SSR: 0.1, UR: 0.03 })).toBeNull();
    expect(parseRates({ R: -1, SR: 1, SSR: 0.5, UR: 0.5 })).toBeNull();
  });

  it("reads 4-tier odds, pool and featured from the database", () => {
    applyCatalog([newRow()]);
    applyBannerCatalog(
      [{ id: "standard", name: "Shinobi Legends", cost_per_pull: 200, hard_pity: 40, ssr_rate: 0.1, rate_r: 0.55, rate_sr: 0.32, rate_ssr: 0.1, rate_ur: 0.03 }],
      [
        { banner_id: "standard", character_id: "sasuke", weight: 1, featured: false },
        { banner_id: "standard", character_id: "naruto", weight: 2, featured: true },
        { banner_id: "standard", character_id: "ghost", weight: 1, featured: true },
      ],
      (id) => Object.hasOwn(CHARACTERS, id),
    );
    const b = BANNERS[0];
    expect(b).toMatchObject({ costPerPull: 200, hardPity: 40, featured: ["naruto"] });
    expect(b.ssrRate).toBeCloseTo(0.13);
    expect(b.pool).toEqual([
      { characterId: "sasuke", weight: 1 },
      { characterId: "naruto", weight: 2 },
    ]);
  });

  it("a database without the 4-tier columns keeps the old SR/SSR odds", () => {
    applyBannerCatalog([{ id: "standard", name: "Shinobi Legends", cost_per_pull: 160, hard_pity: 30, ssr_rate: 0.1 }], [], () => true);
    expect(BANNERS[0].rates).toEqual({ R: 0, SR: 0.9, SSR: 0.1, UR: 0 });
    expect(BANNERS[0].featured).toEqual(["madara", "kaguya"]);
  });
});

describe("4-tier gacha", () => {
  const banner = (over: Partial<BannerDef> = {}): BannerDef => ({
    id: "t",
    name: "T",
    costPerPull: 1,
    rates: { R: 0.55, SR: 0.32, SSR: 0.1, UR: 0.03 },
    ssrRate: 0.13,
    hardPity: 30,
    featured: [],
    ...over,
  });

  it("skips tiers with no character and rescales the rest", () => {
    // Built-ins are SR and SSR only: R and UR have nobody.
    const odds = tierOdds(banner(), bannerPool(banner()), 0);
    expect(Object.keys(odds).sort()).toEqual(["SR", "SSR"]);
    expect(odds.SR! + odds.SSR!).toBeCloseTo(1);
    expect(odds.SSR).toBeCloseTo(0.1 / 0.42);
  });

  it("pity guarantees SSR or better, keeping SSR/UR relative odds", () => {
    applyCatalog([newRow()]); // naruto is UR
    const b = banner();
    const odds = tierOdds(b, bannerPool(b), b.hardPity - 1);
    expect(Object.keys(odds).sort()).toEqual(["SSR", "UR"]);
    expect(odds.UR).toBeCloseTo(0.03 / 0.13);
    const r = rollOnce(b, b.hardPity - 1, () => 0.999);
    expect(["SSR", "UR"]).toContain(r.rarity);
    expect(r.pityAfter).toBe(0);
  });

  it("low random numbers are the rare tiers; UR also resets pity", () => {
    applyCatalog([newRow()]);
    const r = rollOnce(banner(), 7, () => 0.0001);
    expect(r).toEqual({ characterId: "naruto", rarity: "UR", pityAfter: 0 });
  });

  it("uses pool weights inside a tier", () => {
    const b = banner({ rates: { R: 0, SR: 1, SSR: 0, UR: 0 }, pool: [{ characterId: "sasuke", weight: 1 }, { characterId: "itachi", weight: 3 }] });
    const counts = { sasuke: 0, itachi: 0 } as Record<string, number>;
    for (let i = 0; i < 400; i++) counts[rollOnce(b, 0, () => (i + 0.5) / 400).characterId]++;
    // First random() picks the tier (only SR), second picks the character: same value both times here.
    expect(counts.itachi).toBeGreaterThan(counts.sasuke * 2);
  });

  it("never draws a hidden character or one missing from the pool", () => {
    applyCatalog([newRow({ enabled: false })]);
    const b = banner({ pool: [{ characterId: "naruto", weight: 5 }, { characterId: "madara", weight: 1 }] });
    for (let i = 0; i < 50; i++) expect(rollOnce(b, 0, () => i / 50).characterId).toBe("madara");
  });

  it("keeps the exact pre-4-tier results for the default banner", () => {
    expect(rollOnce(BANNERS[0], 5, () => 0.99)).toEqual({ characterId: "itachi", rarity: "SR", pityAfter: 6 });
    expect(rollOnce(BANNERS[0], 5, () => 0.05).rarity).toBe("SSR");
  });
});
