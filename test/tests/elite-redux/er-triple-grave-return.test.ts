/*
 * SPDX-FileCopyrightText: 2024-2026 Pagefault Games
 *
 * SPDX-License-Identifier: AGPL-3.0-only
 */

// Report (LordEggcelency, Endless ghost triple): after the Grave Return rift revived the first KO'd foe, a
// second KO'd foe stayed on the field at 0 HP, a slot was refilled twice and another stayed empty. The
// revive moved the foe to the back of the party, which shifted every other foe's field slot mid-turn.

import { globalScene } from "#app/global-scene";
import type { ErEndlessSaveData } from "#data/elite-redux/er-endless-continuation";
import { resetErEndlessContinuation, restoreErEndlessContinuation } from "#data/elite-redux/er-endless-continuation";
import { isErGraveReturnFoe, prepareErEndlessBattleRuntime } from "#data/elite-redux/er-endless-rift-runtime";
import { AbilityId } from "#enums/ability-id";
import { BattleType } from "#enums/battle-type";
import { MoveId } from "#enums/move-id";
import { SpeciesId } from "#enums/species-id";
import { Stat } from "#enums/stat";
import { TrainerType } from "#enums/trainer-type";
import { GameManager } from "#test/framework/game-manager";
import { getPokemonSpecies } from "#utils/pokemon-utils";
import Phaser from "phaser";
import { afterEach, beforeAll, beforeEach, describe, expect, it } from "vitest";

describe("triple trainer battle: Grave Return keeps the other foes in their slots", () => {
  let phaserGame: Phaser.Game;
  let game: GameManager;

  beforeAll(() => {
    phaserGame = new Phaser.Game({ type: Phaser.HEADLESS });
  });
  afterEach(() => {
    resetErEndlessContinuation();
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

  async function koFrontLine(benchSpecies: SpeciesId[]) {
    await game.classicMode.startBattle(SpeciesId.SNORLAX, SpeciesId.SNORLAX, SpeciesId.SNORLAX);
    const battle = globalScene.currentBattle;
    const field = globalScene.getEnemyField();
    expect(field).toHaveLength(3);
    battle.enemyParty.length = 3;
    const bench = benchSpecies.map(species =>
      globalScene.addEnemyPokemon(getPokemonSpecies(species), 50, field[0].trainerSlot),
    );
    battle.enemyParty.push(...bench);
    for (const p of field) {
      p.hp = 1;
    }
    // Arm Grave Return the way a ghost wave with that rift does (no other rifts active).
    restoreErEndlessContinuation({ version: 1, enteredAtWave: 1, seed: "grave" } as ErEndlessSaveData);
    prepareErEndlessBattleRuntime()!.graveReturnAvailable = true;
    game.move.select(MoveId.TACKLE, 0, field[0].getBattlerIndex());
    game.move.select(MoveId.TACKLE, 1, field[1].getBattlerIndex());
    game.move.select(MoveId.TACKLE, 2, field[2].getBattlerIndex());
    await game.toNextTurn();
    return { front: field, bench };
  }

  it("refills every slot once and leaves no fainted foe on the field", async () => {
    const { front, bench } = await koFrontLine([SpeciesId.SHUCKLE, SpeciesId.CATERPIE]);
    const revived = front.find(p => !p.isFainted());
    expect(revived).toBeDefined();
    expect(revived!.isBoss()).toBe(true);

    const after = globalScene.getEnemyField();
    expect(after).toHaveLength(3);
    for (const p of after) {
      expect(p.isOnField()).toBe(true);
      expect(p.isFainted()).toBe(false);
    }
    // The two bench members plus the revived foe fill the three slots.
    expect(after.map(p => p.id).sort()).toEqual([revived!.id, ...bench.map(p => p.id)].sort());
    // Fainted foes stay off the field.
    for (const p of front) {
      if (p !== revived) {
        expect(p.isOnField()).toBe(false);
      }
    }
  }, 60000);

  it("with no bench left, the revived foe comes back in its own slot", async () => {
    const { front } = await koFrontLine([]);
    const revived = front.find(p => !p.isFainted());
    expect(revived).toBeDefined();
    expect(revived!.isOnField()).toBe(true);
    for (const p of globalScene.getEnemyField()) {
      expect(p.isOnField() ? !p.isFainted() : p.isFainted()).toBe(true);
    }
  }, 60000);

  it("with one bench member taken by a faster slot first, the revived foe still comes back (no soft-lock)", async () => {
    await game.classicMode.startBattle(SpeciesId.SNORLAX, SpeciesId.SNORLAX, SpeciesId.SNORLAX);
    const battle = globalScene.currentBattle;
    const field = globalScene.getEnemyField();
    battle.enemyParty.length = 3;
    battle.enemyParty.push(globalScene.addEnemyPokemon(getPokemonSpecies(SpeciesId.CATERPIE), 50, field[0].trainerSlot));
    for (const p of field) {
      p.hp = 1;
    }
    // Player 0 moves first and KOs foe 0, which takes Grave Return; foe 0 is the slowest foe, so the other
    // slots' replacements run first and use up the bench.
    const players = globalScene.getPlayerField();
    players[0].stats[Stat.SPD] = 999;
    players[1].stats[Stat.SPD] = 500;
    players[2].stats[Stat.SPD] = 400;
    field[0].stats[Stat.SPD] = 1;
    field[1].stats[Stat.SPD] = 300;
    field[2].stats[Stat.SPD] = 200;
    // Keep the foes from choosing to switch at command time, so all three stay in to be KO'd.
    const trainer = battle.trainer!;
    const scores = trainer.getPartyMemberMatchupScores.bind(trainer);
    trainer.getPartyMemberMatchupScores = (...args) =>
      globalScene.phaseManager.getCurrentPhase()?.phaseName === "EnemyCommandPhase" ? [] : scores(...args);
    restoreErEndlessContinuation({ version: 1, enteredAtWave: 1, seed: "grave" } as ErEndlessSaveData);
    prepareErEndlessBattleRuntime()!.graveReturnAvailable = true;
    game.move.select(MoveId.TACKLE, 0, field[0].getBattlerIndex());
    game.move.select(MoveId.TACKLE, 1, field[1].getBattlerIndex());
    game.move.select(MoveId.TACKLE, 2, field[2].getBattlerIndex());
    await game.toNextTurn();

    const revived = globalScene.getEnemyParty().find(p => isErGraveReturnFoe(p));
    expect(revived).toBeDefined();
    expect(revived!.isFainted()).toBe(false);
    expect(revived!.isOnField()).toBe(true);
    for (const p of globalScene.getEnemyParty()) {
      expect(p.isOnField() || p.isFainted()).toBe(true);
    }
  }, 60000);

  it("with no bench, a foe that U-turns after the revive does not strand anyone off the field", async () => {
    game.override.moveset([MoveId.TACKLE, MoveId.SPLASH]).enemyMoveset(MoveId.U_TURN);
    await game.classicMode.startBattle(SpeciesId.SNORLAX, SpeciesId.SNORLAX, SpeciesId.SNORLAX);
    const battle = globalScene.currentBattle;
    const field = globalScene.getEnemyField();
    battle.enemyParty.length = 3;
    field[0].hp = 1;
    // Player 0 KOs foe 0 before any foe moves; the other foes then U-turn with only the revived foe to swap with.
    globalScene.getPlayerField()[0].stats[Stat.SPD] = 999;
    for (const p of field) {
      p.stats[Stat.SPD] = 1;
    }
    restoreErEndlessContinuation({ version: 1, enteredAtWave: 1, seed: "grave" } as ErEndlessSaveData);
    prepareErEndlessBattleRuntime()!.graveReturnAvailable = true;
    game.move.select(MoveId.TACKLE, 0, field[0].getBattlerIndex());
    game.move.select(MoveId.SPLASH, 1);
    game.move.select(MoveId.SPLASH, 2);
    await game.toNextTurn();

    const party = globalScene.getEnemyParty();
    expect(party.some(p => isErGraveReturnFoe(p))).toBe(true);
    for (const p of party) {
      expect(p.isOnField() || p.isFainted()).toBe(true);
    }
  }, 60000);
});
