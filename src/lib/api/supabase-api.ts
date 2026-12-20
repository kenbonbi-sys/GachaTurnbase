import type { SupabaseClient } from "@supabase/supabase-js";
import { applyBannerCatalog, type BannerRow, type PoolRow } from "@/game/data/banners";
import { CHARACTERS, applyCatalog, knownOnly, type CatalogRow } from "@/game/data/characters";
import type { PullResult, Rarity } from "@/game/types";
import { getSupabase } from "@/lib/supabase/client";
import type { BattleReward, GameApi, PlayerData } from "./types";

/** Thrown by load() when nobody is signed in yet: the game shows the welcome screen. */
export class NeedsWelcomeError extends Error {
  constructor() {
    super("needs welcome");
  }
}

interface SessionInfo {
  userId: string;
  isGuest: boolean;
  username: string | null;
}

// Shared in-flight promise so concurrent callers (React StrictMode) read the session once.
let sessionPromise: Promise<SessionInfo> | null = null;

/** The signed-in user, or NeedsWelcomeError. Guests are only created from the welcome screen. */
function ensureSession(): Promise<SessionInfo> {
  sessionPromise ??= (async () => {
    const { data, error } = await getSupabase().auth.getSession();
    // A failed token refresh (bad network) also comes back without a session: that is a
    // connection problem (Retry), not "nobody signed in" (welcome screen).
    if (error) throw new Error(`Couldn't reach the server: ${error.message}`);
    const user = data.session?.user;
    if (!user) throw new NeedsWelcomeError();
    return describeUser(user);
  })().catch((e) => {
    sessionPromise = null; // allow retry
    throw e;
  });
  return sessionPromise;
}

/** A guest has no email; a registered player has a username (players.example.com) or a real email. */
export function describeUser(user: { id: string; email?: string | null }): SessionInfo {
  const email = user.email ?? "";
  const isGuest = !email;
  // The name comes from the account's email, not from metadata (players can edit metadata).
  const username = isGuest ? null : email.endsWith("@players.example.com") ? email.split("@")[0] : email;
  return { userId: user.id, isGuest, username };
}

let touchedUser: string | null = null;

/** Forget the cached session (after signing in / out). */
export function resetSession() {
  sessionPromise = null;
}

export const SPRITE_BUCKET = "character-sprites";

/** Public URL of an uploaded sprite, or null when the path is missing or malformed. */
export function spriteUrl(supabase: SupabaseClient, id: string, path: unknown): string | null {
  if (typeof path !== "string" || !/^[a-z0-9_-]+\/[0-9]+\.png$/.test(path) || !path.startsWith(`${id}/`)) return null;
  return supabase.storage.from(SPRITE_BUCKET).getPublicUrl(path).data.publicUrl;
}

/** Skill icons live next to the sprites: <id>/icon-<slot>-<timestamp>.png */
export const ICON_PATH = /^[a-z0-9_-]{2,32}\/icon-(basic|skill|ultimate)-[0-9]+\.png$/;

/** Public URL of an uploaded skill icon, or null when the path is malformed. */
export function iconUrl(supabase: SupabaseClient, path: unknown): string | null {
  if (typeof path !== "string" || !ICON_PATH.test(path)) return null;
  return supabase.storage.from(SPRITE_BUCKET).getPublicUrl(path).data.publicUrl;
}

// The online catalog (characters made or edited in the admin page, banner odds and pool) is
// fetched once per page load. If it fails (e.g. a migration has not been run yet) the game
// keeps the built-in values. `select("*")` works before and after the catalog migration:
// columns that do not exist yet are simply missing from the rows.
let catalogPromise: Promise<void> | null = null;

function loadCatalog(): Promise<void> {
  catalogPromise ??= (async () => {
    const supabase = getSupabase();
    const [chars, banners, pool] = await Promise.all([
      supabase.from("characters").select("*"),
      supabase.from("banners").select("*"),
      supabase.from("banner_pool").select("*"),
    ]);
    if (chars.error) {
      console.warn("[catalog] using built-in character data:", chars.error.message);
      catalogPromise = null; // try again on the next load (e.g. the Retry button)
      return;
    }
    applyCatalog(
      (chars.data ?? []).map(
        (r): CatalogRow => ({
          id: r.id,
          name: r.name,
          title: r.title,
          rarity: r.rarity,
          role: r.role,
          hp: r.hp,
          atk: r.atk,
          def: r.def,
          spd: r.spd,
          sprite_url: spriteUrl(supabase, r.id, r.sprite_path),
          kit: r.kit,
          enabled: r.enabled,
          sort_order: r.sort_order,
        }),
      ),
      (path) => iconUrl(supabase, path),
    );
    if (banners.error || pool.error) {
      console.warn("[catalog] using built-in banner data:", (banners.error ?? pool.error)?.message);
    } else {
      applyBannerCatalog(
        (banners.data ?? []) as BannerRow[],
        (pool.data ?? []) as PoolRow[],
        (id) => Object.hasOwn(CHARACTERS, id),
      );
    }
  })().catch((e) => {
    console.warn("[catalog] using built-in character data:", e);
    catalogPromise = null;
  });
  return catalogPromise;
}

/** Forget the cached catalog, so the next load() fetches the admin's latest edits. */
export function invalidateCatalog() {
  catalogPromise = null;
}

export function createSupabaseApi(): GameApi {
  const supabase = getSupabase();

  return {
    mode: "online",

    async load(): Promise<PlayerData> {
      const { userId, isGuest, username } = await ensureSession();
      // "Last played", used to clean up abandoned guests. Once per page load, never blocks the game.
      if (touchedUser !== userId) {
        touchedUser = userId;
        void supabase.rpc("touch_last_seen").then(({ error }) => error && console.warn("[game] touch_last_seen", error.message));
      }
      const [, profile, roster, pity, clears] = await Promise.all([
        loadCatalog(), // must finish before the UI draws sprites / stats
        supabase.from("profiles").select("display_name, gems").eq("id", userId).single(),
        supabase.from("user_characters").select("character_id, level, dupes, xp").eq("user_id", userId),
        supabase.from("gacha_pity").select("banner_id, pulls_since_ssr").eq("user_id", userId),
        supabase.from("stage_clears").select("stage_id, stars").eq("user_id", userId),
      ]);
      // The saved session points to a guest that no longer exists (cleaned up after 7 days):
      // forget it on this device and show the welcome screen.
      if (profile.error?.code === "PGRST116" && isGuest) {
        await supabase.auth.signOut({ scope: "local" });
        sessionPromise = null;
        throw new NeedsWelcomeError();
      }
      for (const r of [profile, roster, pity, clears]) if (r.error) throw r.error;

      return {
        displayName: profile.data!.display_name,
        gems: profile.data!.gems,
        roster: knownOnly(
          roster.data!.map((r) => ({
            characterId: r.character_id,
            level: r.level,
            dupes: r.dupes,
            xp: r.xp ?? 0,
          })),
        ),
        pity: Object.fromEntries(pity.data!.map((p) => [p.banner_id, p.pulls_since_ssr])),
        clearedStages: clears.data!.map((c) => c.stage_id),
        stageStars: Object.fromEntries(clears.data!.map((c) => [c.stage_id, c.stars ?? 1])),
        isGuest,
        username,
      };
    },

    async pull(bannerId, count) {
      await ensureSession();
      const { data, error } = await supabase.rpc("pull_gacha", {
        p_banner_id: bannerId,
        p_count: count,
      });
      if (error) throw new Error(error.message);
      return (data as { character_id: string; rarity: Rarity; is_new: boolean }[]).map(
        (r): PullResult => ({ characterId: r.character_id, rarity: r.rarity, isNew: r.is_new }),
      );
    },

    async claimBattle(stageId, fieldIds, reserveIds, stars, battleId) {
      await ensureSession();
      const { data, error } = await supabase.rpc("claim_battle_result_v2", {
        p_stage_id: stageId,
        p_field: fieldIds,
        p_reserve: reserveIds,
        p_stars: stars,
        p_battle_id: battleId,
      });
      if (error) throw new Error(error.message);
      return data as BattleReward;
    },

    async reset() {
      // Guest "start over": leave this guest on this device; the welcome screen comes back.
      await supabase.auth.signOut({ scope: "local" });
      sessionPromise = null;
    },
  };
}
