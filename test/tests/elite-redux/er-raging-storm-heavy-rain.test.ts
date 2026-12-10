/*
 * SPDX-FileCopyrightText: 2024-2026 Pagefault Games
 *
 * SPDX-License-Identifier: AGPL-3.0-only
 */

// Report: Primal Kyogre's Raging Storm (1.5x highest attacking stat in rain) did nothing under
// Primordial Sea. Heavy rain must count as rain, and the boost must follow the weather.

import { ER_ID_MAP } from "#data/elite-redux/er-id-map";
import { AbilityId } from "#enums/ability-id";
import { MoveId } from "#enums/move-id";
import { SpeciesId } from "#enums/species-id";
import { Stat } from "#enums/stat";
import { WeatherType } from "#enums/weather-type";
import { GameManager } from "#test/framework/game-manager";
import { getPokemonSpecies } from "#utils/pokemon-utils";
import Phaser from "phaser";
import { beforeAll, beforeEach, describe, expect, it } from "vitest";

const RAGING_STORM = ER_ID_MAP.abilities[935] as AbilityId;

describe("ER Raging Storm under heavy rain", () => {
  let phaserGame: Phaser.Game;
  let game: GameManager;

  beforeAll(() => {
    phaserGame = new Phaser.Game({ type: Phaser.HEADLESS });
  });
  beforeEach(() => {
    game = new GameManager(phaserGame);
    game.override
      .battleStyle("single")
      .ability(RAGING_STORM)
      .enemySpecies(SpeciesId.SNORLAX)
      .enemyAbility(AbilityId.BALL_FETCH)
      .enemyMoveset(MoveId.CELEBRATE);
  });

  const highestAttack = (mon: ReturnType<GameManager["field"]["getPlayerPokemon"]>): Stat =>
    mon.getStat(Stat.ATK, false) >= mon.getStat(Stat.SPATK, false) ? Stat.ATK : Stat.SPATK;

  it("boosts the highest attacking stat 1.5x in both rain and heavy rain, and not in clear weather", async () => {
    game.override.weather(WeatherType.NONE);
    await game.classicMode.startBattle(SpeciesId.KYOGRE);
    const mon = game.field.getPlayerPokemon();
    const stat = highestAttack(mon) as Stat.ATK | Stat.SPATK;
    const clear = mon.getEffectiveStat(stat);

    game.scene.arena.trySetWeather(WeatherType.RAIN);
    expect(mon.getEffectiveStat(stat)).toBe(Math.floor(clear * 1.5));

    game.scene.arena.trySetWeather(WeatherType.HEAVY_RAIN);
    expect(game.scene.arena.weather?.weatherType).toBe(WeatherType.HEAVY_RAIN);
    expect(mon.getEffectiveStat(stat)).toBe(Math.floor(clear * 1.5));
  }, 60000);

  it("Primal Kyogre gets the boost from its own Primordial Sea", async () => {
    game.override.ability(AbilityId.NONE);
    const kyogre = getPokemonSpecies(SpeciesId.KYOGRE);
    const primal = kyogre.forms.findIndex(f => f.formKey === "primal");
    expect(primal).toBeGreaterThan(-1);
    game.override.starterForms({ [SpeciesId.KYOGRE]: primal });
    await game.classicMode.startBattle(SpeciesId.KYOGRE);
    const mon = game.field.getPlayerPokemon();
    expect(mon.formIndex).toBe(primal);
    expect(mon.hasAbility(RAGING_STORM)).toBe(true);
    const stat = highestAttack(mon) as Stat.ATK | Stat.SPATK;
    game.scene.arena.trySetWeather(WeatherType.HEAVY_RAIN);
    const boosted = mon.getEffectiveStat(stat);
    game.scene.arena.trySetWeather(WeatherType.NONE);
    expect(boosted).toBe(Math.floor(mon.getEffectiveStat(stat) * 1.5));
  }, 60000);
});
