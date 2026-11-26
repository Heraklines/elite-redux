/*
 * SPDX-FileCopyrightText: 2024-2026 Pagefault Games
 *
 * SPDX-License-Identifier: AGPL-3.0-only
 */

// OverloadedChipAbAttr (Overloaded 5927, attr 2) reads its gate inside `apply` (gatedCanApply), so the L1 attr differential, which
// compares canApply only, cannot prove the rebind. This drives the ORIGINAL gate and the rebuilt gateOverride (library atom
// mon.charge-stacks { holder, eq, 4 }) on the same Pokemon for every charge count 0 to 4, and the whole apply of both attrs.
import type { AbAttr } from "#abilities/ab-attrs";
import { CHARGE_STACK_MAX, setCharge } from "#data/elite-redux/abilities/charge-stack";
import { ER_OVERLOADED_ABILITY_ID } from "#data/elite-redux/abilities/electivire";
import { recomposeAttr } from "#data/elite-redux/ability-studio/build-attr";
import { declRegistry } from "#data/elite-redux/ability-studio/decl-registry";
import { AbilityId } from "#enums/ability-id";
import { MoveId } from "#enums/move-id";
import { SpeciesId } from "#enums/species-id";
import { GameManager } from "#test/framework/game-manager";
import { liveAbility } from "#test/tests/elite-redux/decomp/harness/twin";
import type { AbAttrBaseParams } from "#types/ability-types";
import Phaser from "phaser";
import { afterEach, beforeAll, describe, expect, it, vi } from "vitest";

describe("B14 Overloaded chip: the bound gate", () => {
  let phaserGame: Phaser.Game;
  beforeAll(() => {
    phaserGame = new Phaser.Game({ type: Phaser.HEADLESS });
  });
  afterEach(() => {
    vi.restoreAllMocks();
  });

  it("the library gate mon.charge-stacks eq 4 equals the original gate and apply for charge stacks 0 to 4", async () => {
    const game = new GameManager(phaserGame);
    game.override
      .battleStyle("single")
      .moveset([MoveId.CELEBRATE])
      .ability(ER_OVERLOADED_ABILITY_ID as AbilityId)
      .startingLevel(100)
      .enemySpecies(SpeciesId.SNORLAX)
      .enemyLevel(100)
      .enemyAbility(AbilityId.BALL_FETCH)
      .enemyMoveset([MoveId.SPLASH])
      .hasPassiveAbility(false)
      .enemyHasPassiveAbility(false);
    await game.classicMode.startBattle(SpeciesId.ELECTIVIRE);
    const holder = game.field.getPlayerPokemon();

    type Gated = AbAttr & { gate: (p: AbAttrBaseParams) => boolean };
    const original = liveAbility(ER_OVERLOADED_ABILITY_ID).attrs[2] as Gated;
    const module = declRegistry.get("OverloadedChipAbAttr");
    expect(module).toBeDefined();
    const rebuilt = recomposeAttr(module!, original, ER_OVERLOADED_ABILITY_ID, 2) as Gated & {
      gateOverride: (p: AbAttrBaseParams) => boolean;
    };
    expect(rebuilt).not.toBe(original);
    expect(typeof rebuilt.gateOverride).toBe("function");

    const params = (simulated = false) => ({ pokemon: holder, simulated }) as AbAttrBaseParams;
    const damage = vi.spyOn(holder, "damageAndUpdate").mockImplementation((() => 0) as never);
    const applyCalls = (attr: AbAttr): unknown[] => {
      damage.mockClear();
      attr.apply(params());
      return damage.mock.calls;
    };
    const seen = new Set<boolean>();
    for (let charge = 0; charge <= CHARGE_STACK_MAX; charge++) {
      setCharge(holder, charge);
      const expected = original.gate(params());
      seen.add(expected);
      expect(rebuilt.gateOverride(params()), `gate at ${charge}`).toBe(expected);
      expect(expected, `original at ${charge}`).toBe(charge === CHARGE_STACK_MAX);
      expect(applyCalls(rebuilt), `apply at ${charge}`).toEqual(applyCalls(original));
    }
    // Both answers were driven.
    expect([...seen].sort()).toEqual([false, true]);
  });
});
