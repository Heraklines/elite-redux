import { MoveId } from "#enums/move-id";
import { SpeciesId } from "#enums/species-id";
import { GameManager } from "#test/framework/game-manager";
import { getPokemonSpecies } from "#utils/pokemon-utils";
import Phaser from "phaser";
import { beforeAll, beforeEach, describe, expect, it } from "vitest";

describe("Bloodmoon Ursaluna learnset", () => {
  let phaserGame: Phaser.Game;
  let game: GameManager;

  beforeAll(() => {
    phaserGame = new Phaser.Game({ type: Phaser.HEADLESS });
  });

  beforeEach(() => {
    game = new GameManager(phaserGame);
  });

  it("knows Blood Moon from level 1, not level 70", async () => {
    await game.classicMode.startBattle(SpeciesId.MAGIKARP);
    const moves = getPokemonSpecies(SpeciesId.BLOODMOON_URSALUNA).getLevelMoves();
    const bloodMoon = moves.find(([, id]) => id === MoveId.BLOOD_MOON);
    expect(bloodMoon?.[0]).toBeLessThanOrEqual(1);
  });
});
