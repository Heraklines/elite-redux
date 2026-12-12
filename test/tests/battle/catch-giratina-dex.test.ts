import { DexAttr } from "#enums/dex-attr";
import { SpeciesId } from "#enums/species-id";
import { GameManager } from "#test/framework/game-manager";
import { getPokemonSpecies } from "#utils/pokemon-utils";
import Phaser from "phaser";
import { beforeAll, beforeEach, describe, expect, it } from "vitest";

describe("Catching a wild Giratina registers it in the dex", () => {
  let phaserGame: Phaser.Game;
  let game: GameManager;

  beforeAll(() => {
    phaserGame = new Phaser.Game({ type: Phaser.HEADLESS });
  });

  beforeEach(() => {
    game = new GameManager(phaserGame);
  });

  it.each([0, 1])("form %i sets the caught bits for Giratina", async formIndex => {
    await game.classicMode.startBattle(SpeciesId.MAGIKARP);
    const enemy = game.field.getEnemyPokemon();
    enemy.species = getPokemonSpecies(SpeciesId.GIRATINA);
    enemy.formIndex = formIndex;
    game.scene.gameData.dexData[SpeciesId.GIRATINA].caughtAttr = 0n;

    await game.scene.gameData.setPokemonCaught(enemy, true, false, true, true);

    const attr = game.scene.gameData.dexData[SpeciesId.GIRATINA].caughtAttr;
    expect(attr & DexAttr.NON_SHINY).toBe(DexAttr.NON_SHINY);
    expect(attr & game.scene.gameData.getFormAttr(formIndex)).not.toBe(0n);
  });
});
