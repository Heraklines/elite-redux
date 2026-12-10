import { SpeciesId } from "#enums/species-id";
import { GameManager } from "#test/framework/game-manager";
import { getPokemonSpecies } from "#utils/pokemon-utils";
import Phaser from "phaser";
import { beforeAll, beforeEach, describe, expect, it } from "vitest";

describe("ER megas that only have the '?' placeholder art", () => {
  let phaserGame: Phaser.Game;
  let game: GameManager;

  beforeAll(() => {
    phaserGame = new Phaser.Game({ type: Phaser.HEADLESS });
  });

  beforeEach(() => {
    game = new GameManager(phaserGame);
  });

  it.each([SpeciesId.ZERAORA, SpeciesId.HEATRAN, SpeciesId.DARKRAI])("species %i has no mega form", async id => {
    await game.classicMode.startBattle(SpeciesId.MAGIKARP);
    expect(getPokemonSpecies(id).forms.some(f => /mega/i.test(f.formKey))).toBe(false);
  });
});
