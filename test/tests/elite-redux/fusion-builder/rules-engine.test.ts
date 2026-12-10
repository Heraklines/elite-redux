import {
  defaultFusionBuild,
  type FusionHalfData,
  type FusionPair,
  fusionAbilityChoices,
  fusionInnateCandidates,
  fusionMovePolicy,
  fusionNearestOffered,
  fusionOfferedGrades,
  fusionSpent,
  fusionStatValue,
  fusionTypeKeepCount,
  resolveFusionAbility,
  resolveFusionInnates,
  resolveFusionStats,
  resolveFusionTypes,
  validateFusionBuild,
} from "#data/elite-redux/fusion-builder";
import { AbilityId } from "#enums/ability-id";
import { MoveId } from "#enums/move-id";
import { PokemonType } from "#enums/pokemon-type";
import { describe, expect, it } from "vitest";

const T = PokemonType;
const A = AbilityId;
let nextId = 1;

function half(over: Partial<FusionHalfData> = {}): FusionHalfData {
  return {
    speciesId: nextId++,
    typeSlots: [T.FIRE, T.UNKNOWN],
    innates: [A.BLAZE, A.GUTS, A.STURDY],
    abilities: [A.OVERGROW, A.CHLOROPHYLL, A.STENCH],
    abilityIndex: 0,
    baseStats: [50, 50, 50, 50, 50, 50],
    ...over,
  };
}

const pair = (base: Partial<FusionHalfData>, partner: Partial<FusionHalfData>): FusionPair => ({
  base: half(base),
  partner: half(partner),
});

const typesOffered = (n: number) => {
  const slots = [T.FIRE, T.WATER, T.GRASS, T.ELECTRIC, T.ICE, T.ROCK].slice(0, n);
  const cut = Math.min(2, Math.ceil(n / 2));
  return fusionOfferedGrades(pair({ typeSlots: slots.slice(0, cut) }, { typeSlots: slots.slice(cut) })).types;
};

describe("Fusion Builder M2: stat grades", () => {
  it("every grade, partner stronger", () => {
    expect([0, 1, 2, 3, 4, 5].map(g => fusionStatValue(g, 50, 100))).toEqual([100, 88, 75, 63, 57, 50]);
  });
  it("every grade, base stronger (E is the base's stat, F is the lower)", () => {
    expect([0, 1, 2, 3, 4, 5].map(g => fusionStatValue(g, 100, 50))).toEqual([100, 88, 75, 63, 57, 50]);
  });
  it("C is today's ceil average", () => {
    expect(fusionStatValue(2, 45, 80)).toBe(Math.ceil((45 + 80) / 2));
  });
  it("resolves all six", () => {
    expect(resolveFusionStats(0, [10, 20, 30, 40, 50, 60], [60, 50, 40, 30, 20, 10])).toEqual([60, 50, 40, 40, 50, 60]);
  });
});

describe("Fusion Builder M2: types table", () => {
  it("kept counts", () => {
    expect([0, 1, 2, 3, 4, 5].map(g => fusionTypeKeepCount(g, 4))).toEqual([4, 3, 2, 1, 1, 1]);
    expect([0, 1, 2, 3, 4, 5].map(g => fusionTypeKeepCount(g, 6))).toEqual([6, 5, 4, 3, 2, 1]);
  });
  it.each([
    [1, [true, false, false, false, false, true]],
    [2, [true, false, false, false, false, true]], // Fire + Water: only A and F
    [3, [true, true, false, false, false, true]],
    [4, [true, true, true, false, false, true]],
    [5, [true, true, true, true, false, true]],
    [6, [true, true, true, true, true, true]],
  ])("N = %i offers", (n, expected) => {
    expect(typesOffered(n)).toEqual(expected);
  });
  it("both mono Fire: N = 1", () => {
    const o = fusionOfferedGrades(pair({ typeSlots: [T.FIRE] }, { typeSlots: [T.FIRE, T.UNKNOWN] })).types;
    expect(o).toEqual([true, false, false, false, false, true]);
  });
});

describe("Fusion Builder M2: innates", () => {
  it("M = 6 offers every grade", () => {
    const p = pair({}, { innates: [A.INTIMIDATE, A.LEVITATE, A.STATIC] });
    expect(fusionInnateCandidates(p)).toHaveLength(6);
    expect(fusionOfferedGrades(p).innates).toEqual([true, true, true, true, true, true]);
  });
  it("M = 4: A and B are greyed (C keeps all 4)", () => {
    const p = pair({}, { innates: [A.BLAZE, A.GUTS, A.INTIMIDATE] }); // BLAZE + GUTS shared
    expect(fusionInnateCandidates(p)).toHaveLength(4);
    expect(fusionOfferedGrades(p).innates).toEqual([false, false, true, true, true, true]);
  });
  it("same species innates: M = 3, only D, E, F offered", () => {
    const p = pair({}, { innates: [A.BLAZE, A.GUTS, A.STURDY] });
    expect(fusionOfferedGrades(p).innates).toEqual([false, false, false, true, true, true]);
  });
  it("drops NONE and unusable abilities", () => {
    const p: FusionPair = {
      ...pair({ innates: [A.BLAZE, A.NONE, A.NONE] }, { innates: [A.NONE, A.TRUANT, A.NONE] }),
      allowed: id => id !== A.TRUANT,
    };
    expect(fusionInnateCandidates(p).map(c => c.id)).toEqual([A.BLAZE]);
  });
  it("resolves refs in order, skips empty and duplicate and the chosen ability", () => {
    const p = pair({ innates: [A.BLAZE, A.GUTS, A.NONE] }, { innates: [A.INTIMIDATE, A.GUTS, A.STURDY] });
    const build = defaultFusionBuild(p, { item: "dna", grades: [3, 5, 5, 5, 5] });
    expect(resolveFusionInnates(p, build)).toEqual([A.BLAZE, A.GUTS, A.INTIMIDATE]);
    const withAbility = { ...build, ability: [1, 0] as [0 | 1, number] };
    // partner ability index 0 = OVERGROW is not an innate, so nothing is removed
    expect(resolveFusionInnates(p, withAbility)).toEqual([A.BLAZE, A.GUTS, A.INTIMIDATE]);
    const staleRef = {
      ...build,
      innates: [
        [0, 2],
        [0, 0],
      ] as [0 | 1, number][],
    };
    expect(resolveFusionInnates(p, staleRef)).toEqual([A.BLAZE]); // empty slot skipped
  });
});

describe("Fusion Builder M2: stats and ability offered grades", () => {
  it("same-species halves: every stat equals, only F is offered", () => {
    expect(fusionOfferedGrades(pair({}, {})).stats).toEqual([false, false, false, false, false, true]);
  });
  it("different stats: every grade gives a distinct, rising total, so all are offered", () => {
    const o = fusionOfferedGrades(
      pair({ baseStats: [10, 90, 50, 50, 50, 50] }, { baseStats: [90, 10, 50, 50, 50, 50] }),
    );
    expect(o.stats).toEqual([true, true, true, true, true, true]);
  });
  it("a strong base keeps every grade whose total beats all cheaper ones", () => {
    const o = fusionOfferedGrades(
      pair({ baseStats: [90, 10, 50, 50, 50, 50] }, { baseStats: [10, 90, 60, 60, 60, 60] }),
    );
    // totals A 420, B 372, C 320, D 272, E 248, F 220: E no longer copies the base, so D stays
    expect(o.stats).toEqual([true, true, true, true, true, true]);
  });
  it("E does not depend on which half is the base (a strong base no longer buys its stats for 1 point)", () => {
    const weak = [10, 10, 10, 10, 10, 10];
    const strong = [90, 90, 90, 90, 90, 90];
    expect(resolveFusionStats(4, strong, weak)).toEqual(resolveFusionStats(4, weak, strong));
    expect(resolveFusionStats(4, strong, weak)).toEqual([20, 20, 20, 20, 20, 20]);
    const o = fusionOfferedGrades(pair({ baseStats: strong }, { baseStats: weak }));
    expect(o.stats).toEqual([true, true, true, true, true, true]);
  });
  it("ability: distinct halves offer A to D and F, E is greyed", () => {
    const p = pair(
      { abilities: [A.OVERGROW, A.NONE, A.CHLOROPHYLL], abilityIndex: 0 },
      { abilities: [A.BLAZE, A.SOLAR_POWER, A.NONE], abilityIndex: 0 },
    );
    // C = base normals + partner's current = {Overgrow, Blaze}, the same as D, so C is greyed.
    expect(fusionOfferedGrades(p).ability).toEqual([true, true, false, true, false, true]);
    expect(fusionAbilityChoices(p, 0).map(c => c.id)).toEqual([A.OVERGROW, A.CHLOROPHYLL, A.BLAZE, A.SOLAR_POWER]);
    expect(fusionAbilityChoices(p, 1).map(c => c.id)).toEqual([A.OVERGROW, A.BLAZE, A.SOLAR_POWER]); // no hidden
    expect(fusionAbilityChoices(p, 2).map(c => c.id)).toEqual([A.OVERGROW, A.BLAZE]); // base normals + partner current
    expect(fusionAbilityChoices(p, 3).map(c => c.id)).toEqual([A.OVERGROW, A.BLAZE]); // current of each
  });
  it("a shared ability is matched by id for B (base hidden, partner ability1) and C (base normals + partner current)", () => {
    const p = pair(
      { abilities: [A.OVERGROW, A.CHLOROPHYLL, A.BLAZE], abilityIndex: 0 },
      { abilities: [A.BLAZE, A.OVERGROW, A.SOLAR_POWER], abilityIndex: 1 },
    );
    const ids = (g: number) => fusionAbilityChoices(p, g).map(c => c.id);
    expect(ids(2)).toEqual([A.OVERGROW, A.CHLOROPHYLL]); // base normals; partner's current (Overgrow) is one of them
    expect(ids(3)).toEqual([A.OVERGROW]); // both currents are Overgrow
    expect(ids(1)).toContain(A.BLAZE); // base hidden, but the partner's ability1: a non-hidden of one half
    expect(ids(1)).not.toContain(A.SOLAR_POWER);
    const b = defaultFusionBuild(p, { item: "dna", grades: [5, 5, 5, 5, 2] });
    expect(b.ability).not.toBeNull();
    expect(validateFusionBuild(p, b, 15).errors).toEqual([]);
    expect(fusionOfferedGrades(p).ability[2]).toBe(true);
  });
  it("nested ladder holds when either current ability is a hidden one", () => {
    for (const [bi, pi] of [
      [2, 0],
      [0, 2],
      [2, 2],
      [1, 1],
    ] as const) {
      const p = pair(
        { abilities: [A.OVERGROW, A.CHLOROPHYLL, A.BLAZE], abilityIndex: bi },
        { abilities: [A.TORRENT, A.SWIFT_SWIM, A.DAMP], abilityIndex: pi },
      );
      const ids = (g: number) => new Set(fusionAbilityChoices(p, g).map(c => c.id));
      for (let g = 0; g < 3; g++) {
        expect([...ids(g + 1)].every(id => ids(g).has(id))).toBe(true);
      }
      // keeping the base's current ability is a valid default at every paid grade
      const offered = fusionOfferedGrades(p).ability;
      for (const g of [0, 1, 2, 3].filter(g => offered[g])) {
        const b = defaultFusionBuild(p, { item: "dna", grades: [5, 5, 5, 5, g] });
        expect(validateFusionBuild(p, b, 15).errors).toEqual([]);
        expect(b.ability && p.base.abilities[b.ability[1]]).toBe(p.base.abilities[bi]);
      }
    }
  });
  it("partner ability1 == ability2 == base's: C and D are greyed", () => {
    const p = pair({ abilities: [A.OVERGROW, A.NONE, A.NONE] }, { abilities: [A.OVERGROW, A.OVERGROW, A.NONE] });
    const o = fusionOfferedGrades(p).ability;
    expect(o[2]).toBe(false);
    expect(o[3]).toBe(false);
    expect(o[5]).toBe(true);
  });
  it("resolves an ability ref, null means the base's own", () => {
    const p = pair({}, { abilities: [A.BLAZE, A.SOLAR_POWER, A.NONE] });
    const b = defaultFusionBuild(p, { item: "dna", grades: [5, 5, 5, 5, 2] });
    expect(resolveFusionAbility(p, { ...b, ability: [1, 1] })).toBe(A.SOLAR_POWER);
    expect(resolveFusionAbility(p, { ...b, ability: null })).toBeNull();
    expect(resolveFusionAbility(p, { ...b, ability: [1, 2] })).toBeNull(); // empty slot after a form change
  });
});

describe("Fusion Builder M2: moves", () => {
  it("policy per grade", () => {
    expect(fusionMovePolicy(0)).toMatchObject({ partnerLevelMoves: "all", partnerTms: true, partnerEggMoves: true });
    expect(fusionMovePolicy(1)).toMatchObject({
      partnerLevelMoves: "reached",
      partnerTms: true,
      partnerEggMoves: false,
    });
    expect(fusionMovePolicy(2)).toMatchObject({ partnerLevelMoves: "reached", partnerTms: false });
    expect(fusionMovePolicy(3)).toMatchObject({ partnerLevelMoves: "none", offerNow: "picks" });
    expect(fusionMovePolicy(4)).toMatchObject({ partnerLevelMoves: "none", offerNow: "none" });
    expect(fusionMovePolicy(5)).toMatchObject({ partnerLevelMoves: "none", offerNow: "none" });
  });
  it("F is plain base-own, so E is greyed; A to D offered", () => {
    expect(fusionOfferedGrades(pair({}, { speciesId: 9999 })).moves).toEqual([true, true, true, true, false, true]);
  });
  it("same species: only F", () => {
    const base = half();
    const p: FusionPair = { base, partner: { ...base } };
    expect(fusionOfferedGrades(p).moves).toEqual([false, false, false, false, false, true]);
  });
});

describe("Fusion Builder M2: types resolver", () => {
  const p = pair({ typeSlots: [T.FIRE, T.FLYING] }, { typeSlots: [T.WATER, T.UNKNOWN] });
  it("A keeps all, in order, base first", () => {
    const b = defaultFusionBuild(p, { item: "dna", grades: [5, 0, 5, 5, 5] });
    expect(resolveFusionTypes(p, b).types).toEqual([T.FIRE, T.FLYING, T.WATER]);
  });
  it("B keeps the first two; F is the base's first type", () => {
    expect(resolveFusionTypes(p, defaultFusionBuild(p, { item: "dna", grades: [5, 1, 5, 5, 5] })).types).toEqual([
      T.FIRE,
      T.FLYING,
    ]);
    expect(resolveFusionTypes(p, defaultFusionBuild(p, { item: "dna", grades: [5, 5, 5, 5, 5] })).types).toEqual([
      T.FIRE,
    ]);
  });
  it("doubled: only that type, flagged", () => {
    const b = {
      ...defaultFusionBuild(p, { item: "dna", grades: [5, 0, 5, 5, 5] }),
      doubled: [1, 0] as [0 | 1, number],
    };
    expect(resolveFusionTypes(p, b)).toEqual({ types: [T.WATER], doubled: T.WATER });
  });
  it("a ref that became empty is skipped; all empty falls back to the first candidate", () => {
    const b = defaultFusionBuild(p, { item: "dna", grades: [5, 3, 5, 5, 5] });
    expect(resolveFusionTypes(p, { ...b, types: [[1, 1]] }).types).toEqual([T.FIRE]);
  });
});

describe("Fusion Builder M2: defaults and validation", () => {
  const p = pair(
    { typeSlots: [T.FIRE, T.FLYING], baseStats: [40, 70, 60, 50, 50, 80] },
    {
      typeSlots: [T.WATER, T.GROUND],
      innates: [A.INTIMIDATE, A.LEVITATE, A.STATIC],
      abilities: [A.TORRENT, A.RAIN_DISH, A.NONE],
      baseStats: [90, 40, 40, 90, 60, 30],
    },
  );
  it("every grade combination within the offered set has a valid default build", () => {
    const o = fusionOfferedGrades(p);
    let tried = 0;
    for (let i = 0; i < 6; i++) {
      for (let t = 0; t < 6; t++) {
        for (let m = 0; m < 6; m++) {
          for (let a = 0; a < 6; a++) {
            if (!(o.innates[i] && o.types[t] && o.moves[m] && o.ability[a])) {
              continue;
            }
            const grades = [i, t, 5, m, a] as [number, number, number, number, number];
            const b = defaultFusionBuild(p, {
              item: "machine",
              grades,
              partnerKnownMoves: [MoveId.TACKLE, MoveId.SURF],
            });
            const v = validateFusionBuild(p, b, 99, [MoveId.TACKLE, MoveId.SURF]);
            expect(v.errors, JSON.stringify(grades)).toEqual([]);
            tried++;
          }
        }
      }
    }
    expect(tried).toBeGreaterThan(100);
  });
  it("spent = sum of costs; over budget is invalid", () => {
    expect(fusionSpent([0, 1, 2, 3, 4])).toBe(5 + 4 + 3 + 2 + 1);
    const b = defaultFusionBuild(p, { item: "scrap", grades: [0, 0, 5, 5, 5] }); // 10 points
    const v = validateFusionBuild(p, b, 8);
    expect(v.valid).toBe(false);
    expect(v.errors.join()).toMatch(/over budget by 2/);
    expect(validateFusionBuild(p, b, 12).valid).toBe(true);
  });
  it("a greyed grade is invalid", () => {
    const same = pair({}, {});
    const b = defaultFusionBuild(same, { item: "dna", grades: [0, 5, 5, 5, 5] });
    expect(validateFusionBuild(same, b, 12).errors.join()).toMatch(/innates: grade A is not offered/);
  });
  it("doubled is only legal at A; bad picks are rejected", () => {
    const b = defaultFusionBuild(p, { item: "dna", grades: [5, 1, 5, 5, 5] });
    expect(validateFusionBuild(p, { ...b, doubled: [0, 0] }, 12).errors.join()).toMatch(/doubled/);
    expect(validateFusionBuild(p, { ...b, types: [[0, 0]] }, 12).errors.join()).toMatch(/types: need/);
    expect(
      validateFusionBuild(
        p,
        {
          ...b,
          innates: [
            [0, 0],
            [0, 0],
          ],
        },
        12,
      ).errors.length,
    ).toBeGreaterThan(0);
    const m = defaultFusionBuild(p, { item: "dna", grades: [5, 5, 5, 3, 5], partnerKnownMoves: [MoveId.TACKLE] });
    expect(validateFusionBuild(p, { ...m, moves: [MoveId.SURF] }, 12, [MoveId.TACKLE]).errors.join()).toMatch(/pool/);
  });
  it("nearest offered grade drops to a cheaper one", () => {
    expect(fusionNearestOffered([true, false, false, true, false, true], 1)).toBe(3);
    expect(fusionNearestOffered([false, false, false, false, false, true], 0)).toBe(5);
  });
});
