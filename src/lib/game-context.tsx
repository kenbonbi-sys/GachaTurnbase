"use client";

import { usePathname } from "next/navigation";
import { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState } from "react";
import type { PullResult } from "@/game/types";
import { createLocalApi } from "./api/local-api";
import { createSupabaseApi, invalidateCatalog } from "./api/supabase-api";
import type { GameApi, PlayerData } from "./api/types";
import { isSupabaseConfigured } from "./supabase/client";

interface GameContextValue {
  mode: GameApi["mode"];
  player: PlayerData | null;
  error: string | null;
  refresh(): Promise<void>;
  pull(bannerId: string, count: 1 | 10): Promise<PullResult[]>;
  claimStageClear(stageId: string): Promise<number>;
  reset(): Promise<void>;
}

const GameContext = createContext<GameContextValue | null>(null);

export function GameProvider({ children }: { children: React.ReactNode }) {
  const api = useMemo(() => (isSupabaseConfigured ? createSupabaseApi() : createLocalApi()), []);
  const [player, setPlayer] = useState<PlayerData | null>(null);
  const [error, setError] = useState<string | null>(null);

  const refresh = useCallback(async () => {
    try {
      setPlayer(await api.load());
      setError(null);
    } catch (e) {
      setError(e instanceof Error ? e.message : String(e));
    }
  }, [api]);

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
    if (loaded && !backFromAdmin) return;
    if (backFromAdmin) invalidateCatalog();
    void refresh();
  }, [refresh, onAdmin, loaded]);

  const value = useMemo<GameContextValue>(
    () => ({
      mode: api.mode,
      player,
      error,
      refresh,
      async pull(bannerId, count) {
        const results = await api.pull(bannerId, count);
        await refresh();
        return results;
      },
      async claimStageClear(stageId) {
        const gems = await api.claimStageClear(stageId);
        await refresh();
        return gems;
      },
      async reset() {
        await api.reset();
        await refresh();
      },
    }),
    [api, player, error, refresh],
  );

  return <GameContext.Provider value={value}>{children}</GameContext.Provider>;
}

export function useGame() {
  const ctx = useContext(GameContext);
  if (!ctx) throw new Error("useGame must be used inside <GameProvider>");
  return ctx;
}
