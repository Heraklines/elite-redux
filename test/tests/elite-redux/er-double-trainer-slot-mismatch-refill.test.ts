/*
 * SPDX-FileCopyrightText: 2024-2026 Pagefault Games
 *
 * SPDX-License-Identifier: AGPL-3.0-only
 */

// Reports: the last foes of a double trainer battle faint, the enemy field stays empty while the
// trainer still has Pokemon on the bench, and the battle neither refills nor ends. The refill is
// slot-gated per foe; when the bench only holds the "other" slot, the whole field must still refill.

import { globalScene } from "#app/global-scene";
import { AbilityId } from "#enums/ability-id";
import { BattleType } from "#enums/battle-type";
import { MoveId } from "#enums/move-id";
import { SpeciesId } from "#enums/species-id";
import { TrainerSlot } from "#enums/trainer-slot";
import { TrainerType } from "#enums/trainer-type";
import { TrainerVariant } from "#enums/trainer-variant";
import { GameManager } from "#test/framework/game-manager";
import { getPokemonSpecies } from "#utils/pokemon-utils";
import Phaser from "phaser";
import { beforeAll, beforeEach, describe, expect, it } from "vitest";

describe("double trainer battle: an empty field is refilled from a bench of the other slot", () => {
  let phaserGame: Phaser.Game;
  let game: GameManager;

  beforeAll(() => {
    phaserGame = new Phaser.Game({ type: Phaser.HEADLESS });
  });
  beforeEach(() => {
    game = new GameManager(phaserGame);
    game.override
      .battleType(BattleType.TRAINER)
      .randomTrainer({ trainerType: TrainerType.ACE_TRAINER, trainerVariant: TrainerVariant.DOUBLE })
      .battleStyle("double")
      .criticalHits(false)
      .startingLevel(100)
      .enemyLevel(50)
      .enemySpecies(SpeciesId.MAGIKARP)
      .enemyAbility(AbilityId.BALL_FETCH)
      .enemyMoveset(MoveId.HARDEN)
      .moveset([MoveId.TACKLE]);
  });

  it("never leaves the field empty while the bench is alive", async () => {
    await game.classicMode.startBattle(SpeciesId.SNORLAX, SpeciesId.SNORLAX);
    const battle = globalScene.currentBattle;
    const field = globalScene.getEnemyField();
    expect(field).toHaveLength(2);

    battle.enemyParty.length = 2;
    for (const f of field) {
      f.trainerSlot = TrainerSlot.TRAINER_PARTNER;
      f.hp = 1;
    }
    for (const species of [SpeciesId.SHUCKLE, SpeciesId.MAGIKARP]) {
      battle.enemyParty.push(globalScene.addEnemyPokemon(getPokemonSpecies(species), 50, TrainerSlot.TRAINER));
    }
    const frontIds = field.map(p => p.id);

    game.move.select(MoveId.TACKLE, 0, field[0].getBattlerIndex());
    game.move.select(MoveId.TACKLE, 1, field[1].getBattlerIndex());
    await game.toNextTurn();

    // The battle must not be left on an empty enemy field while the bench is alive.
    const living = globalScene.getEnemyField().filter(p => p.isActive() && !frontIds.includes(p.id));
    expect(living.length).toBeGreaterThan(0);
  }, 60000);
});
