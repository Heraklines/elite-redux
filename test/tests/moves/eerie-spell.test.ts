/*
 * SPDX-FileCopyrightText: 2024-2026 Pagefault Games
 *
 * SPDX-License-Identifier: AGPL-3.0-only
 */

import { AbilityId } from "#enums/ability-id";
import { MoveId } from "#enums/move-id";
import { SpeciesId } from "#enums/species-id";
import { GameManager } from "#test/framework/game-manager";
import Phaser from "phaser";
import { afterAll, beforeAll, beforeEach, describe, expect, it } from "vitest";

describe("Move - Eerie Spell", () => {
  let phaserGame: Phaser.Game;
  let game: GameManager;

  beforeAll(() => {
    phaserGame = new Phaser.Game({ type: Phaser.HEADLESS });
  });

  beforeEach(async () => {
    game = new GameManager(phaserGame);
    game.override
      .battleStyle("single")
      .criticalHits(false)
      .ability(AbilityId.NO_GUARD)
      .enemyAbility(AbilityId.RUN_AWAY)
      .enemySpecies(SpeciesId.MUNCHLAX)
      .enemyMoveset(MoveId.CELEBRATE)
      .startingLevel(50)
      .enemyLevel(100);
    await game.classicMode.startBattle(SpeciesId.SHUCKLE);
  });

  afterAll(() => {
    phaserGame.destroy(true);
  });

  it("cuts 3 PP from the target's last used move", async () => {
    const enemy = game.field.getEnemyPokemon();

    game.move.use(MoveId.EERIE_SPELL);
    await game.toEndOfTurn();

    expect(enemy.moveset[0].moveId).toBe(MoveId.CELEBRATE);
    // 1 PP from Celebrate itself + 3 PP cut by Eerie Spell
    expect(enemy.moveset[0].ppUsed).toBe(4);
  });
});
