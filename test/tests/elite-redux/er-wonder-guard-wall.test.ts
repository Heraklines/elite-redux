/*
 * SPDX-FileCopyrightText: 2024-2026 Pagefault Games
 * SPDX-License-Identifier: AGPL-3.0-only
 */

// A Wonder Guard enemy must never spawn when nothing in the player's party can hit it
// super effectively: trainer fights can't be fled, so that would end the run.

import Overrides from "#app/overrides";
import { isWonderGuardWall, replaceWonderGuardWall } from "#data/elite-redux/wonder-guard-wall";
import { AbilityId } from "#enums/ability-id";
import { MoveId } from "#enums/move-id";
import { SpeciesId } from "#enums/species-id";
import { TrainerSlot } from "#enums/trainer-slot";
import { GameManager } from "#test/framework/game-manager";
import { getPokemonSpecies } from "#utils/pokemon-utils";
import Phaser from "phaser";
import { beforeAll, beforeEach, describe, expect, it, vi } from "vitest";

describe("ER Wonder Guard — never spawn an unbeatable wall", () => {
  let phaserGame: Phaser.Game;
  let game: GameManager;

  beforeAll(() => {
    phaserGame = new Phaser.Game({ type: Phaser.HEADLESS });
  });

  beforeEach(() => {
    game = new GameManager(phaserGame);
    game.override
      .battleStyle("single")
      .ability(AbilityId.BALL_FETCH)
      .enemySpecies(SpeciesId.MAGIKARP)
      .enemyAbility(AbilityId.WONDER_GUARD)
      .enemyMoveset(MoveId.SPLASH);
  });

  // The test harness forces every enemy to the override species; lift it once the battle is up.
  const shedinja = () => {
    vi.spyOn(Overrides, "ENEMY_SPECIES_OVERRIDE", "get").mockReturnValue(null);
    return makeShedinja();
  };
  const makeShedinja = () => game.scene.addEnemyPokemon(getPokemonSpecies(SpeciesId.SHEDINJA), 5, TrainerSlot.TRAINER);

  it("swaps a Shedinja out when the party has nothing super effective", async () => {
    await game.classicMode.startBattle(SpeciesId.MAGIKARP);
    game.move.changeMoveset(game.field.getPlayerPokemon(), [MoveId.STRUGGLE_BUG, MoveId.SPLASH]);
    const wall = shedinja();
    expect(isWonderGuardWall(wall)).toBe(true);

    const excludedSeen: number[][] = [];
    const result = replaceWonderGuardWall(wall, excluded => {
      excludedSeen.push([...excluded]);
      return getPokemonSpecies(SpeciesId.CHIKORITA);
    });
    expect(result.species.speciesId).toBe(SpeciesId.CHIKORITA);
    expect(result.level).toBe(5);
    expect(result.trainerSlot).toBe(TrainerSlot.TRAINER);
    expect(excludedSeen).toEqual([[SpeciesId.SHEDINJA]]);
  });

  it("keeps the Shedinja when the party has a super-effective move", async () => {
    await game.classicMode.startBattle(SpeciesId.MAGIKARP);
    game.move.changeMoveset(game.field.getPlayerPokemon(), [MoveId.STRUGGLE_BUG, MoveId.EMBER]);
    const enemy = shedinja();
    expect(isWonderGuardWall(enemy)).toBe(false);
    expect(replaceWonderGuardWall(enemy, () => getPokemonSpecies(SpeciesId.CHIKORITA))).toBe(enemy);
  });
});
