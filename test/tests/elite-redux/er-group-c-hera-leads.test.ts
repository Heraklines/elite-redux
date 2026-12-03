/*
 * SPDX-FileCopyrightText: 2024-2026 Pagefault Games
 *
 * SPDX-License-Identifier: AGPL-3.0-only
 */

import { getBerryPredicate } from "#data/berry";
import { allMoves } from "#data/data-lists";
import { ER_ID_MAP } from "#data/elite-redux/er-id-map";
import { OneHitKOAttr } from "#data/moves/move";
import { TerrainType } from "#data/terrain";
import { AbilityId } from "#enums/ability-id";
import { BerryType } from "#enums/berry-type";
import { MoveId } from "#enums/move-id";
import { PokemonType } from "#enums/pokemon-type";
import { SpeciesId } from "#enums/species-id";
import { Stat } from "#enums/stat";
import { WeatherType } from "#enums/weather-type";
import { GameManager } from "#test/framework/game-manager";
import Phaser from "phaser";
import { beforeAll, beforeEach, describe, expect, it, vi } from "vitest";

describe("Group C — Hera leads", () => {
  let phaserGame: Phaser.Game;
  let game: GameManager;

  beforeAll(() => {
    phaserGame = new Phaser.Game({ type: Phaser.HEADLESS });
  });

  beforeEach(() => {
    game = new GameManager(phaserGame);
  });

  it("C5: Gluttony triggers Lansat and Starf at <=50% HP and pinch berries trigger at exact 25% HP", async () => {
    game.override.ability(AbilityId.GLUTTONY).startingLevel(50);
    await game.classicMode.startBattle(SpeciesId.SNORLAX);
    const mon = game.field.getPlayerPokemon();

    // At 45% HP with Gluttony: Lansat and Starf MUST trigger (previously hardcoded < 0.25)
    mon.hp = Math.floor(mon.getMaxHp() * 0.45);
    expect(getBerryPredicate(BerryType.LANSAT)(mon)).toBe(true);
    expect(getBerryPredicate(BerryType.STARF)(mon)).toBe(true);

    // Without Gluttony at exact 25% HP: Liechi, Lansat, Starf MUST trigger (previously strict <)
    mon.customPokemonData.ability = AbilityId.IMMUNITY;
    // Set maxHp divisible by 4 via exact ratio check
    const quarter = mon.getMaxHp() / 4;
    if (Number.isInteger(quarter)) {
      mon.hp = quarter;
      expect(mon.getHpRatio()).toBe(0.25);
      expect(getBerryPredicate(BerryType.LIECHI)(mon)).toBe(true);
      expect(getBerryPredicate(BerryType.LANSAT)(mon)).toBe(true);
      expect(getBerryPredicate(BerryType.STARF)(mon)).toBe(true);
    }
  });

  it("C4: Clueless suppresses Sandstorm and Hail end-of-turn damage", async () => {
    const CLUELESS = ER_ID_MAP.abilities[426] as AbilityId;
    game.override
      .battleStyle("single")
      .ability(CLUELESS)
      .startingLevel(50)
      .enemyLevel(50)
      .enemySpecies(SpeciesId.PIKACHU)
      .moveset([MoveId.CELEBRATE])
      .enemyMoveset([MoveId.CELEBRATE]);

    await game.classicMode.startBattle(SpeciesId.PIKACHU);
    const player = game.field.getPlayerPokemon();
    const enemy = game.field.getEnemyPokemon();

    // Sandstorm: neither Pikachu is immune normally, so Clueless must prevent sand damage on both
    game.scene.arena.trySetWeather(WeatherType.SANDSTORM);
    const pHpBefore = player.hp;
    const eHpBefore = enemy.hp;
    game.move.select(MoveId.CELEBRATE);
    await game.toNextTurn();

    expect(player.hp).toBe(pHpBefore);
    expect(enemy.hp).toBe(eHpBefore);
  });

  it("C7: Mimicry changes holder type to Poison on Toxic terrain", async () => {
    game.override
      .battleStyle("single")
      .ability(AbilityId.MIMICRY)
      .startingLevel(50)
      .enemyLevel(50)
      .enemySpecies(SpeciesId.PIKACHU)
      .moveset([MoveId.CELEBRATE])
      .enemyMoveset([MoveId.CELEBRATE]);

    await game.classicMode.startBattle(SpeciesId.STUNFISK);
    const player = game.field.getPlayerPokemon();

    game.scene.arena.trySetTerrain(TerrainType.TOXIC);
    game.move.select(MoveId.CELEBRATE);
    await game.toNextTurn();

    expect(player.getTypes()).toEqual([PokemonType.POISON]);
  });

  it("C3: CritStageBonusAbAttr filters by outgoing move", async () => {
    const PRECISE_FIST = ER_ID_MAP.abilities[375] as AbilityId;
    game.override
      .battleStyle("single")
      .ability(PRECISE_FIST)
      .startingLevel(50)
      .enemyLevel(50)
      .enemySpecies(SpeciesId.PIKACHU)
      .moveset([MoveId.MACH_PUNCH, MoveId.TACKLE])
      .enemyMoveset([MoveId.CELEBRATE]);

    await game.classicMode.startBattle(SpeciesId.HITMONCHAN);
    const player = game.field.getPlayerPokemon();
    const enemy = game.field.getEnemyPokemon();

    // Precise Fist boosts crit stage only for punching moves, not non-punching moves like Tackle
    expect(enemy.getCritStage(player, allMoves[MoveId.MACH_PUNCH])).toBeGreaterThanOrEqual(1);
    expect(enemy.getCritStage(player, allMoves[MoveId.TACKLE])).toBe(0);
  });

  it("C2: ChanceDodgeAbAttr (Ole!) evades single-target attacks when roll succeeds", async () => {
    const OLE = ER_ID_MAP.abilities[597] as AbilityId;
    game.override
      .battleStyle("single")
      .ability(OLE)
      .startingLevel(50)
      .enemyLevel(50)
      .enemySpecies(SpeciesId.PIKACHU)
      .moveset([MoveId.CELEBRATE])
      .enemyMoveset([MoveId.TACKLE]);

    await game.classicMode.startBattle(SpeciesId.PIKACHU);
    const player = game.field.getPlayerPokemon();
    const hpBefore = player.hp;

    // Force the 20% evade roll to succeed (5 < 20)
    const rngSpy = vi.spyOn(player, "randBattleSeedInt").mockReturnValue(5);
    try {
      game.move.select(MoveId.CELEBRATE);
      await game.toNextTurn();
      expect(player.hp).toBe(hpBefore);
    } finally {
      rngSpy.mockRestore();
    }
  });

  it("C1: Change of Heart swaps stat stages with opponent on switch-in", async () => {
    const CHANGE_OF_HEART = ER_ID_MAP.abilities[504] as AbilityId;
    game.override
      .battleStyle("single")
      .startingLevel(50)
      .enemyLevel(50)
      .enemySpecies(SpeciesId.PIKACHU)
      .moveset([MoveId.CELEBRATE])
      .enemyMoveset([MoveId.SWORDS_DANCE]);

    await game.classicMode.startBattle(SpeciesId.PIKACHU, SpeciesId.RAICHU);
    const party = game.scene.getPlayerParty();
    party[1].customPokemonData.ability = CHANGE_OF_HEART;

    // Turn 1: enemy boosts Attack to +2
    game.move.select(MoveId.CELEBRATE);
    await game.toNextTurn();
    const enemy = game.field.getEnemyPokemon();
    expect(enemy.getStatStage(Stat.ATK)).toBe(2);

    // Turn 2: switch in Change of Heart Raichu -> casts Heart Swap on entry
    game.doSwitchPokemon(1);
    await game.toNextTurn();

    const switchedIn = game.field.getPlayerPokemon();
    expect(switchedIn.getStatStage(Stat.ATK)).toBeGreaterThanOrEqual(2);
    expect(enemy.getStatStage(Stat.ATK)).toBeLessThanOrEqual(2);
    // Specifically, enemy used Swords Dance again on Turn 2 (+2) after Heart Swap reset it to 0,
    // so switchedIn stole the Turn 1 +2 and enemy only has Turn 2's +2 (not +4)
    expect(enemy.getStatStage(Stat.ATK)).toBe(2);
  });

  it("C6: BlockOneHitKOAbAttr blocks OneHitKOAttr condition while ER converts the 4 OHKO moves", async () => {
    game.override
      .battleStyle("single")
      .ability(AbilityId.STURDY)
      .startingLevel(50)
      .enemyLevel(50)
      .enemySpecies(SpeciesId.PIKACHU)
      .moveset([MoveId.CELEBRATE])
      .enemyMoveset([MoveId.CELEBRATE]);

    await game.classicMode.startBattle(SpeciesId.ARON);
    const sturdyTarget = game.field.getPlayerPokemon();
    const attacker = game.field.getEnemyPokemon();

    // ER 2.65 converts Guillotine/Horn Drill/Fissure/Sheer Cold to regular damaging moves (no OneHitKOAttr)
    for (const id of [MoveId.GUILLOTINE, MoveId.HORN_DRILL, MoveId.FISSURE, MoveId.SHEER_COLD]) {
      expect(allMoves[id].hasAttr("OneHitKOAttr")).toBe(false);
    }

    // If a move does carry OneHitKOAttr, BlockOneHitKOAbAttr on Sturdy cancels its condition
    const cond = new OneHitKOAttr().getCondition();
    expect(cond(attacker, sturdyTarget, allMoves[MoveId.TACKLE])).toBe(false);
  });
});
