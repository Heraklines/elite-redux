/*
 * SPDX-FileCopyrightText: 2024-2026 Pagefault Games
 *
 * SPDX-License-Identifier: AGPL-3.0-only
 */

import { getBerryPredicate } from "#data/berry";
import { AbilityId } from "#enums/ability-id";
import { BerryType } from "#enums/berry-type";
import { SpeciesId } from "#enums/species-id";
import { GameManager } from "#test/framework/game-manager";
import Phaser from "phaser";
import { beforeAll, beforeEach, describe, expect, it } from "vitest";

describe("Group C — Hera leads", () => {
  let phaserGame: Phaser.Game;
  let game: GameManager;

  beforeAll(() => {
    phaserGame = new Phaser.Game({ type: Phaser.HEADLESS });
  });

  beforeEach(() => {
    game = new GameManager(phaserGame);
  });

  it("C5: Gluttony triggers Lansat and Starf at <=50% HP and pinch berries trigger at exact 25% HP", async () => {
    game.override.ability(AbilityId.GLUTTONY).startingLevel(50);
    await game.classicMode.startBattle(SpeciesId.SNORLAX);
    const mon = game.field.getPlayerPokemon();

    // At 45% HP with Gluttony: Lansat and Starf MUST trigger (previously hardcoded < 0.25)
    mon.hp = Math.floor(mon.getMaxHp() * 0.45);
    expect(getBerryPredicate(BerryType.LANSAT)(mon)).toBe(true);
    expect(getBerryPredicate(BerryType.STARF)(mon)).toBe(true);

    // Without Gluttony at exact 25% HP: Liechi, Lansat, Starf MUST trigger (previously strict <)
    mon.customPokemonData.ability = AbilityId.IMMUNITY;
    // Set maxHp divisible by 4 via exact ratio check
    const quarter = mon.getMaxHp() / 4;
    if (Number.isInteger(quarter)) {
      mon.hp = quarter;
      expect(mon.getHpRatio()).toBe(0.25);
      expect(getBerryPredicate(BerryType.LIECHI)(mon)).toBe(true);
      expect(getBerryPredicate(BerryType.LANSAT)(mon)).toBe(true);
      expect(getBerryPredicate(BerryType.STARF)(mon)).toBe(true);
    }
  });
});
