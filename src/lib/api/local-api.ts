// Offline mock backend (localStorage). Used when Supabase env vars are not set,
// so the game is playable locally before the database exists.
import { BANNERS, STARTER_CHARACTER, STARTING_GEMS } from "@/game/data/banners";
import { knownOnly } from "@/game/data/characters";
import { getStage } from "@/game/data/stages";
import { rollOnce } from "@/game/gacha";
import type { PullResult } from "@/game/types";
import type { GameApi, PlayerData } from "./types";

const KEY = "turnbase.save.v1";

function fresh(): PlayerData {
  return {
    displayName: "Shinobi",
    gems: STARTING_GEMS,
    roster: [{ characterId: STARTER_CHARACTER, level: 1, dupes: 0 }],
    pity: {},
    clearedStages: [],
  };
}

function read(): PlayerData {
  const raw = localStorage.getItem(KEY);
  if (!raw) return fresh();
  try {
    return { ...fresh(), ...JSON.parse(raw) };
  } catch {
    return fresh();
  }
}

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
        else data.roster.push({ characterId: roll.characterId, level: 1, dupes: 0 });
        results.push({ characterId: roll.characterId, rarity: roll.rarity, isNew: !owned });
      }
      data.pity[bannerId] = pity;
      write(data);
      return results;
    },

    async claimStageClear(stageId) {
      const data = read();
      if (data.clearedStages.includes(stageId)) return 0;
      const reward = getStage(stageId).firstClearGems;
      data.clearedStages.push(stageId);
      data.gems += reward;
      write(data);
      return reward;
    },

    async reset() {
      localStorage.removeItem(KEY);
    },
  };
}
