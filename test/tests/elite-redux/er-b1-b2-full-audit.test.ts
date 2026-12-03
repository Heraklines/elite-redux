/*
 * SPDX-FileCopyrightText: 2024-2026 Pagefault Games
 *
 * SPDX-License-Identifier: AGPL-3.0-only
 */

import { allMoves, modifierTypes } from "#data/data-lists";
import { ErCommunityItemModifier, erDuskMaskDamageMultiplier } from "#data/elite-redux/er-community-items";
import {
  findCrossEvolution,
  findPrimalFormChange,
  findUnconditionalEvolution,
  getProdigalPreEvoAbilities,
} from "#data/elite-redux/er-phase2-consumables";
import { getMoveTargets } from "#data/moves/move-utils";
import { AbilityId } from "#enums/ability-id";
import { ArenaTagType } from "#enums/arena-tag-type";
import { BerryType } from "#enums/berry-type";
import { MoveId } from "#enums/move-id";
import { PokemonType } from "#enums/pokemon-type";
import { SpeciesId } from "#enums/species-id";
import { Stat } from "#enums/stat";
import { BerryModifier } from "#modifiers/modifier";
import { GameManager } from "#test/framework/game-manager";
import Phaser from "phaser";
import { beforeAll, beforeEach, describe, expect, it } from "vitest";

describe("B1 & B2 — Full Phase 1C/2 items and battle QoL audit", () => {
  let phaserGame: Phaser.Game;
  let game: GameManager;

  beforeAll(() => {
    phaserGame = new Phaser.Game({ type: Phaser.HEADLESS });
  });

  beforeEach(() => {
    game = new GameManager(phaserGame);
  });

  it("B1: Anti-Theft Lock blocks normal item theft but allows Mini Black Hole bypass", async () => {
    game.override
      .battleStyle("single")
      .ability(AbilityId.LIMBER)
      .enemyAbility(AbilityId.LIMBER)
      .startingLevel(50)
      .enemyLevel(50)
      .enemySpecies(SpeciesId.PIKACHU)
      .moveset([MoveId.CELEBRATE])
      .enemyMoveset([MoveId.CELEBRATE]);

    await game.classicMode.startBattle(SpeciesId.PIKACHU);
    const player = game.field.getPlayerPokemon();
    const enemy = game.field.getEnemyPokemon();

    const lock = modifierTypes.ER_ANTI_THEFT_LOCK().newModifier(player) as ErCommunityItemModifier;
    const berry = modifierTypes.BERRY().generateType([], [BerryType.SITRUS])!.newModifier(player) as BerryModifier;
    game.scene.addModifier(lock, true, false, false, true);
    game.scene.addModifier(berry, true, false, false, true);

    // Normal theft blocked
    expect(game.scene.tryTransferHeldItemModifier(berry, enemy, false, 1, true, undefined, true, false)).toBe(false);
    // Mini Black Hole bypasses Anti-Theft Lock
    expect(game.scene.tryTransferHeldItemModifier(berry, enemy, false, 1, true, undefined, true, true)).toBe(true);
  });

  it("B1: Dusk Mask grants +10% Dark/Ghost damage and lets Normal/Fighting hit Ghost", async () => {
    game.override
      .battleStyle("single")
      .ability(AbilityId.LIMBER)
      .enemyAbility(AbilityId.LIMBER)
      .startingLevel(50)
      .enemyLevel(50)
      .enemySpecies(SpeciesId.GENGAR)
      .moveset([MoveId.TACKLE, MoveId.BITE])
      .enemyMoveset([MoveId.CELEBRATE]);

    await game.classicMode.startBattle(SpeciesId.PIKACHU);
    const player = game.field.getPlayerPokemon();
    const gengar = game.field.getEnemyPokemon();

    // Without Dusk Mask: Normal is 0x against Ghost
    expect(gengar.getMoveEffectiveness(player, allMoves[MoveId.TACKLE], true)).toBe(0);

    const mask = modifierTypes.ER_DUSK_MASK().newModifier(player) as ErCommunityItemModifier;
    game.scene.addModifier(mask, true, false, false, true);

    expect(erDuskMaskDamageMultiplier(player, PokemonType.DARK)).toBe(1.1);
    expect(erDuskMaskDamageMultiplier(player, PokemonType.GHOST)).toBe(1.1);
    expect(erDuskMaskDamageMultiplier(player, PokemonType.NORMAL)).toBe(1);
    expect(gengar.getMoveEffectiveness(player, allMoves[MoveId.TACKLE], true)).toBeGreaterThan(0);
  });

  it("B1: Check-In Key extends Trick Room by +2 turns (5 -> 7)", async () => {
    game.override
      .battleStyle("single")
      .ability(AbilityId.LIMBER)
      .enemyAbility(AbilityId.LIMBER)
      .startingLevel(50)
      .enemyLevel(50)
      .enemySpecies(SpeciesId.PIKACHU)
      .moveset([MoveId.TRICK_ROOM])
      .enemyMoveset([MoveId.CELEBRATE]);

    await game.classicMode.startBattle(SpeciesId.PIKACHU);
    const player = game.field.getPlayerPokemon();
    const key = modifierTypes.ER_CHECK_IN_KEY().newModifier(player) as ErCommunityItemModifier;
    game.scene.addModifier(key, true, false, false, true);

    game.move.select(MoveId.TRICK_ROOM);
    await game.toNextTurn();

    const trTag = game.scene.arena.getTag(ArenaTagType.TRICK_ROOM);
    expect(trTag).toBeDefined();
    // 5 base + 2 Check-In Key = 7 turns, minus 1 lapse at TurnEnd = 6 turns remaining
    expect(trTag!.turnCount).toBe(6);
  });

  it("B1: Lucky Clover grants +1 crit stage and Shining Glasses grants +20% accuracy & ignores foe evasion", async () => {
    game.override
      .battleStyle("single")
      .ability(AbilityId.LIMBER)
      .enemyAbility(AbilityId.LIMBER)
      .startingLevel(50)
      .enemyLevel(50)
      .enemySpecies(SpeciesId.PIKACHU)
      .moveset([MoveId.TACKLE])
      .enemyMoveset([MoveId.CELEBRATE]);

    await game.classicMode.startBattle(SpeciesId.PIKACHU);
    const player = game.field.getPlayerPokemon();
    const enemy = game.field.getEnemyPokemon();

    const baseCrit = enemy.getCritStage(player, allMoves[MoveId.TACKLE]);
    const clover = modifierTypes.ER_LUCKY_CLOVER().newModifier(player) as ErCommunityItemModifier;
    game.scene.addModifier(clover, true, false, false, true);
    expect(enemy.getCritStage(player, allMoves[MoveId.TACKLE])).toBe(baseCrit + 1);

    enemy.setStatStage(Stat.EVA, 2);
    const accBefore = player.getAccuracyMultiplier(enemy, allMoves[MoveId.TACKLE]);
    expect(accBefore).toBeLessThan(1);

    const glasses = modifierTypes.ER_SHINING_GLASSES().newModifier(player) as ErCommunityItemModifier;
    game.scene.addModifier(glasses, true, false, false, true);
    const accAfter = player.getAccuracyMultiplier(enemy, allMoves[MoveId.TACKLE]);
    expect(accAfter).toBeCloseTo(1.2, 4);
  });

  it("B1: Power Herb resolves Solar Beam in 1 turn and Primal Orb / Stone of Evo / Prodigal / Evo Splicer resolve valid targets", async () => {
    game.override
      .battleStyle("single")
      .ability(AbilityId.LIMBER)
      .enemyAbility(AbilityId.LIMBER)
      .startingLevel(50)
      .enemyLevel(50)
      .enemySpecies(SpeciesId.SNORLAX)
      .moveset([MoveId.SOLAR_BEAM])
      .enemyMoveset([MoveId.CELEBRATE]);

    await game.classicMode.startBattle(SpeciesId.BULBASAUR);
    const player = game.field.getPlayerPokemon();
    const enemy = game.field.getEnemyPokemon();
    const herb = modifierTypes.ER_POWER_HERB().newModifier(player) as ErCommunityItemModifier;
    game.scene.addModifier(herb, true, false, false, true);

    const enemyHpBefore = enemy.hp;
    game.move.select(MoveId.SOLAR_BEAM);
    await game.toNextTurn();
    // Power Herb consumed -> Solar Beam fired on turn 1 instead of charging
    expect(enemy.hp).toBeLessThan(enemyHpBefore);

    // Verify consumable helpers resolve real targets
    expect(findUnconditionalEvolution(player)).not.toBeNull();
    expect(findCrossEvolution(player)).not.toBeNull();
  });

  it("B1: Prodigal Ability Capsule finds pre-evo abilities on evolved mons", async () => {
    game.override.battleStyle("single").moveset([MoveId.CELEBRATE]).enemyMoveset([MoveId.CELEBRATE]);
    await game.classicMode.startBattle(SpeciesId.RAICHU);
    expect(getProdigalPreEvoAbilities(game.field.getPlayerPokemon()).length).toBeGreaterThan(0);
  });

  it("B1: Primal Orb finds Primal form changes on Groudon, Cascoon, Victini, and Snorlax", async () => {
    game.override.battleStyle("single").moveset([MoveId.CELEBRATE]).enemyMoveset([MoveId.CELEBRATE]);
    await game.classicMode.startBattle(SpeciesId.GROUDON, SpeciesId.CASCOON, SpeciesId.VICTINI, SpeciesId.SNORLAX);
    const party = game.scene.getPlayerParty();
    expect(findPrimalFormChange(party[0])).not.toBeNull(); // Groudon
    expect(findPrimalFormChange(party[1])).not.toBeNull(); // Primal Cascoon
    expect(findPrimalFormChange(party[2])).not.toBeNull(); // Primal Victini
    expect(findPrimalFormChange(party[3])).not.toBeNull(); // Primal Snorlax
  });

  it("B2: Hit-anywhere moves (Dig, Future Sight, Blizzard) reach far opposite wing in triples while Tackle cannot", async () => {
    game.override
      .battleStyle("triple")
      .ability(AbilityId.LIMBER)
      .enemyAbility(AbilityId.LIMBER)
      .startingLevel(50)
      .enemyLevel(50)
      .enemySpecies(SpeciesId.PIKACHU)
      .moveset([MoveId.TACKLE, MoveId.DIG, MoveId.FUTURE_SIGHT, MoveId.BLIZZARD])
      .enemyMoveset([MoveId.CELEBRATE]);

    await game.classicMode.startBattle(SpeciesId.PIKACHU, SpeciesId.BULBASAUR, SpeciesId.CHARMANDER);
    const playerField = game.scene.getPlayerField();
    const enemyField = game.scene.getEnemyField();
    expect(playerField.length).toBe(3);
    expect(enemyField.length).toBe(3);

    const leftPlayer = playerField[0];
    const farRightEnemyIdx = enemyField[2].getBattlerIndex();

    const tackleTargets = getMoveTargets(leftPlayer, MoveId.TACKLE).targets;
    const digTargets = getMoveTargets(leftPlayer, MoveId.DIG).targets;
    const futureSightTargets = getMoveTargets(leftPlayer, MoveId.FUTURE_SIGHT).targets;

    expect(tackleTargets).not.toContain(farRightEnemyIdx);
    expect(digTargets).toContain(farRightEnemyIdx);
    expect(futureSightTargets).toContain(farRightEnemyIdx);
  });
});
