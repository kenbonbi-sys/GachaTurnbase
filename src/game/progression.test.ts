import { describe, expect, it } from "vitest";
import { chooseAiAction, createBattle, performAction } from "./battle/engine";
import { STAGES, getStage } from "./data/stages";
import { MAX_LEVEL, applyXp, computeStars, reserveXp, starGems, xpToNext } from "./progression";

// These fixed examples are also run by hand against private.xp_to_next / the SQL level-up loop
// after the migration, to make sure TypeScript and the database agree.
describe("xp and levels", () => {
  it("xpToNext follows 30 + 15*(level-1)", () => {
    expect(xpToNext(1)).toBe(30);
    expect(xpToNext(2)).toBe(45);
    expect(xpToNext(10)).toBe(165);
  });

  it("the first win of stage 1-1 levels you up", () => {
    expect(applyXp(1, 0, getStage("1-1").xpReward)).toEqual({ level: 2, xp: 10, levelUps: 1 });
  });

  it("can level up several times at once", () => {
    expect(applyXp(1, 0, 200)).toEqual({ level: 4, xp: 65, levelUps: 3 }); // 30 + 45 + 60 = 135, 65 left
  });

  it("stops at the max level with xp 0", () => {
    expect(applyXp(29, 400, 9999)).toEqual({ level: MAX_LEVEL, xp: 0, levelUps: 1 });
    expect(applyXp(MAX_LEVEL, 0, 500)).toEqual({ level: MAX_LEVEL, xp: 0, levelUps: 0 });
    // A level above the cap (only possible by editing the database) is brought back to it, like the SQL.
    expect(applyXp(50, 10, 40)).toEqual({ level: MAX_LEVEL, xp: 0, levelUps: 0 });
  });
});

describe("stars", () => {
  const stage = getStage("1-1");

  it("pays each star tier once", () => {
    expect(starGems(stage, 0, 1)).toBe(160);
    expect(starGems(stage, 0, 3)).toBe(160 + 40 + 80);
    expect(starGems(stage, 1, 2)).toBe(40);
    expect(starGems(stage, 2, 3)).toBe(80);
    expect(starGems(stage, 3, 3)).toBe(0);
    expect(starGems(stage, 2, 1)).toBe(0);
  });

  it("counts the enemy's turns for the 3rd star", () => {
    let { state, events } = createBattle([{ characterId: "sasuke", level: 10, dupes: 0, xp: 0 }], stage, 7);
    const enemyTurns = () =>
      events.filter((e) => e.type === "turn_start" && e.uid.startsWith("enemy")).length;
    let counted = enemyTurns();
    while (state.result === "ongoing") {
      const step = performAction(state, chooseAiAction(state));
      state = step.state;
      events = step.events;
      counted += enemyTurns();
    }
    expect(state.enemyTurns).toBe(counted);
    const check = computeStars(state, stage);
    expect(check.stars).toBe(1 + (check.noKo ? 1 : 0) + (check.fast ? 1 : 0));
  });

  it("loses the no-KO star when a fighter fell, even if its reserve finished the fight", () => {
    const { state } = createBattle(
      [{ front: { characterId: "sasuke", level: 10, dupes: 0, xp: 0 }, back: { characterId: "itachi", level: 10, dupes: 0, xp: 0 } }],
      stage,
      1,
    );
    const won = structuredClone(state);
    won.result = "victory";
    won.units.find((u) => u.side === "player" && !u.benched)!.hp = 0;
    expect(computeStars(won, stage).noKo).toBe(false);
    won.units.forEach((u) => u.side === "player" && (u.hp = u.maxHp));
    expect(computeStars(won, stage).noKo).toBe(true);
  });

  it("gives reserves half the XP", () => {
    expect(reserveXp(40)).toBe(20);
    expect(reserveXp(150)).toBe(75);
    expect(reserveXp(61)).toBe(30);
  });
});

// Balance: a full team at the "expected" level should usually win each stage.
describe("balance", () => {
  const trio = (level: number) =>
    ["sasuke", "itachi", "madara"].map((characterId) => ({ characterId, level, dupes: 0, xp: 0 }));
  const winRate = (stageId: string, level: number) => {
    let wins = 0;
    for (let seed = 1; seed <= 30; seed++) {
      let { state } = createBattle(trio(level), getStage(stageId), seed);
      while (state.result === "ongoing") state = performAction(state, chooseAiAction(state)).state;
      if (state.result === "victory") wins++;
    }
    return wins / 30;
  };

  it.each([
    ["1-1", 1],
    ["1-2", 3],
    ["1-3", 7],
    ["1-4", 12],
  ])("stage %s is winnable by a Lv.%i team", (stageId, level) => {
    expect(winRate(stageId, level)).toBeGreaterThanOrEqual(0.8);
  });

  // The 3rd star should come a few levels after you first beat a stage.
  it.each([
    ["1-1", 2],
    ["1-2", 5],
    ["1-3", 10],
    ["1-4", 15],
  ])("stage %s gives 3 stars to a Lv.%i team most of the time", (stageId, level) => {
    let three = 0;
    for (let seed = 1; seed <= 30; seed++) {
      let { state } = createBattle(trio(level), getStage(stageId), seed);
      while (state.result === "ongoing") state = performAction(state, chooseAiAction(state)).state;
      if (computeStars(state, getStage(stageId)).stars === 3) three++;
    }
    expect(three / 30).toBeGreaterThanOrEqual(0.8);
  });

  it("every stage has xp and a turn limit", () => {
    for (const s of STAGES) {
      expect(s.xpReward).toBeGreaterThan(0);
      expect(s.turnLimit).toBeGreaterThan(0);
    }
  });
});
