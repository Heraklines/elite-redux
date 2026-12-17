import type { FusionHalfData, FusionPair } from "#data/elite-redux/fusion-builder";
import { type BuilderKey, FusionBuilderSession } from "#data/elite-redux/fusion-builder-session";
import { AbilityId } from "#enums/ability-id";
import { MoveId } from "#enums/move-id";
import { PokemonType } from "#enums/pokemon-type";
import { describe, expect, it } from "vitest";

const T = PokemonType;
const A = AbilityId;

const machop: FusionHalfData = {
  speciesId: 66,
  typeSlots: [T.FIGHTING, T.UNKNOWN],
  innates: [A.GUTS, A.STURDY, A.NO_GUARD],
  abilities: [A.IRON_FIST, A.NO_GUARD, A.STEADFAST],
  abilityIndex: 0,
  baseStats: [70, 80, 50, 35, 35, 35],
};
const gastly: FusionHalfData = {
  speciesId: 92,
  typeSlots: [T.GHOST, T.POISON],
  innates: [A.INTIMIDATE, A.STATIC, A.OVERGROW],
  abilities: [A.LEVITATE, A.NONE, A.NONE],
  abilityIndex: 0,
  baseStats: [30, 35, 30, 100, 35, 80],
};
const pairA: FusionPair = { base: machop, partner: gastly };
const pairB: FusionPair = { base: gastly, partner: machop };
const poolA = [MoveId.SHADOW_BALL, MoveId.LICK, MoveId.NIGHT_SHADE, MoveId.HEX, MoveId.CURSE];
const poolB = [MoveId.KARATE_CHOP, MoveId.LOW_KICK, MoveId.SEISMIC_TOSS, MoveId.CROSS_CHOP, MoveId.REVENGE];

function make(item: "scrap" | "dna" | "machine" = "dna") {
  return new FusionBuilderSession(
    [
      { pair: pairA, knownMoves: poolA.slice(0, 4), movePool: poolA },
      { pair: pairB, knownMoves: poolB.slice(0, 4), movePool: poolB },
    ],
    item,
  );
}
const press = (s: FusionBuilderSession, ...keys: BuilderKey[]) => keys.map(k => s.press(k));

describe("Fusion Builder M5: screen logic", () => {
  it("opens with every row at F, cursor on Innates, 0 points spent", () => {
    const s = make();
    expect(s.grades).toEqual([5, 5, 5, 5, 5]);
    expect(s.cursorRow).toBe(0);
    expect(s.spent).toBe(0);
    expect(s.budget).toBe(9);
    expect(s.validation().valid).toBe(true); // can fuse without opening a picker
  });

  it("budgets per item", () => {
    expect([make("scrap").budget, make("dna").budget, make("machine").budget]).toEqual([6, 9, 12]);
  });

  it("Up/Down wrap around the 5 rows", () => {
    const s = make();
    press(s, "UP");
    expect(s.cursorRow).toBe(4);
    press(s, "DOWN");
    expect(s.cursorRow).toBe(0);
  });

  it("Right raises the grade (more points), Left lowers it, and the ends play the error", () => {
    const s = make();
    expect(press(s, "LEFT")[0].type).toBe("error"); // F is the floor
    expect(press(s, "RIGHT")[0].type).toBe("changed");
    expect(s.spent).toBe(1); // F -> E = 1 point (innates E offered)
    press(s, "LEFT");
    expect(s.spent).toBe(0);
  });

  it("greyed grades are skipped: Types with Fighting + Ghost/Poison (N = 3) offers A, B, F only", () => {
    const s = make();
    press(s, "DOWN"); // Types row
    const seen: string[] = [];
    for (let i = 0; i < 6; i++) {
      press(s, "RIGHT");
      seen.push(s.gradeLetter("types"));
    }
    expect(seen.slice(0, 2)).toEqual(["B", "A"]);
    expect(s.grades[1]).toBe(0);
  });

  it("going over budget is allowed but Start locks and flashes the points", () => {
    const s = make("scrap"); // 6 points
    // raise innates to A (5) then stats to A (5)
    for (let i = 0; i < 6; i++) {
      press(s, "RIGHT");
    }
    press(s, "DOWN", "DOWN"); // Stats row
    for (let i = 0; i < 6; i++) {
      press(s, "RIGHT");
    }
    expect(s.spent).toBeGreaterThan(6);
    expect(s.over).toBe(true);
    expect(s.press("START")).toMatchObject({ type: "error", flashPoints: true });
    // bringing a grade down unlocks Start
    for (let i = 0; i < 6 && s.over; i++) {
      press(s, "LEFT");
    }
    expect(s.over).toBe(false);
    expect(s.press("START").type).toBe("askFuse");
  });

  it("Start asks to confirm, reporting unused points", () => {
    const s = make();
    expect(s.press("START")).toEqual({ type: "askFuse", unused: 9 });
    press(s, "RIGHT", "RIGHT", "RIGHT"); // innates F -> D (cost 2)... grades E, D, C
    expect(s.press("START")).toEqual({ type: "askFuse", unused: 9 - s.spent });
  });

  it("B on the builder exits with nothing built or spent", () => {
    const s = make();
    expect(s.press("CANCEL")).toEqual({ type: "exit" });
  });

  it("Reset (Y) puts every row back to F", () => {
    const s = make();
    press(s, "RIGHT", "DOWN", "RIGHT", "RIGHT");
    expect(s.spent).toBeGreaterThan(0);
    s.press("RESET");
    expect(s.grades).toEqual([5, 5, 5, 5, 5]);
    expect(s.cursorRow).toBe(0);
  });

  it("Swap keeps grades and resets picks to the new base's defaults", () => {
    const s = make();
    press(s, "RIGHT", "RIGHT", "RIGHT"); // innates -> C (4 innates)
    const before = s.grades[0];
    s.press("SWAP");
    expect(s.swapped).toBe(true);
    expect(s.grades[0]).toBe(before);
    expect(s.pair.base.speciesId).toBe(92);
    // default picks start with the NEW base's innates
    expect(s.preview().innateIds[0]).toBe(A.INTIMIDATE);
    s.press("SWAP");
    expect(s.pair.base.speciesId).toBe(66);
  });

  it("Swap drops a grade that is greyed for the new base", () => {
    // base with a single type, partner with 3: after swapping the grade stays valid or drops, never invalid
    const s = make();
    press(s, "DOWN", "RIGHT", "RIGHT"); // types to A
    expect(s.gradeLetter("types")).toBe("A");
    s.press("SWAP");
    expect(s.validation().errors.filter(e => e.includes("not offered"))).toEqual([]);
  });

  describe("pickers", () => {
    it("Innates: opens, toggles within the cap, a full pick is needed to close", () => {
      const s = make();
      expect(s.press("ACTION").type).toBe("pickerOpened"); // F keeps 1 of 6
      const entries = s.pickerEntries();
      expect(entries).toHaveLength(6);
      expect(entries.filter(e => e.checked)).toHaveLength(1);
      press(s, "DOWN");
      expect(s.press("ACTION").type).toBe("error"); // at the cap, an unchecked row cannot be added
      press(s, "UP");
      expect(s.press("ACTION").type).toBe("changed"); // uncheck the kept one
      expect(s.press("CANCEL").type).toBe("error"); // nothing kept: cannot close
      press(s, "DOWN");
      expect(s.press("ACTION").type).toBe("changed");
      expect(s.press("CANCEL").type).toBe("pickerClosed");
      expect(s.preview().innateIds).toEqual([A.STURDY]);
      expect(s.validation().valid).toBe(true);
    });

    it("Innates at A (all kept) opens as a read-only list", () => {
      const s = make();
      press(s, "RIGHT", "RIGHT", "RIGHT", "RIGHT", "RIGHT");
      expect(s.gradeLetter("innates")).toBe("A");
      expect(s.press("ACTION").type).toBe("pickerOpened");
      expect(s.pickerEntries().every(e => e.checked)).toBe(true);
      expect(s.press("ACTION").type).toBe("error"); // nothing to change
      expect(s.press("CANCEL").type).toBe("pickerClosed");
      expect(s.preview().innateIds).toHaveLength(6);
    });

    it("Stats has no picker", () => {
      const s = make();
      press(s, "DOWN", "DOWN");
      expect(s.press("ACTION").type).toBe("error");
    });

    it("Types at A: All types or one Doubled type", () => {
      const s = make();
      press(s, "DOWN", "RIGHT", "RIGHT"); // types: F -> B -> A
      expect(s.gradeLetter("types")).toBe("A");
      s.press("ACTION");
      const entries = s.pickerEntries();
      expect(entries[0]).toMatchObject({ key: "all", checked: true });
      expect(entries.slice(1).map(e => e.type)).toEqual([T.FIGHTING, T.GHOST, T.POISON]);
      press(s, "DOWN", "DOWN", "ACTION"); // Doubled: Ghost
      expect(s.preview()).toMatchObject({ types: [T.GHOST], doubled: T.GHOST });
      press(s, "UP", "UP", "ACTION"); // back to All types
      expect(s.preview().types).toEqual([T.FIGHTING, T.GHOST, T.POISON]);
      expect(s.preview().doubled).toBeNull();
    });

    it("Types at B keeps 2 of 3 and B needs both picked", () => {
      const s = make();
      press(s, "DOWN", "RIGHT"); // types B
      s.press("ACTION");
      expect(s.pickerEntries().filter(e => e.checked)).toHaveLength(2);
      expect(s.press("ACTION").type).toBe("changed"); // uncheck Fighting
      expect(s.press("CANCEL").type).toBe("error");
      press(s, "DOWN", "DOWN");
      expect(s.press("ACTION").type).toBe("changed"); // check Poison
      expect(s.press("CANCEL").type).toBe("pickerClosed");
      expect(s.preview().types).toEqual([T.GHOST, T.POISON]);
    });

    it("Moves: only at D, capped at 4 picks", () => {
      const s = make();
      press(s, "DOWN", "DOWN", "DOWN");
      expect(s.press("ACTION").type).toBe("error"); // F: nothing to pick
      press(s, "RIGHT");
      expect(s.gradeLetter("moves")).toBe("D");
      expect(s.build_moves()).toEqual(poolA.slice(0, 4));
      expect(s.press("ACTION").type).toBe("pickerOpened");
      press(s, "DOWN", "DOWN", "DOWN", "DOWN"); // 5th row
      expect(s.press("ACTION").type).toBe("error"); // cap 4
      press(s, "UP"); // 4th row, checked
      expect(s.press("ACTION").type).toBe("changed"); // uncheck it
      press(s, "DOWN");
      expect(s.press("ACTION").type).toBe("changed");
      expect(s.build_moves()).toEqual([poolA[0], poolA[1], poolA[2], poolA[4]]);
    });

    it("Ability: picking one closes the picker and removes it from the innates", () => {
      const s = make();
      // innates to D (keeps 3: Guts, Sturdy, No Guard), ability to A
      press(s, "RIGHT", "RIGHT", "RIGHT");
      expect(s.gradeLetter("innates")).toBe("C");
      press(s, "LEFT"); // D
      expect(s.gradeLetter("innates")).toBe("D");
      expect(s.preview().innateIds).toEqual([A.GUTS, A.STURDY, A.NO_GUARD]);
      press(s, "DOWN", "DOWN", "DOWN", "DOWN");
      press(s, "RIGHT", "RIGHT", "RIGHT", "RIGHT", "RIGHT");
      expect(s.gradeLetter("ability")).toBe("A");
      s.press("ACTION");
      expect(s.pickerEntries().map(e => e.key)).toEqual(["a0.0", "a0.1", "a0.2", "a1.0"]);
      press(s, "DOWN");
      expect(s.press("ACTION").type).toBe("pickerClosed"); // No Guard
      expect(s.picker).toBeNull();
      expect(s.preview().abilityId).toBe(A.NO_GUARD);
      expect(s.preview().innateIds).toEqual([A.GUTS, A.STURDY, A.INTIMIDATE]); // No Guard dropped, refilled
      expect(s.validation().errors).toEqual([]);
    });
  });
});
