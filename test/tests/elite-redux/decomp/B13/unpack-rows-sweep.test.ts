/*
 * SPDX-FileCopyrightText: 2024-2026 Pagefault Games
 *
 * SPDX-License-Identifier: AGPL-3.0-only
 */

import { scaleTimeout } from "#test/constants";
// B13 Unpack proof of the PorousSoundReductionAbAttr row that the honesty check alone used to open
// (harness/unpack-twin.ts). A row is usable only with its own battle proof, so the key is listed in the declaration's
// `unpackRows` only because the line here passes.
//
// Porous 5974:1 (sound moves do half damage): special and physical sound moves (Hyper Voice, Bug Buzz, Snarl, Boomburst),
// moves that are not sound (Tackle, Surf) and a critical sound hit. No fixed-damage move: the engine never asks the class.
import { TEMPLATES } from "#test/tests/elite-redux/decomp/harness/scenarios";
import { expectUnpackRowMatchesClass } from "#test/tests/elite-redux/decomp/harness/unpack-twin";
import { describe, it } from "vitest";

const TWIN_TIMEOUT = scaleTimeout(1_200_000);

describe("B13 Unpack rows equal their class in battle (PorousSoundReductionAbAttr sweep)", () => {
  it(
    "5974:1",
    async () =>
      await expectUnpackRowMatchesClass("5974:1", {
        scenarios: [
          { axes: { foeMove: "HYPER_VOICE" } },
          { axes: { foeMove: "BUG_BUZZ" } },
          { axes: { foeMove: "SNARL" } },
          { axes: { foeMove: "BOOMBURST" } },
          { axes: { foeMove: "TACKLE" } },
          { axes: { foeMove: "SURF" } },
          { template: TEMPLATES["foe-crits-holder"], axes: { foeMove: "HYPER_VOICE" } },
        ],
      }),
    TWIN_TIMEOUT,
  );
});
