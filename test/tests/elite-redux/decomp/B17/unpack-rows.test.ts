/*
 * SPDX-FileCopyrightText: 2024-2026 Pagefault Games
 *
 * SPDX-License-Identifier: AGPL-3.0-only
 */

// B17 Unpack proofs: one battle twin per gates.json row (harness/unpack-twin.ts). A key is listed in its declaration's
// `unpackRows` only because its line here passes and nothing structural keeps the row closed.
//
// ErMagicianStealAbAttr: the declared scenario (contact hits on a foe without items) never steals, so the proof adds a foe
// that holds two items (the steal draws which one) hit by non-contact moves, around a contact hit that must not steal.
// ClearOpponentStatBuffsOnSummonAbAttr (Pressure) 46:2: battle-equal outside Endless Ability Echo, but the row STAYS CLOSED
// (echo name rule: the class name lacks "PostSummon", so under Ability Echo the class applies twice and the unpacked rule
// once). The battle starts with neutral foe stages, so the twin also brings the holder back in against a foe with raised
// and lowered stages (only the raised ones may reset).
import { modifierTypes } from "#data/data-lists";
import { MoveId } from "#enums/move-id";
import { SpeciesId } from "#enums/species-id";
import { Stat } from "#enums/stat";
import type { PokemonHeldItemModifier } from "#modifiers/modifier";
import { scaleTimeout } from "#test/constants";
import { celebrate, type ScenarioSpec, TEMPLATES, use } from "#test/tests/elite-redux/decomp/harness/scenarios";
import { expectUnpackRowMatchesClass } from "#test/tests/elite-redux/decomp/harness/unpack-twin";
import { getModifierType } from "#utils/modifier-utils";
import { describe, it } from "vitest";

const FOE_WITH_ITEMS: ScenarioSpec = {
  ...TEMPLATES["holder-hits-foe"],
  id: "unpack-foe-with-items",
  label: "The holder hits an enemy holding two items: non-contact, contact, non-contact",
  holderMoves: [MoveId.SWIFT, MoveId.TACKLE, MoveId.WATER_GUN, MoveId.CELEBRATE],
  setup: ({ game, foe }) => {
    const held = (type: typeof modifierTypes.LEFTOVERS) =>
      getModifierType(type).newModifier(foe) as PokemonHeldItemModifier;
    void game.scene.addEnemyModifier(held(modifierTypes.LEFTOVERS), true, true);
    void game.scene.addEnemyModifier(held(modifierTypes.SHELL_BELL), true, true);
  },
  turns: [use(MoveId.SWIFT), use(MoveId.TACKLE), use(MoveId.WATER_GUN)],
};

const REENTRY_VS_STAGED_FOE: ScenarioSpec = {
  ...TEMPLATES.entry,
  id: "unpack-reentry-staged-foe",
  label: "The holder switches out and back in against a foe at +2 Attack, -1 Defense, +1 Speed and +3 evasion",
  party: [SpeciesId.MAGIKARP],
  foeMoves: [MoveId.CELEBRATE],
  setup: ({ foe }) => {
    foe.setStatStage(Stat.ATK, 2);
    foe.setStatStage(Stat.DEF, -1);
    foe.setStatStage(Stat.SPD, 1);
    foe.setStatStage(Stat.EVA, 3);
  },
  turns: [{ switchTo: 1 }, { switchTo: 1 }, celebrate()],
};

const REENTRY_VS_LOWERED_FOE: ScenarioSpec = {
  ...REENTRY_VS_STAGED_FOE,
  id: "unpack-reentry-lowered-foe",
  label: "The holder switches out and back in against a foe whose stages are all lowered",
  setup: ({ foe }) => {
    foe.setStatStage(Stat.ATK, -2);
    foe.setStatStage(Stat.SPATK, -1);
  },
};

describe("B17 Unpack rows equal their class in battle", () => {
  it(
    "ErMagicianStealAbAttr rows",
    async () => {
      await expectUnpackRowMatchesClass("170:0", { scenarios: [{ template: FOE_WITH_ITEMS }] });
    },
    scaleTimeout(600_000),
  );

  it(
    "ClearOpponentStatBuffsOnSummonAbAttr 46:2: battle-equal outside Endless Ability Echo; stays closed: echo name rule",
    async () => {
      await expectUnpackRowMatchesClass("46:2", {
        scenarios: [{ template: REENTRY_VS_STAGED_FOE }, { template: REENTRY_VS_LOWERED_FOE }],
      });
    },
    scaleTimeout(600_000),
  );
});
