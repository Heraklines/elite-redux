import { allMoves } from "#data/data-lists";
import { AbilityId } from "#enums/ability-id";
import { MoveId } from "#enums/move-id";
import { PartyMemberStrength } from "#enums/party-member-strength";
import { PokemonType } from "#enums/pokemon-type";
import { SpeciesId } from "#enums/species-id";
import { TrainerSlot } from "#enums/trainer-slot";
import { TrainerType } from "#enums/trainer-type";
import type { EnemyPokemon, Pokemon } from "#field/pokemon";
import { PokemonData } from "#system/pokemon-data";
import { GameManager } from "#test/framework/game-manager";
import { trainerConfigs } from "#trainers/trainer-config";
import { getPokemonSpecies } from "#utils/pokemon-utils";
import Phaser from "phaser";
import { beforeAll, beforeEach, describe, expect, it, vi } from "vitest";

describe("Terastallization", () => {
  let phaserGame: Phaser.Game;
  let game: GameManager;

  let player: Pokemon;
  let enemy: Pokemon;

  beforeAll(async () => {
    phaserGame = new Phaser.Game({
      type: Phaser.HEADLESS,
    });
    game = new GameManager(phaserGame);
    game.override
      .ability(AbilityId.BALL_FETCH)
      .battleStyle("single")
      .criticalHits(false)
      .enemySpecies(SpeciesId.MAGIKARP)
      .enemyAbility(AbilityId.BALL_FETCH)
      .enemyMoveset(MoveId.SPLASH)
      .enemyLevel(100);

    await game.classicMode.startBattle(SpeciesId.FEEBAS);

    player = game.field.getPlayerPokemon();
    enemy = game.field.getEnemyPokemon();
  });

  it("should boost the STAB multiplier to 2x if the Tera type matches one of the Pokemon's base types", () => {
    game.field.forceTera(player, PokemonType.WATER);

    expect(enemy.calculateStabMultiplier(player, allMoves[MoveId.WATER_GUN], true, true)).toBe(2);
  });

  it("should boost the STAB multiplier to 1.5x if the Tera type does not match one of the Pokemon's base types", () => {
    game.field.forceTera(player, PokemonType.FIRE);

    expect(enemy.calculateStabMultiplier(player, allMoves[MoveId.EMBER], true, true)).toBe(1.5);
  });

  describe("Stellar", () => {
    beforeEach(() => {
      game.field.forceTera(player, PokemonType.STELLAR);
    });

    it("should boost the STAB multiplier to 2x for moves matching the base types of the Pokemon", () => {
      expect(enemy.calculateStabMultiplier(player, allMoves[MoveId.WATER_GUN], true, true)).toBe(2);
    });

    it("should boost the STAB multiplier to 1.2x for moves not matching the base types of the Pokemon", () => {
      expect(enemy.calculateStabMultiplier(player, allMoves[MoveId.EMBER], true, true)).toBe(1.2);
    });

    it("should only boost the first used move of each type", () => {
      vi.spyOn(player, "stellarTypesBoosted", "get").mockReturnValue([PokemonType.FIRE, PokemonType.WATER]);

      expect(enemy.calculateStabMultiplier(player, allMoves[MoveId.EMBER], true, true)).toBe(1);
      expect(enemy.calculateStabMultiplier(player, allMoves[MoveId.WATER_GUN], true, true)).toBe(1.5);
    });
  });

  // A randomized champion slot rolled a pure Poison Muk, whose missing second type became its Tera type.
  describe("a Pokemon without a second type", () => {
    function expectHittable(muk: EnemyPokemon) {
      expect(muk.teraType).toBe(PokemonType.POISON);
      muk.isTerastallized = true;
      const { damage } = muk.getAttackDamage({ source: player, move: allMoves[MoveId.WATER_GUN] });
      expect(damage).toBeGreaterThan(0);
    }

    it.each([
      ["Nemona", TrainerType.NEMONA, 5],
      ["Diantha", TrainerType.DIANTHA, 2],
      ["Kukui", TrainerType.KUKUI, 5],
    ])("gets its own type as Tera type in %s's team", (_name, trainer, slot) => {
      game.override.enemySpecies(SpeciesId.MUK);
      expectHittable(trainerConfigs[trainer].partyMemberFuncs[slot](100, PartyMemberStrength.STRONG));
    });

    it("is repaired when a save already holds the empty Tera type", () => {
      const muk = game.scene.addEnemyPokemon(getPokemonSpecies(SpeciesId.MUK), 100, TrainerSlot.TRAINER);
      const saved = JSON.parse(JSON.stringify(new PokemonData(muk)));
      saved.teraType = null;
      const data = new PokemonData(saved);
      expectHittable(
        game.scene.addEnemyPokemon(getPokemonSpecies(SpeciesId.MUK), 100, TrainerSlot.TRAINER, false, false, data),
      );
    });
  });

  it("damage that is not a number leaves the money alone", () => {
    game.scene.money = 500;
    game.scene.addMoney(Number.NaN);
    expect(game.scene.money).toBe(500);
  });
});
