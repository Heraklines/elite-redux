/*
 * SPDX-FileCopyrightText: 2024-2026 Pagefault Games
 *
 * SPDX-License-Identifier: AGPL-3.0-only
 */

// The biome market closes at the wave-200 finale only; past it, Endless keeps opening it except on a cycle finale.

import {
  initializeErEndlessContinuation,
  isErEndlessCycleFinale,
  resetErEndlessContinuation,
} from "#data/elite-redux/er-endless-continuation";
import { SpeciesId } from "#enums/species-id";
import { getPlayerShopModifierTypeOptionsForWave } from "#modifiers/modifier-type";
import { GameManager } from "#test/framework/game-manager";
import Phaser from "phaser";
import { afterEach, beforeAll, beforeEach, describe, expect, it } from "vitest";

describe("ER Endless biome market past wave 200", () => {
  let phaserGame: Phaser.Game;
  let game: GameManager;

  beforeAll(() => {
    phaserGame = new Phaser.Game({ type: Phaser.HEADLESS });
  });

  beforeEach(() => {
    game = new GameManager(phaserGame);
  });

  afterEach(() => {
    resetErEndlessContinuation();
  });

  it("stocks the market on non-finale Endless waves, keeps the finales and the classic wave 200 closed", async () => {
    await game.classicMode.startBattle(SpeciesId.BULBASAUR);
    const stockAt = (wave: number) => getPlayerShopModifierTypeOptionsForWave(wave, 100, true).length;

    expect(stockAt(200)).toBe(0); // classic finale
    initializeErEndlessContinuation(200, "seed");
    let finale = 201;
    while (!isErEndlessCycleFinale(finale)) {
      finale++;
    }
    expect(stockAt(finale)).toBe(0);
    for (const wave of [finale - 20, finale - 10]) {
      expect(stockAt(wave), `wave ${wave}`).toBeGreaterThan(0);
    }
  });
});
