/*
 * SPDX-FileCopyrightText: 2024-2026 Pagefault Games
 *
 * SPDX-License-Identifier: AGPL-3.0-only
 */

// B18 Unpack proofs of the SameTypeStabOtherwiseBoostAbAttr rows the automatic check opened (harness/unpack-twin.ts). Each
// key is listed in the declaration's `unpackRows` only because its line here passes.
//
// The class boosts moves of its type when the holder is not of that type: a holder without the type (Blissey) and one with
// it (Shuckle for Rock, Venusaur for Grass) each use a move of the type and Tackle.
import { MoveId } from "#enums/move-id";
import { SpeciesId } from "#enums/species-id";
import { scaleTimeout } from "#test/constants";
import { type ScenarioSpec, TEMPLATES, use } from "#test/tests/elite-redux/decomp/harness/scenarios";
import { expectUnpackRowMatchesClass } from "#test/tests/elite-redux/decomp/harness/unpack-twin";
import { describe, it } from "vitest";

const TWIN_TIMEOUT = scaleTimeout(1_200_000);

/** `holder` uses `move`, then Tackle, against the template's sturdy foe. */
const attacks = (holder: SpeciesId, move: MoveId): { readonly template: ScenarioSpec } => ({
  template: {
    ...TEMPLATES["holder-hits-foe"],
    id: `unpack-stab-${SpeciesId[holder]}-${MoveId[move]}`,
    label: `${SpeciesId[holder]} uses ${MoveId[move]}, then Tackle`,
    holder,
    holderMoves: [move, MoveId.TACKLE, MoveId.CELEBRATE],
    turns: [use(move), use(MoveId.TACKLE)],
  },
});

// 5041:0 (Fossilized, Rock) has no proof yet: with Blissey and Shuckle using Rock Throw the class never acted in any scenario.
describe("B18 Unpack rows equal their class in battle (SameTypeStabOtherwiseBoostAbAttr)", () => {
  it(
    "5075:0",
    async () =>
      await expectUnpackRowMatchesClass("5075:0", {
        scenarios: [attacks(SpeciesId.BLISSEY, MoveId.RAZOR_LEAF), attacks(SpeciesId.VENUSAUR, MoveId.RAZOR_LEAF)],
      }),
    TWIN_TIMEOUT,
  );
});
