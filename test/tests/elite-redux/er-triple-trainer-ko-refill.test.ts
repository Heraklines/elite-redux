/*
 * SPDX-FileCopyrightText: 2024-2026 Pagefault Games
 *
 * SPDX-License-Identifier: AGPL-3.0-only
 */

// Reports: an Endless triple trainer fight where the enemy side goes empty while foes remain, and
// the battle neither refills nor ends. A triple trainer with reserves must refill every KO'd slot.

import { globalScene } from "#app/global-scene";
import { AbilityId } from "#enums/ability-id";
import { BattleType } from "#enums/battle-type";
import { MoveId } from "#enums/move-id";
import { SpeciesId } from "#enums/species-id";
import { TrainerType } from "#enums/trainer-type";
import { GameManager } from "#test/framework/game-manager";
import { getPokemonSpecies } from "#utils/pokemon-utils";
import Phaser from "phaser";
import { beforeAll, beforeEach, describe, expect, it } from "vitest";

describe("triple trainer battle: KO'd foes are refilled from the bench", () => {
  let phaserGame: Phaser.Game;
  let game: GameManager;

  beforeAll(() => {
    phaserGame = new Phaser.Game({ type: Phaser.HEADLESS });
  });
  beforeEach(() => {
    game = new GameManager(phaserGame);
    game.override
      .battleType(BattleType.TRAINER)
      .randomTrainer({ trainerType: TrainerType.ACE_TRAINER })
      .battleStyle("triple")
      .criticalHits(false)
      .startingLevel(100)
      .enemyLevel(50)
      .enemySpecies(SpeciesId.MAGIKARP)
      .enemyAbility(AbilityId.BALL_FETCH)
      .enemyMoveset(MoveId.HARDEN)
      .moveset([MoveId.TACKLE]);
  });

  it("refills all three slots after the whole front line is KO'd in one turn", async () => {
    await game.classicMode.startBattle(SpeciesId.SNORLAX, SpeciesId.SNORLAX, SpeciesId.SNORLAX);
    const battle = globalScene.currentBattle;
    const field = globalScene.getEnemyField();
    expect(field).toHaveLength(3);

    battle.enemyParty.length = 3;
    for (const species of [SpeciesId.SHUCKLE, SpeciesId.MAGIKARP, SpeciesId.CATERPIE]) {
      battle.enemyParty.push(globalScene.addEnemyPokemon(getPokemonSpecies(species), 50, field[0].trainerSlot));
    }
    const frontIds = field.map(p => p.id);
    for (const p of field) {
      p.hp = 1;
    }

    game.move.select(MoveId.TACKLE, 0, field[0].getBattlerIndex());
    game.move.select(MoveId.TACKLE, 1, field[1].getBattlerIndex());
    game.move.select(MoveId.TACKLE, 2, field[2].getBattlerIndex());
    await game.toNextTurn();

    const after = globalScene.getEnemyField();
    expect(after).toHaveLength(3);
    for (const p of after) {
      expect(frontIds).not.toContain(p.id);
      expect(p.isFainted()).toBe(false);
    }
  }, 60000);
});
