/*
 * SPDX-FileCopyrightText: 2024-2026 Pagefault Games
 *
 * SPDX-License-Identifier: AGPL-3.0-only
 */

// Self-test of the Unpack twin (unpack-twin.ts): rows that unpack to a different rule must fail it, and a class that acts
// only in a preview counts as acting only where the engine uses the preview's answer. These rows are forced through the
// helper (it builds the rule even though the dump keeps them closed); none of them is a proof, so they call
// `unpackRowTwin`, never the proving helper L0 looks for.
import { MoveId } from "#enums/move-id";
import { SpeciesId } from "#enums/species-id";
import { scaleTimeout } from "#test/constants";
import { type ScenarioSpec, TEMPLATES, use } from "#test/tests/elite-redux/decomp/harness/scenarios";
import { type UnpackRowTwin, unpackRowTwin } from "#test/tests/elite-redux/decomp/harness/unpack-twin";
import { describe, expect, it } from "vitest";

const TIMEOUT = scaleTimeout(300_000);

/** Raging Boxer's first attr makes a punch strike twice; the class weakens only the second strike. */
const PUNCHES = {
  template: {
    ...TEMPLATES["holder-hits-foe"],
    id: "unpack-selftest-punch",
    label: "The holder punches the enemy",
    holderMoves: [MoveId.MACH_PUNCH, MoveId.CELEBRATE],
    turns: [use(MoveId.MACH_PUNCH)],
  },
};

/**
 * Galeforce Wings (5624:0): Flying moves +1 priority, applied only while the turn order previews the move's priority.
 * `holder` uses Wing Attack against `foe`, which attacks with Tackle.
 */
const wingAttack = (id: string, holder: SpeciesId, foe: SpeciesId): { readonly template: ScenarioSpec } => ({
  template: {
    ...TEMPLATES["holder-hits-foe"],
    id,
    label: `${SpeciesId[holder]} uses Wing Attack against ${SpeciesId[foe]}, which attacks`,
    holder,
    foe,
    foeLevel: 100,
    foeMoves: [MoveId.TACKLE],
    holderMoves: [MoveId.WING_ATTACK, MoveId.CELEBRATE],
    turns: [use(MoveId.WING_ATTACK)],
  },
});

/** The original's applies of Galeforce Wings' attr in a twin. */
const wingsApplies = (twin: UnpackRowTwin): string[] =>
  twin.outcomes.flatMap(o => o.original.attrEvents).filter(e => e.startsWith("5624#0 ") && e.endsWith("!"));

describe("Unpack twin self-test: a wrong row fails, and so does a class that never acts", () => {
  it(
    "Thick Fat 47:0: 'halve all damage' is not the Fire/Ice-only class",
    async () => {
      const twin = await unpackRowTwin("47:0");
      expect(twin.rule).toMatchObject({
        when: { block: "calc.damage-taken" },
        do: [{ block: "effect.multiply-damage-taken", params: { multiplier: 0.5 } }],
      });
      expect(twin.failures).not.toEqual([]);
      // The foe's Tackle is neither Fire nor Ice: the class leaves it alone, the unpacked rule halves it.
      expect(twin.failures.join("\n")).toMatch(/player\.0\.hp is \d+ in the original but \d+ in the rebuild/);
    },
    TIMEOUT,
  );

  it(
    "Raging Boxer 5057:1 (HitMultiplierPowerAbAttr): weakening every strike is not 'extra punches only'",
    async () => {
      // The declared scenario uses no punch (neither side acts); a punch shows the first strike weakened too.
      const twin = await unpackRowTwin("5057:1", { scenarios: [PUNCHES] });
      expect(twin.rule.do).toEqual([expect.objectContaining({ block: "effect.multiply-damage-dealt" })]);
      expect(twin.failures).not.toEqual([]);
      expect(twin.failures.join("\n")).toMatch(/enemy\.0\.hp is \d+ in the original but \d+ in the rebuild/);
    },
    TIMEOUT,
  );

  it(
    "a twin in which the class never acts proves nothing (Magician hit only by contact moves)",
    async () => {
      const twin = await unpackRowTwin("170:0");
      expect(twin.outcomes.every(outcome => outcome.differences.length === 0)).toBe(true);
      expect(twin.failures).toEqual([expect.stringContaining("the class never acted in any scenario")]);
    },
    TIMEOUT,
  );

  it(
    "a preview the engine uses is acting: Galeforce Wings lets a slow holder move first, and without it the foe does",
    async () => {
      const twin = await unpackRowTwin("5624:0", {
        scenarios: [wingAttack("unpack-selftest-slow-wings", SpeciesId.SHUCKLE, SpeciesId.NINJASK)],
      });
      expect(twin.failures).toEqual([]);
      // The only applies are previews, and the third battle (the class's apply a no-op) shows the other turn order.
      expect(wingsApplies(twin)).not.toEqual([]);
      expect(wingsApplies(twin).every(e => e.includes(" sim "))).toBe(true);
      expect(twin.consumedPreviews).toEqual([
        expect.objectContaining({
          differences: expect.arrayContaining([
            expect.objectContaining({ part: "messages", message: expect.stringContaining("battle messages differ") }),
          ]),
        }),
      ]);
    },
    TIMEOUT,
  );

  it(
    "a preview nobody's turn depends on is not acting: Galeforce Wings on a holder that moves first anyway",
    async () => {
      const twin = await unpackRowTwin("5624:0", {
        scenarios: [wingAttack("unpack-selftest-fast-wings", SpeciesId.NINJASK, SpeciesId.SHUCKLE)],
      });
      // The class applied in the turn-order preview, but the holder outspeeds the foe with or without the +1.
      expect(wingsApplies(twin)).not.toEqual([]);
      expect(twin.consumedPreviews).toEqual([]);
      expect(twin.failures).toEqual([expect.stringContaining("the class never acted in any scenario")]);
    },
    TIMEOUT,
  );
});
