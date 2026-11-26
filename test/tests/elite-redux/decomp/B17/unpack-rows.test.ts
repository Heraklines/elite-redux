/*
 * SPDX-FileCopyrightText: 2024-2026 Pagefault Games
 *
 * SPDX-License-Identifier: AGPL-3.0-only
 */

// B17 Unpack proofs: one battle twin per gates.json row of ErMagicianStealAbAttr (harness/unpack-twin.ts). The key is
// listed in the declaration's `unpackRows` only because the line here passes.
//
// The declared scenario (contact hits on a foe without items) never steals, so the proof adds a foe that holds two
// items (the steal draws which one) hit by non-contact moves, around a contact hit that must not steal.
import { modifierTypes } from "#data/data-lists";
import { MoveId } from "#enums/move-id";
import { type ScenarioSpec, TEMPLATES, use } from "#test/tests/elite-redux/decomp/harness/scenarios";
import { expectUnpackRowMatchesClass } from "#test/tests/elite-redux/decomp/harness/unpack-twin";
import { getModifierType } from "#utils/modifier-utils";
import { describe, it } from "vitest";

const FOE_WITH_ITEMS: ScenarioSpec = {
  ...TEMPLATES["holder-hits-foe"],
  id: "unpack-foe-with-items",
  label: "The holder hits an enemy holding two items: non-contact, contact, non-contact",
  holderMoves: [MoveId.SWIFT, MoveId.TACKLE, MoveId.WATER_GUN, MoveId.CELEBRATE],
  setup: ({ game, foe }) => {
    game.scene.addEnemyModifier(getModifierType(modifierTypes.LEFTOVERS).newModifier(foe), true, true);
    game.scene.addEnemyModifier(getModifierType(modifierTypes.SHELL_BELL).newModifier(foe), true, true);
  },
  turns: [use(MoveId.SWIFT), use(MoveId.TACKLE), use(MoveId.WATER_GUN)],
};

describe("B17 Unpack rows equal their class in battle", () => {
  it("ErMagicianStealAbAttr rows", async () => {
    await expectUnpackRowMatchesClass("170:0", { scenarios: [{ template: FOE_WITH_ITEMS }] });
  }, 600_000);
});
