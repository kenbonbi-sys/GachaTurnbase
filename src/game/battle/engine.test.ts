import { describe, expect, it } from "vitest";
import { getStage } from "../data/stages";
import type { OwnedCharacter } from "../types";
import {
  type BattleEvent,
  type BattleState,
  type TeamPair,
  BUDDY_ATK_BONUS,
  canSwap,
  chooseAiAction,
  createBattle,
  effectiveAtk,
  getUnit,
  living,
  performAction,
  simulate,
  toFormation,
  turnOrder,
} from "./engine";

const lv = (characterId: string, level = 10): OwnedCharacter => ({ characterId, level, dupes: 0, xp: 0 });

/** Fresh battle with `uid` to act now and nothing on cooldown. */
function battle(team: OwnedCharacter[] | TeamPair[], stageId: string, actingUid = "player-0", seed = 1): BattleState {
  const { state } = createBattle(team, getStage(stageId), seed);
  state.activeUid = actingUid;
  for (const u of state.units) u.cooldowns = { basic: 0, skill: 0, ultimate: 0 };
  return state;
}

/** Gives every unit a huge HP pool so nobody dies during a test. */
function immortal(state: BattleState) {
  for (const u of state.units) u.maxHp = u.hp = 1_000_000;
  return state;
}

const damageTo = (events: BattleEvent[], uid: string) =>
  events.filter((e): e is Extract<BattleEvent, { type: "damage" }> => e.type === "damage" && e.uid === uid);

describe("statuses", () => {
  it("burn ticks at the start of the target's next 2 turns, ignoring DEF", () => {
    const start = immortal(battle([lv("itachi")], "1-1"));
    const expected = Math.round(getUnit(start, "player-0").atk * 0.3);

    // Amaterasu first, then basic attacks. The enemy may act (and burn) inside the
    // same call that applied the burn, so collect events from every call.
    const ticks: number[] = [];
    let state = start;
    for (let i = 0; i < 12 && state.result === "ongoing"; i++) {
      const { state: next, events } = performAction(state, { slot: i === 0 ? "skill" : "basic" });
      for (const e of damageTo(events, "enemy-0")) if (e.source === "burn") ticks.push(e.amount);
      state = next;
    }
    expect(ticks).toEqual([expected, expected]);
    expect(getUnit(state, "enemy-0").statuses.some((s) => s.kind === "burn")).toBe(false);
  });

  it("a burn tick can KO the last enemy and win the battle", () => {
    const state = battle([lv("kaguya")], "1-1");
    const enemy = getUnit(state, "enemy-0");
    enemy.hp = 1;
    enemy.statuses = [{ kind: "burn", amount: 50, turns: 1 }];
    enemy.actionValue = 0; // enemy acts right after Kaguya
    const { state: end, events } = performAction(state, { slot: "skill" }); // heal, no damage
    // Like direct hits, `amount` is the tick's full damage even when it overkills.
    expect(events).toContainEqual({ type: "damage", uid: "enemy-0", amount: 50, crit: false, source: "burn" });
    expect(events).toContainEqual({ type: "ko", uid: "enemy-0" });
    expect(end.result).toBe("victory");
  });

  it("DEF down makes the same hit stronger", () => {
    const plain = battle([lv("sasuke")], "1-1");
    const broken = structuredClone(plain);
    getUnit(broken, "enemy-0").statuses.push({ kind: "def_down", amount: 0.25, turns: 2 });
    const a = damageTo(performAction(plain, { slot: "basic" }).events, "enemy-0")[0].amount;
    const b = damageTo(performAction(broken, { slot: "basic" }).events, "enemy-0")[0].amount;
    expect(b).toBeGreaterThan(a);
  });

  it("a shield absorbs damage first and breaks when used up", () => {
    const plain = battle([lv("sasuke")], "1-1");
    const shielded = structuredClone(plain);
    getUnit(shielded, "enemy-0").statuses.push({ kind: "shield", amount: 20, turns: 2 });
    const full = damageTo(performAction(plain, { slot: "basic" }).events, "enemy-0")[0];
    const { state, events } = performAction(shielded, { slot: "basic" });
    const hit = damageTo(events, "enemy-0")[0];
    expect(hit.absorbed).toBe(20);
    expect(hit.amount + 20).toBe(full.amount);
    expect(getUnit(state, "enemy-0").statuses.some((s) => s.kind === "shield")).toBe(false);
  });

  it("taunt forces single-target skills onto the taunter", () => {
    const state = battle([lv("sasuke")], "1-2");
    getUnit(state, "enemy-1").statuses.push({ kind: "taunt", amount: 0, turns: 2 });
    const { events } = performAction(state, { slot: "basic", targetUid: "enemy-0" });
    expect(events.find((e) => e.type === "action")).toMatchObject({ targets: ["enemy-1"] });
  });

  it("a status on the caster lasts its full duration (+1 for its own end-of-turn tick)", () => {
    const state = battle([lv("madara")], "1-1");
    const { state: next, events } = performAction(state, { slot: "skill" }); // Susanoo
    const madara = getUnit(next, "player-0");
    expect(madara.statuses.find((s) => s.kind === "taunt")?.turns).toBe(2);
    expect(madara.statuses.find((s) => s.kind === "shield")?.amount).toBe(Math.round(madara.maxHp * 0.2));
    expect(events.filter((e) => e.type === "status").map((e) => e.type === "status" && e.status)).toEqual([
      "shield",
      "taunt",
    ]);
  });

  it("re-applying a buff refreshes it instead of stacking", () => {
    let state = immortal(battle([lv("kaguya")], "1-1"));
    state = performAction(state, { slot: "skill" }).state;
    state.activeUid = "player-0";
    state.units[0].cooldowns.skill = 0;
    state = performAction(state, { slot: "skill" }).state;
    expect(getUnit(state, "player-0").statuses.filter((s) => s.kind === "atk_up")).toHaveLength(1);
  });

  it("a stunned unit cannot be stunned again (no stun-lock)", () => {
    // Find a seed where Tsukuyomi lands its stun on a fresh target...
    const ult = (seed: number) => {
      const s = battle([lv("itachi")], "1-1", "player-0", seed);
      s.units[0].energy = 100;
      return s;
    };
    const seed = [...Array(50).keys()].find((n) =>
      performAction(ult(n), { slot: "ultimate" }).events.some((e) => e.type === "status" && e.status === "stun"),
    );
    expect(seed).toBeDefined();
    // ...then the same roll on an already-stunned target does nothing.
    const state = ult(seed!);
    getUnit(state, "enemy-0").statuses.push({ kind: "stun", amount: 0, turns: 1 });
    const { events } = performAction(state, { slot: "ultimate" });
    expect(events.some((e) => e.type === "status" && e.status === "stun")).toBe(false);
  });
});

describe("skill bonuses and turn order", () => {
  it("Kirin deals +50% to a stunned target", () => {
    const base = battle([lv("sasuke")], "1-1");
    base.units[0].energy = 100;
    getUnit(base, "enemy-0").maxHp = getUnit(base, "enemy-0").hp = 1_000_000;
    const stunned = structuredClone(base);
    getUnit(stunned, "enemy-0").statuses.push({ kind: "stun", amount: 0, turns: 1 });
    const a = damageTo(performAction(base, { slot: "ultimate" }).events, "enemy-0")[0].amount;
    const b = damageTo(performAction(stunned, { slot: "ultimate" }).events, "enemy-0")[0].amount;
    expect(Math.abs(b - a * 1.5)).toBeLessThanOrEqual(1);
  });

  it("turnOrder predicts who acts next", () => {
    let state = immortal(createBattle([lv("sasuke"), lv("madara"), lv("kaguya")], getStage("1-4"), 5).state);
    const predicted = turnOrder(state, 10);
    const actual: string[] = [];
    for (let i = 0; i < 10; i++) {
      state = performAction(state, { slot: "basic" }).state;
      actual.push(state.activeUid!);
    }
    expect(actual).toEqual(predicted);
  });

  it("Tengai Shinsei pushes every enemy back on the turn gauge", () => {
    const state = immortal(battle([lv("madara")], "1-2"));
    state.units[0].energy = 100;
    const enemies = state.units.filter((u) => u.side === "enemy");
    // Expected gauge right after the delay, before time moves on to the next turn.
    const delayed = enemies.map((u) => u.actionValue + (0.3 * 10000) / u.spd);
    const madaraReset = 10000 / state.units[0].spd;
    const elapsed = Math.min(madaraReset, ...delayed);

    const { state: next, events } = performAction(state, { slot: "ultimate" });
    expect(events.filter((e) => e.type === "turn_delayed")).toHaveLength(2);
    enemies.forEach((u, i) => expect(getUnit(next, u.uid).actionValue).toBeCloseTo(delayed[i] - elapsed));
  });
});

describe("AI", () => {
  it("attacks a taunting foe", () => {
    const state = battle([lv("sasuke")], "1-2");
    getUnit(state, "enemy-0").hp = 1; // weakest, but not taunting
    getUnit(state, "enemy-1").statuses.push({ kind: "taunt", amount: 0, turns: 2 });
    expect(chooseAiAction(state).targetUid).toBe("enemy-1");
  });

  it("aims a bonus skill at a foe that triggers the bonus", () => {
    const state = battle([lv("sasuke")], "1-2");
    state.units[0].energy = 100;
    getUnit(state, "enemy-0").hp = 1; // weakest
    getUnit(state, "enemy-1").statuses.push({ kind: "stun", amount: 0, turns: 1 });
    expect(chooseAiAction(state)).toEqual({ slot: "ultimate", targetUid: "enemy-1" });
  });

  it("does not recast a self-guard skill while it is still up", () => {
    const state = battle([lv("madara")], "1-1");
    state.units[0].statuses.push({ kind: "taunt", amount: 0, turns: 1 });
    expect(chooseAiAction(state).slot).toBe("basic");
  });

  it("auto battles still end with every team in every stage", () => {
    const teams = [[lv("itachi")], [lv("madara"), lv("kaguya")], [lv("sasuke", 20), lv("itachi", 20), lv("madara", 20)]];
    for (const team of teams) {
      for (const stageId of ["1-1", "1-2", "1-3", "1-4"]) {
        for (let seed = 1; seed <= 5; seed++) {
          const end = simulate(createBattle(team, getStage(stageId), seed).state);
          expect(["victory", "defeat"]).toContain(end.result);
        }
      }
    }
  });
});

describe("formation (3 on the field + 3 reserves)", () => {
  const six = ["sasuke", "itachi", "madara", "kaguya", "sasuke", "itachi"].map((id) => lv(id));

  it("puts the first 3 on the field and pairs the rest as reserves by column", () => {
    const { state } = createBattle(six, getStage("1-1"), 1);
    const players = state.units.filter((u) => u.side === "player");
    expect(players.map((u) => [u.uid, u.column, u.benched])).toEqual([
      ["player-0", 0, false],
      ["player-1", 1, false],
      ["player-2", 2, false],
      ["player-3", 0, true],
      ["player-4", 1, true],
      ["player-5", 2, true],
    ]);
    expect(living(state, "player").map((u) => u.uid)).toEqual(["player-0", "player-1", "player-2"]);
    expect(turnOrder(state, 12)).not.toContain("player-3");
  });

  it("handles teams smaller than 6", () => {
    expect(toFormation([lv("sasuke"), lv("itachi")])).toEqual([
      { front: lv("sasuke"), back: null },
      { front: lv("itachi"), back: null },
    ]);
    const four = createBattle(six.slice(0, 4), getStage("1-1"), 1).state;
    expect(four.units.filter((u) => u.benched).map((u) => [u.uid, u.column])).toEqual([["player-3", 0]]);
    // Explicit formation with a gap: only column 2 has a reserve.
    const pairs = createBattle(
      [{ front: lv("sasuke") }, { front: lv("itachi"), back: lv("kaguya") }],
      getStage("1-1"),
      1,
    ).state;
    expect(pairs.units.filter((u) => u.benched).map((u) => [u.characterId, u.column])).toEqual([["kaguya", 1]]);
  });

  it("rejects more than 6 characters or more than 3 columns", () => {
    expect(() => createBattle([...six, lv("kaguya")], getStage("1-1"), 1)).toThrow();
    const cols = Array.from({ length: 4 }, () => ({ front: lv("sasuke") }));
    expect(() => createBattle(cols, getStage("1-1"), 1)).toThrow();
  });

  it("a team of 3 or fewer plays exactly like before (no reserves, no buddy bonus)", () => {
    const { state } = createBattle(six.slice(0, 3), getStage("1-3"), 9);
    expect(state.units.some((u) => u.benched)).toBe(false);
    for (const u of living(state, "player")) expect(effectiveAtk(state, u)).toBe(u.atk);
  });

  it("tag-in: the reserve takes the field and acts in the same turn", () => {
    const state = battle(six, "1-1");
    const turn = state.turn;
    const { state: next, events } = performAction(state, { slot: "swap" });
    expect(events).toEqual([{ type: "swap", outUid: "player-0", inUid: "player-3", reason: "tag" }]);
    expect(next.activeUid).toBe("player-3");
    expect(next.turn).toBe(turn); // not a turn of its own
    expect(getUnit(next, "player-0").benched).toBe(true);
    expect(getUnit(next, "player-3").benched).toBe(false);
    // The incoming unit acts right away.
    const after = performAction(next, { slot: "basic" });
    expect(after.events[0]).toMatchObject({ type: "action", uid: "player-3" });
  });

  it("a benched unit keeps HP, energy, cooldowns and statuses frozen", () => {
    let state = immortal(battle(six, "1-1"));
    const p0 = getUnit(state, "player-0");
    p0.hp = 12_345;
    p0.energy = 40;
    p0.cooldowns.skill = 2;
    p0.statuses = [{ kind: "atk_up", amount: 0.2, turns: 2 }];
    const frozen = structuredClone(p0);
    state = performAction(state, { slot: "swap" }).state;
    for (let i = 0; i < 15; i++) state = performAction(state, chooseAiAction(state)).state;
    const later = getUnit(state, "player-0");
    expect(later.benched).toBe(true);
    expect({ ...later, benched: false }).toEqual({ ...frozen, benched: false });
  });

  it("cannot swap without a living reserve, while stunned, onto a stunned reserve, or during the swap cooldown", () => {
    expect(canSwap(battle(six.slice(0, 3), "1-1"))).toBe(false);

    const stunnedActor = battle(six, "1-1");
    stunnedActor.units[0].statuses.push({ kind: "stun", amount: 0, turns: 1 });
    expect(canSwap(stunnedActor)).toBe(false);

    const stunnedReserve = battle(six, "1-1");
    getUnit(stunnedReserve, "player-3").statuses.push({ kind: "stun", amount: 0, turns: 1 });
    expect(canSwap(stunnedReserve)).toBe(false);

    const deadReserve = battle(six, "1-1");
    getUnit(deadReserve, "player-3").hp = 0;
    expect(canSwap(deadReserve)).toBe(false);
    expect(() => performAction(deadReserve, { slot: "swap" })).toThrow();

    // Right after tagging in, the incoming unit cannot tag straight back out.
    const swapped = performAction(battle(six, "1-1"), { slot: "swap" }).state;
    expect(canSwap(swapped)).toBe(false);
  });

  it("the swap cooldown wears off after one more of the unit's own turns", () => {
    let state = immortal(battle(six, "1-1"));
    state = performAction(state, { slot: "swap" }).state; // player-3 in, cooldown 2
    const turnsOf3: boolean[] = [];
    for (let i = 0; i < 40 && turnsOf3.length < 3; i++) {
      if (state.activeUid === "player-3") turnsOf3.push(canSwap(state));
      state = performAction(state, { slot: "basic" }).state;
    }
    // Turn of the tag-in, its next turn, then free again.
    expect(turnsOf3).toEqual([false, false, true]);
  });

  it("a KO'd field unit is replaced by its reserve and the battle goes on", () => {
    const state = battle([{ front: lv("sasuke"), back: lv("itachi") }], "1-1", "enemy-0");
    getUnit(state, "player-0").hp = 1;
    const { state: next, events } = performAction(state, { slot: "basic" });
    expect(events).toContainEqual({ type: "ko", uid: "player-0" });
    // Reserves are player-3..5 (column + 3), whatever the team size.
    expect(events).toContainEqual({ type: "swap", outUid: "player-0", inUid: "player-3", reason: "ko" });
    expect(next.result).toBe("ongoing");
    expect(living(next, "player").map((u) => u.uid)).toEqual(["player-3"]);
  });

  it("benched units cannot be targeted", () => {
    const state = battle(six, "1-1", "enemy-0");
    const { events } = performAction(state, { slot: "basic", targetUid: "player-3" });
    expect(events.find((e) => e.type === "action")).toMatchObject({ targets: ["player-0"] });
  });

  it("buddy bonus: +ATK only while a living reserve backs the unit", () => {
    const state = battle(six, "1-1");
    const p0 = getUnit(state, "player-0");
    expect(effectiveAtk(state, p0)).toBeCloseTo(p0.atk * (1 + BUDDY_ATK_BONUS));
    getUnit(state, "player-3").hp = 0;
    expect(effectiveAtk(state, p0)).toBe(p0.atk);
  });

  it("defeat only comes once every unit, reserves included, is down", () => {
    const weak = ["sasuke", "itachi", "madara", "kaguya", "sasuke", "itachi"].map((id) => lv(id, 1));
    for (let seed = 1; seed <= 20; seed++) {
      const end = simulate(createBattle(weak, getStage("1-4"), seed).state);
      if (end.result === "defeat" && end.turn < 200) {
        expect(end.units.filter((u) => u.side === "player").every((u) => u.hp === 0)).toBe(true);
      }
    }
  });

  it("AI tags out a badly hurt unit when its reserve is healthy", () => {
    const state = battle(six, "1-1");
    state.units[0].hp = Math.floor(state.units[0].maxHp * 0.2);
    expect(chooseAiAction(state)).toEqual({ slot: "swap" });
  });

  it("states saved before formations existed still play (no column / bench fields)", () => {
    const { state } = createBattle(six.slice(0, 3), getStage("1-1"), 3);
    for (const u of state.units) {
      delete u.column;
      delete u.benched;
      delete u.swapCooldown;
    }
    expect(canSwap(state)).toBe(false);
    expect(["victory", "defeat"]).toContain(simulate(state).result);
  });
});
