import type { OwnedCharacter, PullResult } from "@/game/types";

export interface PlayerData {
  displayName: string;
  gems: number;
  roster: OwnedCharacter[];
  /** Pulls since last SSR, per banner. */
  pity: Record<string, number>;
  /** Stages cleared at least once. */
  clearedStages: string[];
  /** Best stars (1-3) per cleared stage. */
  stageStars: Record<string, number>;
  /** Guest = playing without an account (offline saves count as not-a-guest: no accounts there). */
  isGuest: boolean;
  /** Username (or email for dev accounts) of a registered player. */
  username: string | null;
}

/** What a won battle gave you. Comes from the server (online) or the local save. */
export interface BattleReward {
  gems: number;
  stars: number;
  /** Best stars on this stage after this battle. */
  bestStars: number;
  /** XP for a fighter on the field (reserves get half). */
  xp: number;
  characters: { id: string; level: number; xp: number; levelUps: number; gained: number; reserve: boolean }[];
}

/** Everything the UI needs from the backend. Implemented by Supabase (online) and localStorage (offline mock). */
export interface GameApi {
  mode: "online" | "offline";
  load(): Promise<PlayerData>;
  pull(bannerId: string, count: 1 | 10): Promise<PullResult[]>;
  /**
   * Records a won battle: stars, gems for new star tiers, XP for the team
   * (full XP for the fighters on the field, half for the reserves).
   * `battleId` is unique per battle; claiming the same battle twice returns the first result.
   */
  claimBattle(stageId: string, fieldIds: string[], reserveIds: string[], stars: number, battleId: string): Promise<BattleReward>;
  reset(): Promise<void>;
}
