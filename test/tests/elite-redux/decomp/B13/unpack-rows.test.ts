/*
 * SPDX-FileCopyrightText: 2024-2026 Pagefault Games
 *
 * SPDX-License-Identifier: AGPL-3.0-only
 */

// B13 Unpack proofs: one battle twin per gates.json row of FanFavoritePowerAbAttr and HeavyweightPowerAbAttr
// (harness/unpack-twin.ts). Each row's key is listed in its declaration's `unpackRows` only because the line here passes.
//
// Fan Favorite (special moves, +percent per healthy benched teammate, capped): the holder uses a special, a physical and an
// always-hit special move with no bench, one teammate, five teammates (more than the cap) and a bench whose only member
// fainted. Heavyweight (Heavy Slam, Heat Crash or a punch, +percent per weight class above the target, capped): a light
// holder against a heavier and a lighter foe, a heavy holder against a light foe, and a very heavy holder against a foe
// below every threshold (more classes than the cap); each with a punch, Heavy Slam and a plain move, without and with a
// bench (the block's bench feasibility belongs to the bench counter only).
import { MoveId } from "#enums/move-id";
import { SpeciesId } from "#enums/species-id";
import { scaleTimeout } from "#test/constants";
import { type ScenarioSpec, TEMPLATES, use } from "#test/tests/elite-redux/decomp/harness/scenarios";
import { expectUnpackRowMatchesClass } from "#test/tests/elite-redux/decomp/harness/unpack-twin";
import { describe, it } from "vitest";

const TWIN_TIMEOUT = scaleTimeout(1_200_000);

const fanFavorite = (id: string, label: string, party: readonly SpeciesId[], faintBench = false): ScenarioSpec => ({
  ...TEMPLATES["holder-hits-foe"],
  id,
  label,
  party,
  holderMoves: [MoveId.WATER_GUN, MoveId.TACKLE, MoveId.SWIFT, MoveId.CELEBRATE],
  ...(faintBench
    ? {
        setup: ({ game }) => {
          const benched = game.scene.getPlayerParty()[1];
          benched.hp = 0;
        },
      }
    : {}),
  turns: [use(MoveId.WATER_GUN), use(MoveId.TACKLE), use(MoveId.SWIFT)],
});

const FAN_FAVORITE = {
  scenarios: [
    { template: fanFavorite("unpack-fan-no-bench", "Special, physical and Swift with nobody on the bench", []) },
    {
      template: fanFavorite("unpack-fan-one-bench", "Special, physical and Swift with one teammate waiting", [
        SpeciesId.MAGIKARP,
      ]),
    },
    {
      template: fanFavorite("unpack-fan-full-bench", "Special, physical and Swift with five teammates waiting", [
        SpeciesId.MAGIKARP,
        SpeciesId.MAGIKARP,
        SpeciesId.MAGIKARP,
        SpeciesId.MAGIKARP,
        SpeciesId.MAGIKARP,
      ]),
    },
    {
      template: fanFavorite(
        "unpack-fan-fainted-bench",
        "Special, physical and Swift while the only benched teammate has fainted",
        [SpeciesId.MAGIKARP],
        true,
      ),
    },
  ],
};

const heavyweight = (
  id: string,
  label: string,
  holder: SpeciesId,
  foe: SpeciesId,
  punch: MoveId,
  party: readonly SpeciesId[] = [],
): ScenarioSpec => ({
  ...TEMPLATES["holder-hits-foe"],
  id,
  label,
  holder,
  party,
  foe,
  foeLevel: 100,
  holderMoves: [punch, MoveId.HEAVY_SLAM, MoveId.TACKLE, MoveId.CELEBRATE],
  turns: [use(punch), use(MoveId.HEAVY_SLAM), use(MoveId.TACKLE)],
});

const HEAVYWEIGHT = {
  scenarios: [
    {
      template: heavyweight(
        "unpack-heavy-light-vs-heavy",
        "Blissey hits a heavier Snorlax",
        SpeciesId.BLISSEY,
        SpeciesId.SNORLAX,
        MoveId.MEGA_PUNCH,
      ),
    },
    {
      template: heavyweight(
        "unpack-heavy-one-class",
        "Blissey hits a lighter Shuckle (one class)",
        SpeciesId.BLISSEY,
        SpeciesId.SHUCKLE,
        MoveId.MEGA_PUNCH,
      ),
    },
    {
      template: heavyweight(
        "unpack-heavy-four-classes",
        "Snorlax hits a Shuckle (four classes)",
        SpeciesId.SNORLAX,
        SpeciesId.SHUCKLE,
        MoveId.MEGA_PUNCH,
      ),
    },
    {
      template: heavyweight(
        "unpack-heavy-capped",
        "Groudon hits a Gastly with a Fire punch (every class, past the cap)",
        SpeciesId.GROUDON,
        SpeciesId.GASTLY,
        MoveId.FIRE_PUNCH,
      ),
    },
    {
      template: heavyweight(
        "unpack-heavy-with-bench",
        "Snorlax hits a Shuckle with a teammate on the bench",
        SpeciesId.SNORLAX,
        SpeciesId.SHUCKLE,
        MoveId.MEGA_PUNCH,
        [SpeciesId.MAGIKARP],
      ),
    },
  ],
};

describe("B13 Unpack rows equal their class in battle", () => {
  it(
    "FanFavoritePowerAbAttr 5990:0",
    async () => await expectUnpackRowMatchesClass("5990:0", FAN_FAVORITE),
    TWIN_TIMEOUT,
  );
  it(
    "HeavyweightPowerAbAttr 5982:0",
    async () => await expectUnpackRowMatchesClass("5982:0", HEAVYWEIGHT),
    TWIN_TIMEOUT,
  );
  it(
    "HeavyweightPowerAbAttr 5997:1",
    async () => await expectUnpackRowMatchesClass("5997:1", HEAVYWEIGHT),
    TWIN_TIMEOUT,
  );
});
