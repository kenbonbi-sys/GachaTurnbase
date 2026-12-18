import type { OwnedCharacter, PullResult } from "@/game/types";

export interface PlayerData {
  displayName: string;
  gems: number;
  roster: OwnedCharacter[];
  /** Pulls since last SSR, per banner. */
  pity: Record<string, number>;
  clearedStages: string[];
}

/** Everything the UI needs from the backend. Implemented by Supabase (online) and localStorage (offline mock). */
export interface GameApi {
  mode: "online" | "offline";
  load(): Promise<PlayerData>;
  pull(bannerId: string, count: 1 | 10): Promise<PullResult[]>;
  /** Returns gems granted (0 if the stage was already cleared). */
  claimStageClear(stageId: string): Promise<number>;
  reset(): Promise<void>;
}
