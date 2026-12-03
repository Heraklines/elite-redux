/*
 * SPDX-FileCopyrightText: 2024-2026 Pagefault Games
 *
 * SPDX-License-Identifier: AGPL-3.0-only
 */

import { applyAbAttrs } from "#abilities/apply-ab-attrs";
import { modifierTypes } from "#data/data-lists";
import { AbilityId } from "#enums/ability-id";
import { BerryType } from "#enums/berry-type";
import { MoveId } from "#enums/move-id";
import { SpeciesId } from "#enums/species-id";
import { Stat } from "#enums/stat";
import { BerryModifier, PokemonHeldItemModifier } from "#modifiers/modifier";
import { GameManager } from "#test/framework/game-manager";
import { getPokemonSpecies } from "#utils/pokemon-utils";
import Phaser from "phaser";
import { beforeAll, beforeEach, describe, expect, it } from "vitest";

describe("Group D — PokeRogue Group 11 hand-ports", () => {
  let phaserGame: Phaser.Game;
  let game: GameManager;

  beforeAll(() => {
    phaserGame = new Phaser.Game({ type: Phaser.HEADLESS });
  });

  beforeEach(() => {
    game = new GameManager(phaserGame);
  });

  it("D1: Pokemon.getWeight uses current form weight instead of base species weight", async () => {
    game.override
      .battleStyle("single")
      .startingLevel(50)
      .enemyLevel(50)
      .enemySpecies(SpeciesId.PIKACHU)
      .moveset([MoveId.CELEBRATE])
      .enemyMoveset([MoveId.CELEBRATE]);

    await game.classicMode.startBattle(SpeciesId.GIRATINA);
    const mon = game.field.getPlayerPokemon();

    // Giratina Altered (form 0) is 750.0 kg; Giratina Origin (form 1) is 650.0 kg
    mon.formIndex = 0;
    const alteredWeight = mon.getWeight();
    mon.formIndex = 1;
    const originWeight = mon.getWeight();

    expect(alteredWeight).toBe(750);
    expect(originWeight).toBe(650);
    expect(originWeight).not.toBe(alteredWeight);
  });

  it("D2-D3: addPostBattleLoot preserves enemy held item pokemonId and Pickup filters transferable loot", async () => {
    game.override
      .battleStyle("single")
      .ability(AbilityId.PICKUP)
      .startingLevel(50)
      .enemyLevel(50)
      .enemySpecies(SpeciesId.PIKACHU)
      .moveset([MoveId.CELEBRATE])
      .enemyMoveset([MoveId.CELEBRATE]);

    await game.classicMode.startBattle(SpeciesId.MEOWTH);
    const player = game.field.getPlayerPokemon();
    const enemy = game.field.getEnemyPokemon();

    // Give enemy an Oran Berry and a Sitrus Berry; give player a maxed stack of Oran Berries
    const enemyOran = modifierTypes.BERRY().generateType([], [BerryType.ORAN])!.newModifier(enemy) as BerryModifier;
    const enemySitrus = modifierTypes.BERRY().generateType([], [BerryType.SITRUS])!.newModifier(enemy) as BerryModifier;
    game.scene.addEnemyModifier(enemyOran, true, true);
    game.scene.addEnemyModifier(enemySitrus, true, true);

    const playerOran = modifierTypes.BERRY().generateType([], [BerryType.ORAN])!.newModifier(player) as BerryModifier;
    playerOran.stackCount = playerOran.getMaxStackCount();
    game.scene.addModifier(playerOran, true, false, false, true);

    // D2: addPostBattleLoot must clone items instead of nulling enemyOran.pokemonId
    game.scene.currentBattle.addPostBattleLoot(enemy);
    expect(enemyOran.pokemonId).toBe(enemy.id);
    expect(enemySitrus.pokemonId).toBe(enemy.id);
    expect(game.scene.currentBattle.postBattleLoot.length).toBe(2);

    // D3: Pickup must reliably pick Sitrus Berry (skipping full Oran Berry)
    applyAbAttrs("PostBattleAbAttr", { pokemon: player, victory: true });
    const playerItems = game.scene.findModifiers(
      m => m instanceof PokemonHeldItemModifier && m.pokemonId === player.id,
      true,
    ) as BerryModifier[];
    expect(playerItems.some(m => m instanceof BerryModifier && m.berryType === BerryType.SITRUS)).toBe(true);
  });

  it("D4: fused Battle Bond Greninja receives Atk/SpAtk/Spd boost on KO", async () => {
    game.override
      .battleStyle("single")
      .ability(AbilityId.BATTLE_BOND)
      .startingLevel(100)
      .enemyLevel(5)
      .enemySpecies(SpeciesId.MAGIKARP)
      .moveset([MoveId.WATER_GUN])
      .enemyMoveset([MoveId.CELEBRATE]);

    await game.classicMode.startBattle(SpeciesId.GRENINJA);
    const player = game.field.getPlayerPokemon();
    // Mark as fused with Pikachu (fusionSpecies non-null -> isFusion() === true)
    const pikachu = game.scene.addPlayerPokemon(getPokemonSpecies(SpeciesId.PIKACHU), 50);
    await player.fuse(pikachu);
    player.customPokemonData.ability = AbilityId.BATTLE_BOND;

    game.move.select(MoveId.WATER_GUN);
    await game.phaseInterceptor.to("BattleEndPhase", false);

    expect(player.getStatStage(Stat.ATK)).toBe(1);
    expect(player.getStatStage(Stat.SPATK)).toBe(1);
    expect(player.getStatStage(Stat.SPD)).toBe(1);
  });
});
