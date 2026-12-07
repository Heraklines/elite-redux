/*
 * SPDX-FileCopyrightText: 2024-2026 Pagefault Games
 *
 * SPDX-License-Identifier: AGPL-3.0-only
 */

// B08 Unpack proof of the FirstDefendDamageReductionAbAttr row that the honesty check alone used to open
// (harness/unpack-twin.ts). A row is usable only with its own battle proof, so the key is listed in the declaration's
// `unpackRows` only because the line here passes.
//
// Drakelp Head 5690:0 (the first damaging hit of the battle is halved; the sibling attr spends the one-time shield): five
// hits in a row (only the first is reduced), a critical hit, a special move, and the holder leaving and coming back (the
// shield is spent once per battle, not per entry). No fixed-damage move: the engine never asks the class about one.
import { SpeciesId } from "#enums/species-id";
import { scaleTimeout } from "#test/constants";
import { celebrate, type ScenarioSpec, TEMPLATES } from "#test/tests/elite-redux/decomp/harness/scenarios";
import { expectUnpackRowMatchesClass } from "#test/tests/elite-redux/decomp/harness/unpack-twin";
import { describe, it } from "vitest";

const TWIN_TIMEOUT = scaleTimeout(1_200_000);

const FIVE_HITS: ScenarioSpec = {
  ...TEMPLATES["foe-hits-holder"],
  id: "unpack-five-hits",
  label: "The enemy attacks the holder on five turns",
  turns: [celebrate(), celebrate(), celebrate(), celebrate(), celebrate()],
};

const LEAVE_AND_RETURN: ScenarioSpec = {
  ...TEMPLATES["foe-hits-holder"],
  id: "unpack-leave-and-return",
  label: "The enemy attacks while the holder sits through a turn, switches out, comes back and sits through two turns",
  party: [SpeciesId.SHUCKLE],
  turns: [celebrate(), { switchTo: 1 }, { switchTo: 1 }, celebrate(), celebrate()],
};

describe("B08 Unpack rows equal their class in battle (FirstDefendDamageReductionAbAttr sweep)", () => {
  it(
    "5690:0",
    async () =>
      await expectUnpackRowMatchesClass("5690:0", {
        scenarios: [
          { template: FIVE_HITS, axes: { foeMove: "TACKLE" } },
          { template: FIVE_HITS, axes: { foeMove: "SURF" } },
          { template: TEMPLATES["foe-crits-holder"], axes: { foeMove: "TACKLE" } },
          { template: LEAVE_AND_RETURN, axes: { foeMove: "TACKLE" } },
        ],
      }),
    TWIN_TIMEOUT,
  );
});
