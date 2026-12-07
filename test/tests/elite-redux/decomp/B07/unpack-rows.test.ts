/*
 * SPDX-FileCopyrightText: 2024-2026 Pagefault Games
 *
 * SPDX-License-Identifier: AGPL-3.0-only
 */

// B07 Unpack proofs: one battle twin per gates.json row (harness/unpack-twin.ts). Each key is listed in the declaration's
// `unpackRows` only because the line here passes.
//
// PostSummonStatStageChangeOnArenaAbAttr (Wind Rider 274:1): the declared entry scenario has no Tailwind, so the class never
// acts there. The proof puts Tailwind on the holder's side and brings the holder back in, as a species whose Attack is the
// higher attack (Machamp) and as one whose Special Attack is (Blissey), and once with Tailwind on the foe's side only.
import { ArenaTagSide } from "#enums/arena-tag-side";
import { ArenaTagType } from "#enums/arena-tag-type";
import { MoveId } from "#enums/move-id";
import { SpeciesId } from "#enums/species-id";
import { scaleTimeout } from "#test/constants";
import { celebrate, type ScenarioSpec, TEMPLATES } from "#test/tests/elite-redux/decomp/harness/scenarios";
import { expectUnpackRowMatchesClass } from "#test/tests/elite-redux/decomp/harness/unpack-twin";
import { describe, it } from "vitest";

const TWIN_TIMEOUT = scaleTimeout(1_200_000);

/** The holder switches out and back in while Tailwind blows on `side`. */
function reentryInTailwind(holder: SpeciesId, side: ArenaTagSide): ScenarioSpec {
  return {
    ...TEMPLATES.entry,
    id: `unpack-reentry-tailwind-${SpeciesId[holder]}-${ArenaTagSide[side]}`,
    label: `The holder (${SpeciesId[holder]}) switches out and back in with Tailwind on the ${ArenaTagSide[side]} side`,
    holder,
    party: [SpeciesId.MAGIKARP],
    foeMoves: [MoveId.CELEBRATE],
    setup: ({ game, holder: mon }) => {
      game.scene.arena.addTag(ArenaTagType.TAILWIND, 8, MoveId.TAILWIND, mon.id, side, true);
    },
    turns: [{ switchTo: 1 }, { switchTo: 1 }, celebrate()],
  };
}

describe("B07 Unpack rows equal their class in battle", () => {
  it(
    "274:1",
    async () =>
      await expectUnpackRowMatchesClass("274:1", {
        scenarios: [
          { template: reentryInTailwind(SpeciesId.MACHAMP, ArenaTagSide.PLAYER) },
          { template: reentryInTailwind(SpeciesId.BLISSEY, ArenaTagSide.PLAYER) },
          { template: reentryInTailwind(SpeciesId.MACHAMP, ArenaTagSide.ENEMY) },
        ],
      }),
    TWIN_TIMEOUT,
  );
});
