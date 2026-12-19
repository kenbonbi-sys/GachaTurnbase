import type { StageDef } from "../types";

// Enemy lineups live in code; id + firstClearGems are mirrored in the `stages`
// table (supabase/seed.sql) because rewards are granted server-side.
export const STAGES: StageDef[] = [
  {
    id: "1-1",
    name: "Forest Outskirts",
    order: 1,
    enemies: [{ characterId: "sasuke", level: 1 }],
    firstClearGems: 160,
    xpReward: 40,
    turnLimit: 4,
  },
  {
    id: "1-2",
    name: "Hidden Hideout",
    order: 2,
    enemies: [
      { characterId: "sasuke", level: 2 },
      { characterId: "itachi", level: 2 },
    ],
    firstClearGems: 160,
    xpReward: 60,
    turnLimit: 8,
  },
  {
    id: "1-3",
    name: "Valley of the End",
    order: 3,
    enemies: [
      { characterId: "itachi", level: 4 },
      { characterId: "madara", level: 4 },
    ],
    firstClearGems: 320,
    xpReward: 100,
    turnLimit: 12,
  },
  {
    id: "1-4",
    name: "Moon Palace",
    order: 4,
    enemies: [
      { characterId: "madara", level: 6 },
      { characterId: "kaguya", level: 7 },
      { characterId: "itachi", level: 6 },
    ],
    firstClearGems: 480,
    xpReward: 150,
    turnLimit: 19,
  },
];

export function getStage(id: string): StageDef {
  const s = STAGES.find((x) => x.id === id);
  if (!s) throw new Error(`Unknown stage: ${id}`);
  return s;
}
