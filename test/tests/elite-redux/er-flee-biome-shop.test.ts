/*
 * SPDX-FileCopyrightText: 2024-2026 Pagefault Games
 *
 * SPDX-License-Identifier: AGPL-3.0-only
 */

import { BiomeId } from "#enums/biome-id";
import { SpeciesId } from "#enums/species-id";
import { AttemptRunPhase } from "#phases/attempt-run-phase";
import { GameManager } from "#test/framework/game-manager";
import Phaser from "phaser";
import { beforeAll, beforeEach, describe, expect, it, vi } from "vitest";

describe("ER Biome Market on Flee (AttemptRunPhase)", () => {
  let phaserGame: Phaser.Game;
  let game: GameManager;

  beforeAll(() => {
    phaserGame = new Phaser.Game({ type: Phaser.HEADLESS });
  });

  beforeEach(() => {
    game = new GameManager(phaserGame);
  });

  function runGuaranteedFlee(): string[] {
    const pushed: string[] = [];
    vi.spyOn(game.scene, "randBattleSeedInt").mockReturnValue(0);
    vi.spyOn(game.scene.phaseManager, "pushNew").mockImplementation(((phaseName: string) => {
      pushed.push(phaseName);
    }) as typeof game.scene.phaseManager.pushNew);
    const phase = new AttemptRunPhase();
    vi.spyOn(phase, "end").mockImplementation(() => {});
    phase.start();
    return pushed;
  }

  it("queues BiomeShopPhase before SelectBiomePhase and NewBattlePhase when fleeing on wave 10", async () => {
    await game.classicMode.startBattle(SpeciesId.BULBASAUR);
    game.scene.currentBattle.waveIndex = 10;
    (game.scene.arena as { biomeId: BiomeId }).biomeId = BiomeId.PLAINS;
    vi.spyOn(game.scene, "isNewBiome").mockReturnValue(true);

    const pushed = runGuaranteedFlee();

    expect(pushed).toContain("BattleEndPhase");
    expect(pushed).toContain("BiomeShopPhase");
    expect(pushed).toContain("SelectBiomePhase");
    expect(pushed).toContain("NewBattlePhase");
    expect(pushed.indexOf("BattleEndPhase")).toBeLessThan(pushed.indexOf("BiomeShopPhase"));
    expect(pushed.indexOf("BiomeShopPhase")).toBeLessThan(pushed.indexOf("SelectBiomePhase"));
    expect(pushed.indexOf("SelectBiomePhase")).toBeLessThan(pushed.indexOf("NewBattlePhase"));
  });

  it("does not queue BiomeShopPhase when fleeing on a non-checkpoint wave (wave 9)", async () => {
    await game.classicMode.startBattle(SpeciesId.BULBASAUR);
    game.scene.currentBattle.waveIndex = 9;
    (game.scene.arena as { biomeId: BiomeId }).biomeId = BiomeId.PLAINS;

    const pushed = runGuaranteedFlee();

    expect(pushed).toContain("BattleEndPhase");
    expect(pushed).not.toContain("BiomeShopPhase");
    expect(pushed).not.toContain("TheBargainPhase");
    expect(pushed).toContain("NewBattlePhase");
  });

  it("queues TheBargainPhase instead of BiomeShopPhase when fleeing on wave 10 in Abyss", async () => {
    await game.classicMode.startBattle(SpeciesId.BULBASAUR);
    game.scene.currentBattle.waveIndex = 10;
    (game.scene.arena as { biomeId: BiomeId }).biomeId = BiomeId.ABYSS;

    const pushed = runGuaranteedFlee();

    expect(pushed).toContain("TheBargainPhase");
    expect(pushed).not.toContain("BiomeShopPhase");
  });

  it("does not queue BiomeShopPhase on wave 10 in Daily Run", async () => {
    await game.classicMode.startBattle(SpeciesId.BULBASAUR);
    game.scene.currentBattle.waveIndex = 10;
    (game.scene.arena as { biomeId: BiomeId }).biomeId = BiomeId.PLAINS;
    vi.spyOn(game.scene.gameMode, "isDaily", "get").mockReturnValue(true);

    const pushed = runGuaranteedFlee();

    expect(pushed).not.toContain("BiomeShopPhase");
    expect(pushed).not.toContain("TheBargainPhase");
  });
});
