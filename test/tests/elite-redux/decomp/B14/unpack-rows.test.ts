/*
 * SPDX-FileCopyrightText: 2024-2026 Pagefault Games
 *
 * SPDX-License-Identifier: AGPL-3.0-only
 */

// B14 Unpack proof of the ElectrodynamicsGalvanizePowerAbAttr row the automatic check opened (harness/unpack-twin.ts). Its
// key is listed in the declaration's `unpackRows` only because the line here passes.
//
// Electrodynamics 6062:5 (Normal moves the ability can retype are boosted): the holder uses Tackle (Normal, retyped), Swift
// (Normal) and Thunder Shock (not Normal). The twin runs the rebuild under the real ability id, so the sibling attr #0
// (ElectrodynamicsTerrainPowerAbAttr), which compares the holder's ability id with its own, answers the same in both runs.
import { MoveId } from "#enums/move-id";
import { scaleTimeout } from "#test/constants";
import { type ScenarioSpec, TEMPLATES, use } from "#test/tests/elite-redux/decomp/harness/scenarios";
import { expectUnpackRowMatchesClass } from "#test/tests/elite-redux/decomp/harness/unpack-twin";
import { describe, it } from "vitest";

const TWIN_TIMEOUT = scaleTimeout(1_200_000);

const MOVES: ScenarioSpec = {
  ...TEMPLATES["holder-hits-foe"],
  id: "unpack-electrodynamics-moves",
  label: "The holder uses Tackle, Swift and Thunder Shock",
  holderMoves: [MoveId.TACKLE, MoveId.SWIFT, MoveId.THUNDER_SHOCK, MoveId.CELEBRATE],
  turns: [use(MoveId.TACKLE), use(MoveId.SWIFT), use(MoveId.THUNDER_SHOCK)],
};

describe("B14 Unpack rows equal their class in battle (ElectrodynamicsGalvanizePowerAbAttr)", () => {
  it(
    "6062:5",
    async () => await expectUnpackRowMatchesClass("6062:5", { scenarios: [{ template: MOVES }] }),
    TWIN_TIMEOUT,
  );
});
