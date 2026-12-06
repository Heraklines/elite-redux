/*
 * SPDX-FileCopyrightText: 2024-2026 Pagefault Games
 * SPDX-License-Identifier: AGPL-3.0-only
 */

// Protean/Libero must only fire when the holder uses a move itself, not when an
// ability casts one for it (Soothing Aroma's on-entry Heal Bell is Normal-type).

import { scriptedPokemonMove } from "#data/elite-redux/archetypes/scripted-move-util";
import { AbilityId } from "#enums/ability-id";
import { MoveId } from "#enums/move-id";
import { MoveUseMode } from "#enums/move-use-mode";
import { PokemonType } from "#enums/pokemon-type";
import { SpeciesId } from "#enums/species-id";
import { GameManager } from "#test/framework/game-manager";
import Phaser from "phaser";
import { beforeAll, beforeEach, describe, expect, it } from "vitest";

describe("ER Protean — ignores ability-scripted moves", () => {
  let phaserGame: Phaser.Game;
  let game: GameManager;

  beforeAll(() => {
    phaserGame = new Phaser.Game({ type: Phaser.HEADLESS });
  });

  beforeEach(() => {
    game = new GameManager(phaserGame);
    game.override
      .ability(AbilityId.PROTEAN)
      .battleStyle("single")
      .enemySpecies(SpeciesId.MAGIKARP)
      .enemyAbility(AbilityId.BALL_FETCH)
      .enemyMoveset(MoveId.SPLASH);
  });

  it("a scripted Heal Bell leaves the holder's type alone, a chosen Heal Bell changes it", async () => {
    await game.classicMode.startBattle([SpeciesId.SPRIGATITO]);
    const player = game.field.getPlayerPokemon();
    // Struggle never triggers Protean, so only the scripted cast could change the type.
    const types = player.getTypes();

    game.scene.phaseManager.unshiftNew(
      "MovePhase",
      player,
      [player.getBattlerIndex()],
      scriptedPokemonMove(MoveId.HEAL_BELL),
      MoveUseMode.INDIRECT,
    );
    game.move.use(MoveId.STRUGGLE);
    await game.toEndOfTurn();
    expect(player.getMoveHistory().some(m => m.move === MoveId.HEAL_BELL)).toBe(true);
    expect(player.getTypes()).toEqual(types);

    game.move.use(MoveId.HEAL_BELL);
    await game.toEndOfTurn();
    expect(player.getTypes()).toEqual([PokemonType.NORMAL]);
  });
});
