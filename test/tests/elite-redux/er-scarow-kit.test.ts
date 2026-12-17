import { pokemonSpeciesLevelMoves } from "#balance/pokemon-level-moves";
import { allAbilities } from "#data/data-lists";
import { cloakedHunterActive } from "#data/elite-redux/abilities/gigatriage-batch7-mechanics";
import { AbilityId } from "#enums/ability-id";
import { MoveId } from "#enums/move-id";
import { PokemonType } from "#enums/pokemon-type";
import { SpeciesId } from "#enums/species-id";
import { WeatherType } from "#enums/weather-type";
import { GameManager } from "#test/framework/game-manager";
import { speciesFormTypes } from "#ui/type-icon-strip";
import { getPokemonSpecies } from "#utils/pokemon-utils";
import Phaser from "phaser";
import { afterAll, beforeAll, beforeEach, describe, expect, it } from "vitest";

const SCAROW = 70110;
const PHANTOM_EATER = 6202;
const CLOAKED_HUNTER = 6203 as AbilityId;

describe("Scarow kit (Eternal Flame)", () => {
  let phaserGame: Phaser.Game;
  let game: GameManager;

  beforeAll(() => {
    phaserGame = new Phaser.Game({ type: Phaser.HEADLESS });
  });
  afterAll(() => {
    phaserGame.destroy(true);
  });
  beforeEach(() => {
    game = new GameManager(phaserGame);
    game.override
      .battleStyle("single")
      .criticalHits(false)
      .enemySpecies(SpeciesId.SNORLAX)
      .enemyAbility(AbilityId.BALL_FETCH)
      .moveset([MoveId.SPLASH])
      .startingLevel(100)
      .enemyLevel(100);
  });

  it("learns the posted level-up list", async () => {
    game.override.enemyMoveset(MoveId.SPLASH);
    await game.classicMode.startBattle(SpeciesId.MAGIKARP);
    const moves = (pokemonSpeciesLevelMoves as Record<number, [number, number][]>)[SCAROW];
    expect(moves).toHaveLength(30);
    expect(moves.filter(([lv]) => lv === 1).map(([, m]) => m)).toContain(MoveId.SHADOW_BONE);
    expect(moves).toContainEqual([60, 5115]);
    expect(moves).toContainEqual([60, MoveId.LAST_RESPECTS]);
    expect(moves.filter(([, m]) => m === MoveId.FOCUS_ENERGY)).toHaveLength(1);
    // Fearow's own list is gone.
    expect(moves.map(([, m]) => m)).not.toContain(MoveId.DRILL_RUN);
  }, 40000);

  it("is Normal/Ghost/Flying with Fearmonger as its only active and the other three as innates", async () => {
    game.override.enemyMoveset(MoveId.SPLASH);
    await game.classicMode.startBattle(SpeciesId.MAGIKARP);
    const s = getPokemonSpecies(SCAROW as SpeciesId);
    expect(speciesFormTypes(s)).toEqual([PokemonType.NORMAL, PokemonType.GHOST, PokemonType.FLYING]);
    expect([s.ability1, s.ability2, s.abilityHidden]).toEqual([5144, 5144, AbilityId.NONE]);
    expect(s.getPassiveAbilities(0)).toEqual([PHANTOM_EATER, 5704, CLOAKED_HUNTER]);
  }, 40000);

  it("Phantom Eater is Phantom + Soul Eater", async () => {
    game.override.enemyMoveset(MoveId.SPLASH);
    await game.classicMode.startBattle(SpeciesId.MAGIKARP);
    const names = allAbilities[PHANTOM_EATER].attrs.map(a => a.constructor.name);
    for (const part of [5062, 5069]) {
      for (const attr of allAbilities[part].attrs) {
        expect(names).toContain(attr.constructor.name);
      }
    }
  }, 40000);

  it("Cloaked Hunter blocks non super effective hits on its odd turns in fog only", async () => {
    game.override.ability(CLOAKED_HUNTER).weather(WeatherType.EERIE_FOG).enemyMoveset(MoveId.TACKLE);
    await game.classicMode.startBattle(SpeciesId.SNORLAX);
    const holder = game.field.getPlayerPokemon();
    expect(cloakedHunterActive(holder)).toBe(true);
    game.move.select(MoveId.SPLASH);
    await game.toNextTurn();
    expect(holder.hp).toBe(holder.getMaxHp());
    // Turn 2 on the field: Tackle lands.
    expect(cloakedHunterActive(holder)).toBe(false);
    game.move.select(MoveId.SPLASH);
    await game.toNextTurn();
    expect(holder.hp).toBeLessThan(holder.getMaxHp());
    expect(cloakedHunterActive(holder)).toBe(true);
  }, 60000);

  it("Cloaked Hunter lets super effective hits through", async () => {
    game.override.ability(CLOAKED_HUNTER).weather(WeatherType.EERIE_FOG).enemyMoveset(MoveId.CLOSE_COMBAT);
    await game.classicMode.startBattle(SpeciesId.SNORLAX);
    const holder = game.field.getPlayerPokemon();
    game.move.select(MoveId.SPLASH);
    await game.toNextTurn();
    expect(holder.hp).toBeLessThan(holder.getMaxHp());
  }, 60000);

  it("Cloaked Hunter does nothing without fog", async () => {
    game.override.ability(CLOAKED_HUNTER).enemyMoveset(MoveId.TACKLE);
    await game.classicMode.startBattle(SpeciesId.SNORLAX);
    const holder = game.field.getPlayerPokemon();
    expect(cloakedHunterActive(holder)).toBe(false);
    game.move.select(MoveId.SPLASH);
    await game.toNextTurn();
    expect(holder.hp).toBeLessThan(holder.getMaxHp());
  }, 60000);
});
