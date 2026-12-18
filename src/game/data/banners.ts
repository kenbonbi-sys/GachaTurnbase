import type { BannerDef } from "../types";

// Mirrors the `banners` / `banner_pool` tables in Supabase (supabase/seed.sql).
// In online mode the server is authoritative; this copy drives the UI and offline mock mode.
export const BANNERS: BannerDef[] = [
  {
    id: "standard",
    name: "Shinobi Legends",
    costPerPull: 160,
    ssrRate: 0.1,
    hardPity: 30,
    featured: ["madara", "kaguya"],
  },
];

export const STARTING_GEMS = 1600;
export const STARTER_CHARACTER = "sasuke";
