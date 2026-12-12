/*
 * SPDX-FileCopyrightText: 2024-2026 Pagefault Games
 *
 * SPDX-License-Identifier: AGPL-3.0-only
 */

// A Hivemind Wispywaspy foe (Locust Swarm) killed by end-of-turn damage must faint like any other
// foe: its sprite leaves the field and the other foe stays untouched. Reported as a 0 HP foe with
// an FNT badge left standing on the field.

import Overrides from "#app/overrides";
import type { AbilityId } from "#enums/ability-id";
import { BattleType } from "#enums/battle-type";
import { ErAbilityId } from "#enums/er-ability-id";
import { MoveId } from "#enums/move-id";
import { SpeciesId } from "#enums/species-id";
import { StatusEffect } from "#enums/status-effect";
import { TrainerType } from "#enums/trainer-type";
import { GameManager } from "#test/framework/game-manager";
import { getPokemonSpecies } from "#utils/pokemon-utils";
import Phaser from "phaser";
import { beforeAll, beforeEach, describe, expect, it, vi } from "vitest";

const WISPYWASPY_ID = 10065 as SpeciesId;

describe("Hivemind Wispywaspy foe fainting at turn end", () => {
  let phaserGame: Phaser.Game;
  let game: GameManager;

  beforeAll(() => {
    phaserGame = new Phaser.Game({ type: Phaser.HEADLESS });
  });

  beforeEach(() => {
    game = new GameManager(phaserGame);
    // The override helper cannot name an ER-custom species id, so set the override directly.
    vi.spyOn(Overrides, "ENEMY_SPECIES_OVERRIDE", "get").mockReturnValue(WISPYWASPY_ID);
    game.override
      .battleStyle("double")
      .criticalHits(false)
      .startingLevel(100)
      .enemyLevel(50)
      .enemyAbility(ErAbilityId.LOCUST_SWARM as unknown as AbilityId)
      .enemyMoveset(MoveId.SPLASH)
      .moveset([MoveId.SPLASH]);
  });

  it("poison at turn end KOs the Hivemind foe and it leaves the field", async () => {
    await game.classicMode.startBattle(SpeciesId.MAGIKARP, SpeciesId.FEEBAS);
    const [foeA, foeB] = game.scene.getEnemyField();
    expect(foeA.getFormKey()).toBe("hivemind");
    foeA.hp = 1;
    foeA.doSetStatus(StatusEffect.TOXIC);

    game.move.select(MoveId.SPLASH, 0);
    game.move.select(MoveId.SPLASH, 1);
    await game.toEndOfTurn();

    expect(foeA.hp).toBe(0);
    expect(foeA.isFainted()).toBe(true);
    expect(foeA.isOnField()).toBe(false);
    expect(foeB.isOnField()).toBe(true);
  });

  it("in a trainer double, the slot is refilled and the dead Hivemind foe is gone from the field", async () => {
    game.override.battleType(BattleType.TRAINER).randomTrainer({ trainerType: TrainerType.ACE_TRAINER });
    await game.classicMode.startBattle(SpeciesId.MAGIKARP, SpeciesId.FEEBAS);
    const battle = game.scene.currentBattle;
    const field = game.scene.getEnemyField();
    battle.enemyParty.length = 2;
    battle.enemyParty.push(game.scene.addEnemyPokemon(getPokemonSpecies(SpeciesId.SHUCKLE), 50, field[0].trainerSlot));
    battle.enemyParty.push(game.scene.addEnemyPokemon(getPokemonSpecies(SpeciesId.SHUCKLE), 50, field[1].trainerSlot));
    const [foeA, foeB] = field;
    game.move.select(MoveId.SPLASH, 0);
    game.move.select(MoveId.SPLASH, 1);
    // Poison it only after the AI has picked its commands, so it cannot switch the weak mon out first.
    await game.phaseInterceptor.to("TurnStartPhase");
    foeA.hp = 1;
    foeA.doSetStatus(StatusEffect.TOXIC);
    await game.phaseInterceptor.to("TurnInitPhase");

    expect(foeA.isFainted()).toBe(true);
    expect(foeA.isOnField()).toBe(false);
    expect(foeB.isOnField()).toBe(true);
    const afterField = game.scene.getEnemyField();
    expect(afterField).toHaveLength(2);
    for (const p of afterField) {
      expect(p.isFainted()).toBe(false);
    }
  });
});
