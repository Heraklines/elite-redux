/*
 * SPDX-FileCopyrightText: 2024-2026 Pagefault Games
 *
 * SPDX-License-Identifier: AGPL-3.0-only
 */

// Tester report: a PLAYER Primal Mew's Shattered Psyche fuses two foes; once the fused foe is
// knocked out, the absorbed one "just stays there immortal". (An enemy holder works.)

import { globalScene } from "#app/global-scene";
import { ER_SHATTERED_PSYCHE_ABILITY_ID } from "#data/elite-redux/abilities/shattered-psyche";
import { AbilityId } from "#enums/ability-id";
import { BattleType } from "#enums/battle-type";
import { MoveId } from "#enums/move-id";
import { SpeciesId } from "#enums/species-id";
import { TrainerType } from "#enums/trainer-type";
import { GameManager } from "#test/framework/game-manager";
import { getPokemonSpecies } from "#utils/pokemon-utils";
import Phaser from "phaser";
import { beforeAll, beforeEach, describe, expect, it } from "vitest";

const RUN = process.env.ER_SCENARIO === "1";
const SHATTERED = ER_SHATTERED_PSYCHE_ABILITY_ID as AbilityId;

describe.skipIf(!RUN)("ER Shattered Psyche: knocking out the fused foe", () => {
  let phaserGame: Phaser.Game;
  let game: GameManager;

  beforeAll(() => {
    phaserGame = new Phaser.Game({ type: Phaser.HEADLESS });
  });

  beforeEach(() => {
    game = new GameManager(phaserGame);
    game.override
      .criticalHits(false)
      .startingWave(2)
      .startingLevel(100)
      .enemyLevel(100)
      .ability(SHATTERED)
      .enemyAbility(AbilityId.BALL_FETCH)
      .enemyMoveset(MoveId.SPLASH)
      .enemySpecies(SpeciesId.SNORLAX)
      .battleStyle("double")
      .moveset([MoveId.SPLASH, MoveId.TACKLE]);
  });

  /** Turn 1 fuses the foes; turn 2 knocks the fused foe out. Returns [fused, absorbed]. */
  async function fuseThenKo() {
    game.scene.getPlayerField()[1].summonData.ability = AbilityId.BALL_FETCH; // one holder only
    const [e0, e1] = game.scene.getEnemyField();
    game.move.select(MoveId.SPLASH, 0);
    game.move.select(MoveId.SPLASH, 1);
    await game.toNextTurn();
    const fused = [e0, e1].find(e => e.isActive(true))!;
    const absorbed = fused === e0 ? e1 : e0;

    fused.hp = 1;
    game.move.select(MoveId.TACKLE, 0, fused.getBattlerIndex());
    game.move.select(MoveId.SPLASH, 1);
    return { fused, absorbed };
  }

  it("wild double: the battle ends and the absorbed foe is not left alive at 0 HP", async () => {
    game.override.battleType(BattleType.WILD);
    await game.classicMode.startBattle(SpeciesId.MEW, SpeciesId.SNORLAX);
    const { fused, absorbed } = await fuseThenKo();

    await game.phaseInterceptor.to("BattleEndPhase");

    expect(fused.isFainted()).toBe(true);
    expect(absorbed.isOnField() && !absorbed.isFainted(), "absorbed foe left standing").toBe(false);
  }, 60000);

  it("wild double: Roaring out a 1 HP fusion brings the absorbed foe back alive, with no battle end", async () => {
    game.override.battleType(BattleType.WILD).moveset([MoveId.PROTECT, MoveId.ROAR]);
    await game.classicMode.startBattle(SpeciesId.MEW, SpeciesId.SNORLAX);
    game.scene.getPlayerField()[1].summonData.ability = AbilityId.BALL_FETCH;
    const [e0, e1] = game.scene.getEnemyField();
    game.move.select(MoveId.PROTECT, 0);
    game.move.select(MoveId.PROTECT, 1);
    await game.toNextTurn();
    const fused = [e0, e1].find(e => e.isActive(true))!;
    const absorbed = fused === e0 ? e1 : e0;
    fused.hp = 1;
    const pm = globalScene.phaseManager;
    const pushNew = pm.pushNew.bind(pm);
    let battleEnds = 0;
    pm.pushNew = ((name: string, ...args: unknown[]) => {
      if (name === "BattleEndPhase") {
        battleEnds++;
      }
      return (pushNew as (...a: unknown[]) => unknown)(name, ...args);
    }) as typeof pm.pushNew;

    game.move.select(MoveId.ROAR, 0, fused.getBattlerIndex());
    game.move.select(MoveId.PROTECT, 1);
    await game.toNextTurn();

    // Before: the absorbed half got 0 HP, fainted out of nowhere, and the battle ended twice.
    expect(battleEnds, "no battle-end tail").toBe(0);
    expect(absorbed.hp, "the absorbed half keeps at least 1 HP").toBeGreaterThan(0);
    expect(absorbed.isOnField(), "it is back on its seat").toBe(true);
  }, 60000);

  it("trainer double: no foe is left standing at 0 HP and the battle goes on", async () => {
    game.override.battleType(BattleType.TRAINER).randomTrainer({ trainerType: TrainerType.ACE_TRAINER });
    await game.classicMode.startBattle(SpeciesId.MEW, SpeciesId.SNORLAX);
    game.scene.currentBattle.enemyParty.length = 2;
    const reserve = globalScene.addEnemyPokemon(
      getPokemonSpecies(SpeciesId.MUNCHLAX),
      100,
      game.scene.getEnemyField()[0].trainerSlot,
    );
    game.scene.currentBattle.enemyParty.push(reserve);
    await fuseThenKo();

    // The AI may switch the 1 HP fusion out instead; either way the un-fuse must not leave a 0 HP foe on the field.
    await game.toNextTurn();

    const enemies = game.scene.getEnemyField();
    expect(enemies.filter(e => e.isOnField() && e.isFainted()), "foes standing at 0 HP").toHaveLength(0);
    expect(game.scene.getEnemyField(true).length, "a live foe is on the field").toBeGreaterThan(0);
    expect(game.scene.currentBattle.turn).toBe(3);
  }, 60000);
});
