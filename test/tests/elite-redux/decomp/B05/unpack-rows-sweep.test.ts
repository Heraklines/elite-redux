/*
 * SPDX-FileCopyrightText: 2024-2026 Pagefault Games
 *
 * SPDX-License-Identifier: AGPL-3.0-only
 */

// B05 Unpack proofs of the ChangeMovePriorityAbAttr rows that the honesty check alone used to open (harness/unpack-twin.ts).
// A row is usable only with its own battle proof, so each key is listed in the declaration's `unpackRows` only because its
// line here passes.
//
// The class acts only while the turn order previews a move's priority, so each row runs slow Shuckle against a fast Ninjask
// that attacks: the priority decides who moves first, and the helper counts the preview because a battle with the class's
// apply made a no-op shows the other turn order. Each row uses moves that fit its rule and moves that do not.
//   158:0 Prankster (status moves): Swords Dance and Growl against Tackle.
//   177:0 Gale Wings (Flying moves at full HP): Wing Attack at full HP and one below, and Tackle.
//   205:0 Triage (healing moves): Absorb and Draining Kiss against Tackle.
//   6083:4 Monk (Focus Punch +3): Focus Punch against Tackle, and fast Ninjask holding it against slow Shuckle (-3 + 3 = 0,
//   so with the class the holder strikes first; without it, last).
import { MoveId } from "#enums/move-id";
import { SpeciesId } from "#enums/species-id";
import { scaleTimeout } from "#test/constants";
import { type ScenarioSpec, TEMPLATES, use } from "#test/tests/elite-redux/decomp/harness/scenarios";
import { expectUnpackRowMatchesClass } from "#test/tests/elite-redux/decomp/harness/unpack-twin";
import { describe, it } from "vitest";

const TWIN_TIMEOUT = scaleTimeout(1_200_000);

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

describe("B05 Unpack rows equal their class in battle (ChangeMovePriorityAbAttr sweep)", () => {
  it(
    "158:0",
    async () =>
      await expectUnpackRowMatchesClass("158:0", {
        scenarios: [
          { template: outsped("unpack-prankster-status", [MoveId.SWORDS_DANCE, MoveId.GROWL]) },
          { template: outsped("unpack-prankster-attack", [MoveId.TACKLE, MoveId.SWORDS_DANCE]) },
        ],
      }),
    TWIN_TIMEOUT,
  );

  it(
    "177:0",
    async () => {
      const template = outsped("unpack-gale-wings", [MoveId.WING_ATTACK, MoveId.TACKLE]);
      await expectUnpackRowMatchesClass("177:0", {
        scenarios: [
          { template, axes: { hp: "max" } },
          { template, axes: { hp: "max-1" } },
        ],
      });
    },
    TWIN_TIMEOUT,
  );

  it(
    "205:0",
    async () =>
      await expectUnpackRowMatchesClass("205:0", {
        scenarios: [
          { template: outsped("unpack-triage-heal", [MoveId.ABSORB, MoveId.DRAINING_KISS]) },
          { template: outsped("unpack-triage-attack", [MoveId.TACKLE, MoveId.ABSORB]) },
        ],
      }),
    TWIN_TIMEOUT,
  );

  it(
    "6083:4",
    async () =>
      await expectUnpackRowMatchesClass("6083:4", {
        scenarios: [
          { template: outsped("unpack-monk-focus-punch", [MoveId.FOCUS_PUNCH, MoveId.TACKLE]) },
          { template: outsped("unpack-monk-tackle", [MoveId.TACKLE, MoveId.FOCUS_PUNCH]) },
          {
            template: {
              ...outsped("unpack-monk-fast-holder", [MoveId.FOCUS_PUNCH, MoveId.FOCUS_PUNCH]),
              label: "Fast Ninjask uses Focus Punch twice against a slow Shuckle that attacks",
              holder: SpeciesId.NINJASK,
              foe: SpeciesId.SHUCKLE,
            },
          },
        ],
      }),
    TWIN_TIMEOUT,
  );
});
