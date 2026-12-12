import { SpeciesId } from "#enums/species-id";
import { EnemyPokemon, Pokemon } from "#field/pokemon";
import { GameManager } from "#test/framework/game-manager";
import Phaser from "phaser";
import { beforeAll, beforeEach, describe, expect, it, vi } from "vitest";

describe("EncounterPhase - enemy with no usable moves", () => {
  let phaserGame: Phaser.Game;
  let game: GameManager;

  beforeAll(() => {
    phaserGame = new Phaser.Game({ type: Phaser.HEADLESS });
  });

  beforeEach(() => {
    game = new GameManager(phaserGame);
    game.override.battleStyle("single").enemySpecies(SpeciesId.PIKACHU);
  });

  it("regenerates the moveset of an enemy that arrives with none", async () => {
    const real = Pokemon.prototype.generateAndPopulateMoveset;
    let calls = 0;
    // the generations before the encounter leave the enemy with an empty moveset, as in the Pikachu report
    vi.spyOn(EnemyPokemon.prototype, "generateAndPopulateMoveset").mockImplementation(function (
      this: Pokemon,
      ...args: Parameters<Pokemon["generateAndPopulateMoveset"]>
    ) {
      if (calls++ < 2) {
        this.moveset = [];
        return;
      }
      real.apply(this, args);
    });

    await game.classicMode.startBattle(SpeciesId.SNORLAX);

    expect(game.field.getEnemyPokemon().getMoveset().length).toBeGreaterThan(0);
  });
});
