import { describe, expect, it } from "vitest";
import { BANNERS } from "./data/banners";
import { CHARACTER_LIST } from "./data/characters";
import { STAGES, getStage } from "./data/stages";
import { createBattle, performAction, simulate } from "./battle/engine";
import { rollOnce } from "./gacha";

const fullTeam = CHARACTER_LIST.slice(0, 3).map((c) => ({ characterId: c.id, level: 10, dupes: 0, xp: 0 }));

describe("battle engine", () => {
  it("is deterministic for a given seed", () => {
    const a = simulate(createBattle(fullTeam, getStage("1-3"), 42).state);
    const b = simulate(createBattle(fullTeam, getStage("1-3"), 42).state);
    expect(a).toEqual(b);
  });

  it("every stage finishes with a result", () => {
    for (const stage of STAGES) {
      for (let seed = 1; seed <= 20; seed++) {
        const end = simulate(createBattle(fullTeam, stage, seed).state);
        expect(["victory", "defeat"]).toContain(end.result);
      }
    }
  });

  it("a strong team beats stage 1-1", () => {
    const end = simulate(createBattle(fullTeam, getStage("1-1"), 7).state);
    expect(end.result).toBe("victory");
  });

  it("does not mutate the previous state", () => {
    const { state } = createBattle(fullTeam, getStage("1-1"), 1);
    const snapshot = structuredClone(state);
    performAction(state, { slot: "basic" });
    expect(state).toEqual(snapshot);
  });

  it("rejects a skill on cooldown", () => {
    let { state } = createBattle([{ characterId: "sasuke", level: 50, dupes: 0, xp: 0 }], getStage("1-4"), 3);
    // Sasuke is fastest at Lv50? Not guaranteed — play until it's Sasuke's turn.
    while (state.result === "ongoing" && state.activeUid !== "player-0") {
      state = performAction(state, { slot: "basic" }).state;
    }
    state = performAction(state, { slot: "skill" }).state;
    while (state.result === "ongoing" && state.activeUid !== "player-0") {
      state = performAction(state, { slot: "basic" }).state;
    }
    if (state.result === "ongoing") {
      expect(() => performAction(state, { slot: "skill" })).toThrow();
    }
  });
});

describe("gacha", () => {
  const banner = BANNERS[0];

  it("guarantees an SSR at hard pity", () => {
    const r = rollOnce(banner, banner.hardPity - 1, () => 0.99);
    expect(r.rarity).toBe("SSR");
    expect(r.pityAfter).toBe(0);
  });

  it("increments pity on SR", () => {
    const r = rollOnce(banner, 5, () => 0.99);
    expect(r.rarity).toBe("SR");
    expect(r.pityAfter).toBe(6);
  });
});
