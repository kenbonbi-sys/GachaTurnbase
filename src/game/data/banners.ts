import { RARITIES, type BannerDef, type Rarity } from "../types";

// Mirrors the `banners` / `banner_pool` tables in Supabase (supabase/seed.sql).
// In online mode the server is authoritative: the catalog load overwrites these objects
// in place with the admin's settings (see applyBannerCatalog). Offline they drive the gacha.
export const BANNERS: BannerDef[] = [
  {
    id: "standard",
    name: "Shinobi Legends",
    costPerPull: 160,
    // Same odds as before the four tiers existed: 10% SSR, otherwise SR.
    rates: { R: 0, SR: 0.9, SSR: 0.1, UR: 0 },
    ssrRate: 0.1,
    hardPity: 30,
    featured: ["madara", "kaguya"],
  },
];

/** One row of the `banners` table as the game reads it (rate_* are missing before the catalog migration). */
export interface BannerRow {
  id: string;
  name: string;
  cost_per_pull: number;
  hard_pity: number;
  ssr_rate: number;
  rate_r?: number | null;
  rate_sr?: number | null;
  rate_ssr?: number | null;
  rate_ur?: number | null;
}

/** One row of the `banner_pool` table. */
export interface PoolRow {
  banner_id: string;
  character_id: string;
  weight: number;
  featured?: boolean | null;
}

/** Valid tier odds (each 0–1, summing to 1), or null. */
export function parseRates(r: Partial<Record<Rarity, unknown>>): Record<Rarity, number> | null {
  const out = {} as Record<Rarity, number>;
  for (const k of RARITIES) {
    const v = r[k];
    if (typeof v !== "number" || !Number.isFinite(v) || v < 0 || v > 1) return null;
    out[k] = v;
  }
  const sum = RARITIES.reduce((s, k) => s + out[k], 0);
  return Math.abs(sum - 1) < 1e-6 ? out : null;
}

/**
 * Applies the banner settings stored online (admin page) onto BANNERS, in place, so every
 * screen holding a banner object sees them. `knownIds` limits the pool to characters the
 * game can draw. Bad values keep the current ones.
 */
export function applyBannerCatalog(rows: BannerRow[], pool: PoolRow[], knownIds: (id: string) => boolean) {
  for (const row of rows) {
    let b = BANNERS.find((x) => x.id === row.id);
    if (!b) {
      b = { id: row.id, name: row.name, costPerPull: 160, rates: { R: 0, SR: 0.9, SSR: 0.1, UR: 0 }, ssrRate: 0.1, hardPity: 30, featured: [] };
      BANNERS.push(b);
    }
    if (typeof row.name === "string" && row.name.trim()) b.name = row.name;
    if (Number.isInteger(row.cost_per_pull) && row.cost_per_pull > 0) b.costPerPull = row.cost_per_pull;
    if (Number.isInteger(row.hard_pity) && row.hard_pity > 0) b.hardPity = row.hard_pity;
    const rates =
      row.rate_r === undefined || row.rate_r === null
        ? parseRates({ R: 0, SR: 1 - row.ssr_rate, SSR: row.ssr_rate, UR: 0 }) // database before the 4-tier migration
        : parseRates({ R: row.rate_r, SR: row.rate_sr, SSR: row.rate_ssr, UR: row.rate_ur });
    if (rates) {
      b.rates = rates;
      b.ssrRate = rates.SSR + rates.UR;
    }
    const entries = pool.filter((p) => p.banner_id === row.id && knownIds(p.character_id) && p.weight > 0);
    b.pool = entries.map((p) => ({ characterId: p.character_id, weight: p.weight }));
    const featured = entries.filter((p) => p.featured).map((p) => p.character_id);
    if (featured.length > 0 || entries.some((p) => p.featured === false)) b.featured = featured;
  }
}

export const STARTING_GEMS = 2000;
export const STARTER_CHARACTER = "sasuke";
