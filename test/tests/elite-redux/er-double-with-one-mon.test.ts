/*
 * SPDX-FileCopyrightText: 2024-2026 Pagefault Games
 *
 * SPDX-License-Identifier: AGPL-3.0-only
 */

// A one-mon party (challenge runs) facing a double battle must not stall: the lone mon fights
// the double without a null battler slot, and the turn completes.

import { AbilityId } from "#enums/ability-id";
import { MoveId } from "#enums/move-id";
import { SpeciesId } from "#enums/species-id";
import { GameManager } from "#test/framework/game-manager";
import Phaser from "phaser";
import { beforeAll, beforeEach, describe, expect, it } from "vitest";

describe("One-mon party in a double battle", () => {
  let phaserGame: Phaser.Game;
  let game: GameManager;

  beforeAll(() => {
    phaserGame = new Phaser.Game({ type: Phaser.HEADLESS });
  });

  beforeEach(() => {
    game = new GameManager(phaserGame);
    game.override
      .battleStyle("double")
      .criticalHits(false)
      .startingLevel(100)
      .enemyLevel(5)
      .enemySpecies(SpeciesId.MAGIKARP)
      .enemyAbility(AbilityId.BALL_FETCH)
      .enemyMoveset(MoveId.SPLASH)
      .moveset([MoveId.SPLASH]);
  });

  it("a lone player Pokemon takes a full turn against two foes", async () => {
    await game.classicMode.startBattle(SpeciesId.SNORLAX);

    const field = game.scene.getPlayerField();
    expect(field.filter(p => p != null && p.isActive(true))).toHaveLength(1);
    expect(game.scene.getEnemyField().filter(p => p.isActive(true))).toHaveLength(2);

    game.move.select(MoveId.SPLASH);
    await game.toNextTurn();

    expect(game.scene.currentBattle.turn).toBe(2);
    expect(game.scene.getPlayerField().filter(p => p != null && p.isActive(true))).toHaveLength(1);
  });
});
