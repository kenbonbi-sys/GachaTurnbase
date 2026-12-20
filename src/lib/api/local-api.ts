// Offline mock backend (localStorage). Used when Supabase env vars are not set,
// so the game is playable locally before the database exists.
import { BANNERS, STARTER_CHARACTER, STARTING_GEMS } from "@/game/data/banners";
import { knownOnly } from "@/game/data/characters";
import { getStage } from "@/game/data/stages";
import { rollOnce } from "@/game/gacha";
import { applyXp, reserveXp, starGems } from "@/game/progression";
import type { PullResult } from "@/game/types";
import type { BattleReward, GameApi, PlayerData } from "./types";

const KEY = "turnbase.save.v1";

function fresh(): PlayerData {
  return {
    displayName: "Shinobi",
    gems: STARTING_GEMS,
    roster: [{ characterId: STARTER_CHARACTER, level: 1, dupes: 0, xp: 0 }],
    pity: {},
    clearedStages: [],
    stageStars: {},
    isGuest: false,
    username: null,
  };
}

function read(): PlayerData {
  const raw = localStorage.getItem(KEY);
  if (!raw) return fresh();
  try {
    const data: PlayerData = { ...fresh(), ...JSON.parse(raw) };
    // Saves from before levels/stars: fill in xp and give old clears 1 star.
    data.roster = data.roster.map((r) => ({ ...r, xp: r.xp ?? 0 }));
    data.stageStars = { ...(data.stageStars ?? {}) };
    for (const id of data.clearedStages ?? []) data.stageStars[id] ??= 1;
    data.clearedStages = Object.keys(data.stageStars);
    return data;
  } catch {
    return fresh();
  }
}

// Same idempotency as the server: claiming the same battle twice returns the first result.
let lastClaim: { battleId: string; reward: BattleReward } | null = null;

const write = (data: PlayerData) => localStorage.setItem(KEY, JSON.stringify(data));

export function createLocalApi(): GameApi {
  return {
    mode: "offline",

    async load() {
      const data = read();
      write(data);
      // The saved file is kept as is; only characters this game version knows are shown.
      return { ...data, roster: knownOnly(data.roster) };
    },

    async pull(bannerId, count) {
      const banner = BANNERS.find((b) => b.id === bannerId);
      if (!banner) throw new Error("banner not found");
      const data = read();
      const cost = banner.costPerPull * count;
      if (data.gems < cost) throw new Error("not enough gems");
      data.gems -= cost;

      let pity = data.pity[bannerId] ?? 0;
      const results: PullResult[] = [];
      for (let i = 0; i < count; i++) {
        const roll = rollOnce(banner, pity);
        pity = roll.pityAfter;
        const owned = data.roster.find((r) => r.characterId === roll.characterId);
        if (owned) owned.dupes += 1;
        else data.roster.push({ characterId: roll.characterId, level: 1, dupes: 0, xp: 0 });
        results.push({ characterId: roll.characterId, rarity: roll.rarity, isNew: !owned });
      }
      data.pity[bannerId] = pity;
      write(data);
      return results;
    },

    async claimBattle(stageId, fieldIds, reserveIds, stars, battleId) {
      if (lastClaim?.battleId === battleId) return lastClaim.reward;
      const stage = getStage(stageId);
      const data = read();
      const old = data.stageStars[stageId] ?? 0;
      const best = Math.max(old, stars);
      const gems = starGems(stage, old, stars);
      data.stageStars[stageId] = best;
      data.clearedStages = Object.keys(data.stageStars);
      data.gems += gems;
      const characters: BattleReward["characters"] = [];
      const give = (id: string, gain: number, reserve: boolean) => {
        const owned = data.roster.find((r) => r.characterId === id);
        if (!owned) return;
        const next = applyXp(owned.level, owned.xp, gain);
        owned.level = next.level;
        owned.xp = next.xp;
        characters.push({ id, level: next.level, xp: next.xp, levelUps: next.levelUps, gained: gain, reserve });
      };
      for (const id of fieldIds) give(id, stage.xpReward, false);
      for (const id of reserveIds) give(id, reserveXp(stage.xpReward), true);
      write(data);
      const reward: BattleReward = { gems, stars, bestStars: best, xp: stage.xpReward, characters };
      lastClaim = { battleId, reward };
      return reward;
    },

    async reset() {
      localStorage.removeItem(KEY);
    },
  };
}
