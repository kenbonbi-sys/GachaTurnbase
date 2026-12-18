import type { PullResult, Rarity } from "@/game/types";
import { getSupabase } from "@/lib/supabase/client";
import type { GameApi, PlayerData } from "./types";

// Shared in-flight promise: concurrent callers (e.g. React StrictMode running effects twice)
// must not each create their own anonymous account.
let sessionPromise: Promise<string> | null = null;

function ensureSession(): Promise<string> {
  sessionPromise ??= (async () => {
    const supabase = getSupabase();
    const { data } = await supabase.auth.getSession();
    if (data.session) return data.session.user.id;
    // Guest play: requires "Allow anonymous sign-ins" in Supabase Auth settings.
    const { data: signIn, error } = await supabase.auth.signInAnonymously();
    if (error || !signIn.user) throw error ?? new Error("Anonymous sign-in failed");
    return signIn.user.id;
  })().catch((e) => {
    sessionPromise = null; // allow retry
    throw e;
  });
  return sessionPromise;
}

export function createSupabaseApi(): GameApi {
  const supabase = getSupabase();

  return {
    mode: "online",

    async load(): Promise<PlayerData> {
      const userId = await ensureSession();
      const [profile, roster, pity, clears] = await Promise.all([
        supabase.from("profiles").select("display_name, gems").eq("id", userId).single(),
        supabase.from("user_characters").select("character_id, level, dupes").eq("user_id", userId),
        supabase.from("gacha_pity").select("banner_id, pulls_since_ssr").eq("user_id", userId),
        supabase.from("stage_clears").select("stage_id").eq("user_id", userId),
      ]);
      for (const r of [profile, roster, pity, clears]) if (r.error) throw r.error;

      return {
        displayName: profile.data!.display_name,
        gems: profile.data!.gems,
        roster: roster.data!.map((r) => ({
          characterId: r.character_id,
          level: r.level,
          dupes: r.dupes,
        })),
        pity: Object.fromEntries(pity.data!.map((p) => [p.banner_id, p.pulls_since_ssr])),
        clearedStages: clears.data!.map((c) => c.stage_id),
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

    async claimStageClear(stageId) {
      await ensureSession();
      const { data, error } = await supabase.rpc("claim_stage_clear", { p_stage_id: stageId });
      if (error) throw new Error(error.message);
      return data as number;
    },

    async reset() {
      // Signing out drops the anonymous account; the next load() creates a fresh one.
      await supabase.auth.signOut();
      sessionPromise = null;
    },
  };
}
