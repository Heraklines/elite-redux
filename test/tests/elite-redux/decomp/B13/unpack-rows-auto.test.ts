/*
 * SPDX-FileCopyrightText: 2024-2026 Pagefault Games
 *
 * SPDX-License-Identifier: AGPL-3.0-only
 */

// Unpack proof of CenterSpreadReductionAbAttr 5993:0 (Center of Attention), a row the automatic check of gates.json opened
// (the honesty check trusts the declared effect; this battle twin proves it, harness/unpack-twin.ts). The key is listed in
// the declaration's `unpackRows` only because the line here passes.
//
// Spread moves (a property of the move: still spread with one target left) are reduced, single-target moves are not:
// Earthquake, Surf and Hyper Voice against Tackle in a single battle, a critical Earthquake, and Earthquake in a double
// battle (it also hits the holder's ally).
import { MoveId } from "#enums/move-id";
import { scaleTimeout } from "#test/constants";
import { type ScenarioSpec, TEMPLATES } from "#test/tests/elite-redux/decomp/harness/scenarios";
import { expectUnpackRowMatchesClass } from "#test/tests/elite-redux/decomp/harness/unpack-twin";
import { describe, it } from "vitest";

const TWIN_TIMEOUT = scaleTimeout(1_200_000);

const DOUBLES_EARTHQUAKE: ScenarioSpec = {
  ...TEMPLATES["doubles-ally"],
  id: "unpack-doubles-earthquake",
  label: "Doubles: the enemies use Earthquake on two turns",
  foeMoves: [MoveId.EARTHQUAKE],
};

describe("B13 Unpack rows equal their class in battle (CenterSpreadReductionAbAttr)", () => {
  it(
    "5993:0",
    async () =>
      await expectUnpackRowMatchesClass("5993:0", {
        scenarios: [
          { axes: { foeMove: "EARTHQUAKE", foeLevel: 100 } },
          { axes: { foeMove: "SURF", foeLevel: 100 } },
          { axes: { foeMove: "HYPER_VOICE", foeLevel: 100 } },
          { axes: { foeMove: "TACKLE", foeLevel: 100 } },
          { template: TEMPLATES["foe-crits-holder"], axes: { foeMove: "EARTHQUAKE", foeLevel: 100 } },
          { template: DOUBLES_EARTHQUAKE },
        ],
      }),
    TWIN_TIMEOUT,
  );
});
