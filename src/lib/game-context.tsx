"use client";

import { createContext, useCallback, useContext, useEffect, useMemo, useState } from "react";
import type { PullResult } from "@/game/types";
import { createLocalApi } from "./api/local-api";
import { createSupabaseApi } from "./api/supabase-api";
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

  useEffect(() => {
    // eslint-disable-next-line react-hooks/set-state-in-effect -- initial load from the backend
    void refresh();
  }, [refresh]);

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
