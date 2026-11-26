/*
 * SPDX-FileCopyrightText: 2024-2026 Pagefault Games
 *
 * SPDX-License-Identifier: AGPL-3.0-only
 */

// Self-test of the Unpack twin (unpack-twin.ts): rows that unpack to a different rule must fail it. These rows are
// forced through the helper (it builds the rule even though the dump keeps them closed); none of them is a proof, so they
// call `unpackRowTwin`, never the proving helper L0 looks for.
import { MoveId } from "#enums/move-id";
import { TEMPLATES, use } from "#test/tests/elite-redux/decomp/harness/scenarios";
import { unpackRowTwin } from "#test/tests/elite-redux/decomp/harness/unpack-twin";
import { describe, expect, it } from "vitest";

const TIMEOUT = 300_000;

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

describe("Unpack twin self-test: a wrong row fails", () => {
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
});
