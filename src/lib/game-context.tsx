"use client";

import { usePathname } from "next/navigation";
import { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState } from "react";
import type { PullResult } from "@/game/types";
import { createLocalApi } from "./api/local-api";
import { NeedsWelcomeError, createSupabaseApi, invalidateCatalog } from "./api/supabase-api";
import type { BattleReward, GameApi, PlayerData } from "./api/types";
import { authInProgress } from "./auth";
import { getSupabase, isSupabaseConfigured } from "./supabase/client";

interface GameContextValue {
  mode: GameApi["mode"];
  player: PlayerData | null;
  error: string | null;
  /** Nobody is signed in yet (online only): show the welcome screen. */
  needsWelcome: boolean;
  refresh(): Promise<void>;
  pull(bannerId: string, count: 1 | 10): Promise<PullResult[]>;
  claimBattle(stageId: string, fieldIds: string[], reserveIds: string[], stars: number, battleId: string): Promise<BattleReward>;
  reset(): Promise<void>;
}

const GameContext = createContext<GameContextValue | null>(null);

export function GameProvider({ children }: { children: React.ReactNode }) {
  const api = useMemo(() => (isSupabaseConfigured ? createSupabaseApi() : createLocalApi()), []);
  const [player, setPlayer] = useState<PlayerData | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [needsWelcome, setNeedsWelcome] = useState(false);

  const refresh = useCallback(async () => {
    try {
      setPlayer(await api.load());
      setError(null);
      setNeedsWelcome(false);
    } catch (e) {
      if (e instanceof NeedsWelcomeError) {
        setPlayer(null);
        setError(null);
        setNeedsWelcome(true);
        return;
      }
      setError(e instanceof Error ? e.message : String(e));
    }
  }, [api]);

  // Another tab (or the admin page) signed in / out: the session is shared, so when this tab
  // comes back into view with a different user, reload so nothing of the previous user stays.
  useEffect(() => {
    if (api.mode !== "online") return;
    let shownUser: string | null | undefined;
    const supabase = getSupabase();
    supabase.auth.getSession().then(({ data }) => (shownUser = data.session?.user.id ?? null));
    // Sign-ins / sign-outs made in THIS tab (e.g. a register that failed half-way) are expected:
    // follow them, so only a change made in another tab triggers the reload below.
    const { data: sub } = supabase.auth.onAuthStateChange((_event, session) => {
      shownUser = session?.user.id ?? null;
    });
    const check = async () => {
      if (document.visibilityState !== "visible" || shownUser === undefined || authInProgress()) return;
      const { data } = await getSupabase().auth.getSession();
      if ((data.session?.user.id ?? null) !== shownUser) window.location.reload();
    };
    document.addEventListener("visibilitychange", check);
    window.addEventListener("focus", check);
    return () => {
      sub.subscription.unsubscribe();
      document.removeEventListener("visibilitychange", check);
      window.removeEventListener("focus", check);
    };
  }, [api.mode]);

  // The admin page has its own login, so it must not create a guest account.
  // Load as soon as the player is on any other page (also after leaving /admin).
  const pathname = usePathname();
  const onAdmin = pathname === "/admin" || pathname.startsWith("/admin/");
  const loaded = player !== null;
  const wasOnAdmin = useRef(false);
  useEffect(() => {
    if (onAdmin) {
      wasOnAdmin.current = true;
      return;
    }
    // Coming back from /admin: reload so the game shows the stats / sprites just edited.
    const backFromAdmin = wasOnAdmin.current;
    wasOnAdmin.current = false;
    if ((loaded || needsWelcome) && !backFromAdmin) return;
    if (backFromAdmin) invalidateCatalog();
    void refresh();
  }, [refresh, onAdmin, loaded, needsWelcome]);

  const value = useMemo<GameContextValue>(
    () => ({
      mode: api.mode,
      player,
      error,
      needsWelcome,
      refresh,
      async pull(bannerId, count) {
        const results = await api.pull(bannerId, count);
        await refresh();
        return results;
      },
      async claimBattle(stageId, fieldIds, reserveIds, stars, battleId) {
        const reward = await api.claimBattle(stageId, fieldIds, reserveIds, stars, battleId);
        // The reward is already saved: a failed reload must not replace the victory screen
        // with the connection-error page. The next successful load catches up.
        try {
          setPlayer(await api.load());
        } catch (e) {
          console.warn("[game] reload after battle failed", e);
        }
        return reward;
      },
      async reset() {
        await api.reset();
        await refresh();
      },
    }),
    [api, player, error, needsWelcome, refresh],
  );

  return <GameContext.Provider value={value}>{children}</GameContext.Provider>;
}

export function useGame() {
  const ctx = useContext(GameContext);
  if (!ctx) throw new Error("useGame must be used inside <GameProvider>");
  return ctx;
}
