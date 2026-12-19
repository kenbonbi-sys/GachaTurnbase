// Client-side gacha roll, used only by offline mock mode.
// Online, the Postgres function `public.pull_gacha` is authoritative and follows the same rules:
// - Tiers are tried rarest first (UR, SSR, SR, R): a low random number means a rare pull.
// - Only tiers with at least one character in the banner pool count; their odds are rescaled
//   to 100%, so a tier with no characters (e.g. no R yet) can never be rolled.
// - Hard pity guarantees SSR or better (SSR and UR keep their relative odds).
// - Pity resets on SSR or UR.
import { CHARACTER_LIST } from "./data/characters";
import type { BannerDef, Rarity } from "./types";

const ROLL_ORDER: Rarity[] = ["UR", "SSR", "SR", "R"];
const TOP_TIERS: Rarity[] = ["UR", "SSR"];

export interface PoolEntry {
  characterId: string;
  rarity: Rarity;
  weight: number;
}

/** Characters that can be pulled from this banner: not hidden, positive weight. */
export function bannerPool(banner: BannerDef): PoolEntry[] {
  const visible = CHARACTER_LIST.filter((c) => !c.hidden);
  if (!banner.pool) return visible.map((c) => ({ characterId: c.id, rarity: c.rarity, weight: 1 }));
  const byId = new Map(visible.map((c) => [c.id, c]));
  return banner.pool.flatMap((p) => {
    const c = byId.get(p.characterId);
    return c && p.weight > 0 ? [{ characterId: c.id, rarity: c.rarity, weight: p.weight }] : [];
  });
}

/** Odds of each tier for the next pull, after skipping empty tiers (and applying pity). */
export function tierOdds(banner: BannerDef, pool: PoolEntry[], pityCount: number): Partial<Record<Rarity, number>> {
  const available = ROLL_ORDER.filter((r) => pool.some((p) => p.rarity === r));
  const forced = pityCount + 1 >= banner.hardPity;
  const top = available.filter((r) => TOP_TIERS.includes(r));
  const tiers = forced && top.length > 0 ? top : available;
  const total = tiers.reduce((s, r) => s + banner.rates[r], 0);
  // Every possible tier has 0% (misconfigured banner): treat them as equally likely.
  return Object.fromEntries(tiers.map((r) => [r, total > 0 ? banner.rates[r] / total : 1 / tiers.length]));
}

export function rollOnce(
  banner: BannerDef,
  pityCount: number,
  random: () => number = Math.random,
  pool: PoolEntry[] = bannerPool(banner),
): { characterId: string; rarity: Rarity; pityAfter: number } {
  if (pool.length === 0) throw new Error("This banner has no characters");
  const odds = tierOdds(banner, pool, pityCount);
  const tiers = ROLL_ORDER.filter((r) => (odds[r] ?? 0) > 0);
  let roll = random();
  let rarity = tiers[tiers.length - 1];
  for (const r of tiers) {
    if (roll < odds[r]!) {
      rarity = r;
      break;
    }
    roll -= odds[r]!;
  }
  const inTier = pool.filter((p) => p.rarity === rarity);
  const totalWeight = inTier.reduce((s, p) => s + p.weight, 0);
  let pick = random() * totalWeight;
  let chosen = inTier[inTier.length - 1];
  for (const p of inTier) {
    if (pick < p.weight) {
      chosen = p;
      break;
    }
    pick -= p.weight;
  }
  return {
    characterId: chosen.characterId,
    rarity,
    pityAfter: TOP_TIERS.includes(rarity) ? 0 : pityCount + 1,
  };
}
