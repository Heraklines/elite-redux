/*
 * SPDX-FileCopyrightText: 2024-2026 Pagefault Games
 *
 * SPDX-License-Identifier: AGPL-3.0-only
 */

// Mega Typhlosion (Flaming Soul + Volcano Rage) at full HP: its Fire moves get +1 priority,
// so a Dazzling holder must stop both the Fire move and the scripted Eruption follow-up.

import { allMoves } from "#data/data-lists";
import { AbilityId } from "#enums/ability-id";
import { ErAbilityId } from "#enums/er-ability-id";
import { MoveId } from "#enums/move-id";
import { SpeciesId } from "#enums/species-id";
import { GameManager } from "#test/framework/game-manager";
import Phaser from "phaser";
import { beforeAll, beforeEach, describe, expect, it } from "vitest";

describe("Volcano Rage Eruption vs Dazzling", () => {
  let phaserGame: Phaser.Game;
  let game: GameManager;

  beforeAll(() => {
    phaserGame = new Phaser.Game({ type: Phaser.HEADLESS });
  });

  beforeEach(() => {
    game = new GameManager(phaserGame);
    game.override
      .battleStyle("single")
      .criticalHits(false)
      .startingLevel(100)
      .enemyLevel(100)
      .ability(ErAbilityId.VOLCANO_RAGE as unknown as AbilityId)
      .passiveAbility(ErAbilityId.FLAMING_SOUL as unknown as AbilityId)
      .enemyAbility(AbilityId.DAZZLING)
      .enemySpecies(SpeciesId.CLEFABLE)
      .enemyMoveset(MoveId.SPLASH)
      .moveset([MoveId.FLAMETHROWER]);
  });

  it("full-HP Fire move is stopped by Dazzling and no Eruption follow-up lands", async () => {
    await game.classicMode.startBattle(SpeciesId.TYPHLOSION);
    const enemy = game.field.getEnemyPokemon();
    const flamethrower = allMoves[MoveId.FLAMETHROWER];
    expect(flamethrower.getPriority(game.field.getPlayerPokemon())).toBe(1);

    game.move.select(MoveId.FLAMETHROWER);
    await game.toEndOfTurn();

    expect(enemy.hp).toBe(enemy.getMaxHp());
  });
});
