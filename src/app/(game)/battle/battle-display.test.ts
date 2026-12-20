import { describe, expect, it } from "vitest";
import { createBattle, getUnit, performAction, reserveOf, skillOf } from "../../../game/battle/engine";
import { getStage } from "../../../game/data/stages";
import { activeTheme, arenaFor, builtInAsset } from "../../../lib/lobby-assets";
import { isAmount, playbackCues, singleTargets, tilePosition } from "./battle-display";

const battle = (...team: string[]) => createBattle(
  team.map(characterId => ({ characterId, level: 8, dupes: 0, xp: 0 })), getStage("1-4"), 42,
).state;

describe("battle presentation", () => {
  it("keeps legacy selections and falls back for absent, invalid or unknown backgrounds", () => {
    const path = "sword/" + crypto.randomUUID() + ".png";
    const theme = activeTheme([
      { slot: "sword", path, name: "sword", active: true },
      { slot: "palace", path, name: "wrong location", active: true },
    ], src => "/" + src);
    expect(theme).toEqual({ sword: "/" + path });
    expect(builtInAsset(arenaFor("unknown"))).toBe("/battle/forest.webp");
    expect(builtInAsset(arenaFor("1-4"))).toBe("/battle/palace.webp");
  });

  it.each([
    ["sasuke", "Katana Slash", "Chidori", "Kirin"],
    ["itachi", "Kunai Throw", "Amaterasu", "Tsukuyomi"],
    ["madara", "Gunbai Strike", "Susanoo", "Tengai Shinsei"],
    ["kaguya", "Hair Bind", "Divine Blessing", "Truth-Seeking Orb"],
  ].map((names, col) => ({ names, col })))("maps the three skills to sheet column $col", ({ names, col }) => {
    const [id, ...labels] = names;
    const unit = getUnit(battle(id), "player-0");
    (["basic", "skill", "ultimate"] as const).forEach((slot, row) => {
      expect(skillOf(unit, slot).name).toBe(labels[row]);
      expect(tilePosition(id, slot)).toBe(col * 100 / 3 + "% " + row * 50 + "%");
    });
    expect(tilePosition("unknown", "skill")).toBeNull();
  });

  it("only highlights legal single targets during taunt", () => {
    const state = battle("sasuke");
    const enemy = getUnit(state, "enemy-2");
    enemy.statuses.push({ kind: "taunt", amount: 0, turns: 1 });
    expect(singleTargets(state)).toEqual([enemy]);
    enemy.hp = 0;
    expect(singleTargets(state).map(u => u.uid)).toEqual(["enemy-0", "enemy-1"]);
  });

  it("anchors tag and KO cues to the correct reserve in each of three columns", () => {
    for (const col of [0, 1, 2]) {
      const before = battle("itachi", "madara", "sasuke", "kaguya", "itachi", "sasuke");
      const out = getUnit(before, "player-" + col);
      const incoming = reserveOf(before, out)!;
      before.activeUid = out.uid;
      const tag = performAction(before, { slot: "swap" });
      const cues = playbackCues({ before, events: tag.events });
      expect(cues.get(incoming.uid)).toMatchObject({ out, effect: "smoke" });

      before.activeUid = "enemy-0";
      out.hp = 1;
      const ko = performAction(before, { slot: "basic", targetUid: out.uid });
      const replacement = playbackCues({ before, events: ko.events }).get(incoming.uid);
      expect(replacement).toMatchObject({ out, effect: "shatter" });
      expect(replacement?.numbers.at(-1)?.text).toBe("KO");
    }
  });

  it("separates shield absorption, HP loss and effective heals", () => {
    const before = battle("kaguya");
    const uid = "player-0";
    const cues = playbackCues({ before, events: [
      { type: "damage", uid, amount: 0, absorbed: 50, crit: false },
      { type: "damage", uid, amount: 20, absorbed: 5, crit: false },
      { type: "heal", uid, amount: 0 },
      { type: "heal", uid, amount: 14 },
    ] });
    expect(cues.get(uid)?.numbers.map(n => n.text)).toEqual(["BLOCK 50", "BLOCK 5", "20", "+14"]);
  });

  it("'Damage numbers' off hides only amounts, never BLOCK / STUN / KO / TAG IN", () => {
    const before = battle("kaguya");
    const uid = "player-0";
    const cues = playbackCues({ before, events: [
      { type: "damage", uid, amount: 20, absorbed: 5, crit: true },
      { type: "heal", uid, amount: 14 },
      { type: "stunned_skip", uid },
    ] });
    expect(cues.get(uid)?.numbers.filter(n => !isAmount(n)).map(n => n.text)).toEqual(["BLOCK 5", "STUN"]);
    expect(isAmount({ kind: "ko" })).toBe(false);
    expect(isAmount({ kind: "tag" })).toBe(false);
    expect(isAmount({ kind: "burn" })).toBe(true);
  });
});
