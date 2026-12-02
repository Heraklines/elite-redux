/*
 * SPDX-FileCopyrightText: 2024-2026 Pagefault Games
 *
 * SPDX-License-Identifier: AGPL-3.0-only
 */

// Elite Redux buffs candy gain across the board by ~35% (ER_CANDY_GAIN_MULTIPLIER)
// and, during a challenge run, by the favour candy multiplier (same curve as
// shiny, up to 3x). Both apply at the single chokepoint GameData.addStarterCandy.
// Outside a run there are no challenges, so the favour multiplier is 1x and only
// the flat 35% applies.

import { globalScene } from "#app/global-scene";
import { copyChallenge } from "#data/challenge";
import { ER_CANDY_GAIN_MULTIPLIER, getRunCandyMultiplier } from "#data/elite-redux/er-shiny-favour";
import { Challenges } from "#enums/challenges";
import { SpeciesId } from "#enums/species-id";
import { GameManager } from "#test/framework/game-manager";
import Phaser from "phaser";
import { beforeAll, beforeEach, describe, expect, it } from "vitest";

describe("ER candy-gain buff", () => {
  let phaserGame: Phaser.Game;
  let game: GameManager;

  beforeAll(() => {
    phaserGame = new Phaser.Game({ type: Phaser.HEADLESS });
  });

  beforeEach(() => {
    game = new GameManager(phaserGame);
    game.override.battleStyle("single");
  });

  it("flat 35% multiplier is 1.35", () => {
    expect(ER_CANDY_GAIN_MULTIPLIER).toBeCloseTo(1.35, 5);
  });

  it("addStarterCandy uses the integer run reward-rate total (no challenge → 1x)", async () => {
    await game.classicMode.startBattle([SpeciesId.BULBASAUR]);
    const gd = globalScene.gameData;
    const id = SpeciesId.BULBASAUR;

    const gain = (base: number): number => {
      const before = gd.getStarterDataEntry(id).candyCount;
      gd.addStarterCandy(id, base);
      return gd.getStarterDataEntry(id).candyCount - before;
    };

    // game-data.ts:7509-7513 scales run candy by getCurrentErRewardRates().totalCandy (1x on wave 1 without challenges).
    expect(gain(10)).toBe(10);
    expect(gain(4)).toBe(4);
    expect(gain(2)).toBe(2);
    expect(gain(1)).toBe(1);
  });

  it("egg-hatch candy ignores the run's challenge-favour multiplier (no loophole)", async () => {
    await game.classicMode.startBattle([SpeciesId.BULBASAUR]);
    const gd = globalScene.gameData;
    const id = SpeciesId.BULBASAUR;

    // HARDCORE grants 8 favour → favourToIntegerRewardMultiplier(8) = 2× (er-shiny-favour.ts:107-111).
    globalScene.gameMode.challenges = [copyChallenge({ id: Challenges.HARDCORE, value: 1, severity: 1 })];
    expect(getRunCandyMultiplier()).toBe(2);

    const gain = (base: number, fromEgg: boolean): number => {
      const before = gd.getStarterDataEntry(id).candyCount;
      gd.addStarterCandy(id, base, fromEgg);
      return gd.getStarterDataEntry(id).candyCount - before;
    };

    // In-run candy (fromEgg=false) DOES get the integer favour bonus: 10 * 2 = 20.
    expect(gain(10, false)).toBe(20);
    // Egg-hatch candy (fromEgg=true) remains unscaled (1x): 10.
    expect(gain(10, true)).toBe(10);
  });
});
