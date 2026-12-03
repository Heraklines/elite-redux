/*
 * SPDX-FileCopyrightText: 2024-2026 Pagefault Games
 *
 * SPDX-License-Identifier: AGPL-3.0-only
 */

import { applyAbAttrs } from "#abilities/apply-ab-attrs";
import { modifierTypes } from "#data/data-lists";
import { pokemonFormChanges } from "#data/pokemon-forms";
import { AbilityId } from "#enums/ability-id";
import { BerryType } from "#enums/berry-type";
import { MoveId } from "#enums/move-id";
import { SpeciesId } from "#enums/species-id";
import { Stat } from "#enums/stat";
import { BerryModifier, PokemonHeldItemModifier } from "#modifiers/modifier";
import { GameManager } from "#test/framework/game-manager";
import Phaser from "phaser";
import { beforeAll, beforeEach, describe, expect, it, vi } from "vitest";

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
      .enemyAbility(AbilityId.LIMBER)
      .startingLevel(100)
      .enemyLevel(5)
      .enemySpecies(SpeciesId.CATERPIE)
      .moveset([MoveId.WATER_GUN])
      .enemyMoveset([MoveId.CELEBRATE])
      .starterFusionSpecies(SpeciesId.PIKACHU)
      .enableStarterFusion();

    await game.classicMode.startBattle(SpeciesId.GRENINJA);
    const player = game.field.getPlayerPokemon();
    expect(player.isFusion()).toBe(true);
    // Zero any entry stat changes before KO
    player.resetSummonData();

    game.move.select(MoveId.WATER_GUN);
    await game.toEndOfTurn();

    expect(player.getStatStage(Stat.ATK)).toBe(1);
    expect(player.getStatStage(Stat.SPATK)).toBe(1);
    expect(player.getStatStage(Stat.SPD)).toBe(1);
  });

  it("D5: Parting Shot lowers target Atk and SpAtk even when user has no bench teammates", async () => {
    game.override
      .battleStyle("single")
      .ability(AbilityId.LIMBER)
      .enemyAbility(AbilityId.LIMBER)
      .startingLevel(50)
      .enemyLevel(50)
      .enemySpecies(SpeciesId.PIKACHU)
      .moveset([MoveId.PARTING_SHOT])
      .enemyMoveset([MoveId.CELEBRATE]);

    await game.classicMode.startBattle(SpeciesId.INCINEROAR);
    const enemy = game.field.getEnemyPokemon();

    game.move.select(MoveId.PARTING_SHOT);
    await game.toNextTurn();

    expect(enemy.getStatStage(Stat.ATK)).toBe(-1);
    expect(enemy.getStatStage(Stat.SPATK)).toBe(-1);
  });

  it("D6: Mega Evolution resets active Terastallization", async () => {
    game.override
      .battleStyle("single")
      .startingLevel(50)
      .enemyLevel(50)
      .enemySpecies(SpeciesId.PIKACHU)
      .moveset([MoveId.CELEBRATE])
      .enemyMoveset([MoveId.CELEBRATE]);

    await game.classicMode.startBattle(SpeciesId.CHARIZARD);
    const player = game.field.getPlayerPokemon();
    player.isTerastallized = true;

    const megaChange = pokemonFormChanges[SpeciesId.CHARIZARD]?.find(fc => fc.formKey.includes("mega"));
    expect(megaChange).toBeDefined();
    await player.changeForm(megaChange!);

    expect(player.isMega()).toBe(true);
    expect(player.isTerastallized).toBe(false);
  });

  it("D7: Belly Drum does not queue duplicate Attack rose message alongside custom Belly Drum message", async () => {
    game.override
      .battleStyle("single")
      .ability(AbilityId.LIMBER)
      .enemyAbility(AbilityId.LIMBER)
      .startingLevel(50)
      .enemyLevel(50)
      .enemySpecies(SpeciesId.PIKACHU)
      .moveset([MoveId.BELLY_DRUM])
      .enemyMoveset([MoveId.CELEBRATE]);

    await game.classicMode.startBattle(SpeciesId.SNORLAX);
    const messages: string[] = [];
    const origQueue = game.scene.phaseManager.queueMessage.bind(game.scene.phaseManager);
    const spy = vi.spyOn(game.scene.phaseManager, "queueMessage").mockImplementation((text, ...rest) => {
      messages.push(String(text));
      return origQueue(text, ...rest);
    });

    try {
      game.move.select(MoveId.BELLY_DRUM);
      await game.toNextTurn();

      const player = game.field.getPlayerPokemon();
      expect(player.getStatStage(Stat.ATK)).toBe(6);
      expect(messages.some(m => /cut its own HP|maximized/i.test(m))).toBe(true);
      expect(messages.some(m => /Attack rose/i.test(m))).toBe(false);
    } finally {
      spy.mockRestore();
    }
  });
});
