// Client-side gacha roll, used only by offline mock mode.
// Online, the Postgres function `public.pull_gacha` is authoritative (same rules).
import { CHARACTER_LIST } from "./data/characters";
import type { BannerDef, Rarity } from "./types";

export function rollOnce(
  banner: BannerDef,
  pityCount: number,
  random: () => number = Math.random,
): { characterId: string; rarity: Rarity; pityAfter: number } {
  const forcedSsr = pityCount + 1 >= banner.hardPity;
  const rarity: Rarity = forcedSsr || random() < banner.ssrRate ? "SSR" : "SR";
  const pool = CHARACTER_LIST.filter((c) => c.rarity === rarity);
  const pick = pool[Math.floor(random() * pool.length)];
  return {
    characterId: pick.id,
    rarity,
    pityAfter: rarity === "SSR" ? 0 : pityCount + 1,
  };
}
