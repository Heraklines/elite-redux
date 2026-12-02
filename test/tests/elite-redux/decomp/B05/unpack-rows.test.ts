/*
 * SPDX-FileCopyrightText: 2024-2026 Pagefault Games
 *
 * SPDX-License-Identifier: AGPL-3.0-only
 */

// B05 Unpack proofs of the ChangeMovePriorityAbAttr rows the automatic check opened (harness/unpack-twin.ts). Each key is
// listed in the declaration's `unpackRows` only because its line here passes.
//
// The class acts only while the turn order previews a move's priority, so each row runs slow Shuckle against a fast
// Ninjask that attacks: the +1 decides who moves first, and the helper counts the preview because a battle with the
// class's apply made a no-op shows the other turn order.
//   290:0 (+1 while a foe is at half HP or less): the foe at half HP, at full HP and one HP above half.
// 6015:2 (+1 for Five-Star Fury) has no proof yet: with Shuckle using Five-Star Fury the class never acted in any scenario.
import { MoveId } from "#enums/move-id";
import { SpeciesId } from "#enums/species-id";
import { scaleTimeout } from "#test/constants";
import { type ScenarioSpec, TEMPLATES, use } from "#test/tests/elite-redux/decomp/harness/scenarios";
import { expectUnpackRowMatchesClass } from "#test/tests/elite-redux/decomp/harness/unpack-twin";
import { describe, it } from "vitest";

const TWIN_TIMEOUT = scaleTimeout(1_200_000);

/** Slow Shuckle uses `moves` (one per turn) against a fast Ninjask that attacks every turn. */
const outsped = (id: string, moves: readonly MoveId[]): ScenarioSpec => ({
  ...TEMPLATES["holder-hits-foe"],
  id,
  label: `Slow Shuckle uses ${moves.map(move => MoveId[move] ?? move).join(", ")} against a fast Ninjask that attacks`,
  holder: SpeciesId.SHUCKLE,
  foe: SpeciesId.NINJASK,
  foeLevel: 100,
  foeMoves: [MoveId.TACKLE],
  holderMoves: [...moves, MoveId.CELEBRATE],
  turns: moves.map(move => use(move)),
});

describe("B05 Unpack rows equal their class in battle (ChangeMovePriorityAbAttr)", () => {
  it(
    "290:0",
    async () => {
      const template = outsped("unpack-priority-foe-hp", [MoveId.TACKLE, MoveId.TACKLE]);
      await expectUnpackRowMatchesClass("290:0", {
        scenarios: [
          { template, axes: { foeHp: "50%" } },
          { template, axes: { foeHp: "max" } },
          { template, axes: { foeHp: "50%+1" } },
        ],
      });
    },
    TWIN_TIMEOUT,
  );
});
