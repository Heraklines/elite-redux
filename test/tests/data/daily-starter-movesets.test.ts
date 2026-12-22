import { getDailyRunStarters } from "#data/daily-seed/daily-run";
import { SpeciesId } from "#enums/species-id";
import { GameManager } from "#test/framework/game-manager";
import Phaser from "phaser";
import { beforeAll, describe, expect, it } from "vitest";

describe("Daily run - custom starter movesets", () => {
  let phaserGame: Phaser.Game;

  beforeAll(() => {
    phaserGame = new Phaser.Game({ type: Phaser.HEADLESS });
  });

  it("skips only the starter whose moveset is bad", async () => {
    const game = new GameManager(phaserGame);
    await game.classicMode.startBattle(SpeciesId.MAGIKARP);
    game.scene.gameMode.dailyConfig = {
      starters: [{ moveset: [9999] }, { moveset: [1, 2, 3, 4] }, { moveset: [5, 6] }],
    } as never;

    const starters = getDailyRunStarters();
    game.scene.gameMode.dailyConfig = undefined;

    expect(starters[1]!.moveset).toEqual([1, 2, 3, 4]);
    expect(starters[2]!.moveset).toEqual([5, 6]);
  });
});
