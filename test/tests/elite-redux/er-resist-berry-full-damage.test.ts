/*
 * SPDX-FileCopyrightText: 2024-2026 Pagefault Games
 *
 * SPDX-License-Identifier: AGPL-3.0-only
 */

// Full damage-path check for the resist berries: a Chople berry on a 4x weak
// Rock/Dark mon must cut a real Body Press to exactly half, not a quarter.

import { globalScene } from "#app/global-scene";
import { allMoves } from "#data/data-lists";
import { type ErResistBerryModifier, erResistBerryModifierType } from "#data/elite-redux/er-resist-berries";
import { AbilityId } from "#enums/ability-id";
import { BattlerIndex } from "#enums/battler-index";
import { MoveId } from "#enums/move-id";
import { PokemonType } from "#enums/pokemon-type";
import { SpeciesId } from "#enums/species-id";
import { GameManager } from "#test/framework/game-manager";
import Phaser from "phaser";
import { beforeAll, beforeEach, describe, expect, it } from "vitest";

describe("ER resist berry in the full damage path", () => {
  let phaserGame: Phaser.Game;
  let game: GameManager;

  beforeAll(() => {
    phaserGame = new Phaser.Game({ type: Phaser.HEADLESS });
  });
  beforeEach(() => {
    game = new GameManager(phaserGame);
    game.override
      .battleStyle("single")
      .startingWave(141)
      .disableTrainerWaves()
      .enemySpecies(SpeciesId.TYRANITAR)
      .enemyAbility(AbilityId.BALL_FETCH)
      .enemyMoveset(MoveId.SPLASH)
      .startingLevel(100)
      .enemyLevel(100)
      .criticalHits(false)
      .moveset([MoveId.BODY_PRESS]);
  });

  it("Chople halves a 4x Body Press once (simulated and real hit)", async () => {
    await game.classicMode.startBattle(SpeciesId.TORTERRA);
    const source = game.field.getPlayerPokemon();
    const target = game.field.getEnemyPokemon();
    const move = allMoves[MoveId.BODY_PRESS];
    const calc = () => target.getAttackDamage({ source, move, simulated: true, forcedRandomMultiplier: 1 }).damage;

    const plain = calc();
    const mod = erResistBerryModifierType(PokemonType.FIGHTING).newModifier(target) as ErResistBerryModifier;
    void globalScene.addEnemyModifier(mod, true, true);
    const withBerry = calc();
    expect(withBerry / plain).toBeCloseTo(0.5, 1);

    const hpBefore = target.hp;
    game.move.select(MoveId.BODY_PRESS);
    game.setTurnOrder([BattlerIndex.PLAYER, BattlerIndex.ENEMY]); // keep the foe's turn from shifting Defense first
    await game.phaseInterceptor.to("BerryPhase", false);
    // Rolls run 85-100% of the forced-1.0 figure; a second halving would land near 25%.
    const dealt = hpBefore - target.hp;
    expect(dealt / plain).toBeGreaterThan(0.4);
    expect(dealt / plain).toBeLessThanOrEqual(0.5);
  });
});
