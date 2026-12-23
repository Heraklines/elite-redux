/*
 * SPDX-FileCopyrightText: 2024-2026 Pagefault Games
 *
 * SPDX-License-Identifier: AGPL-3.0-only
 */

// Phones no longer prefetch every biome background after the title screen, so the route map must load a
// missing thumbnail itself instead of showing a plain placeholder for the rest of the session.

import { BiomeId } from "#enums/biome-id";
import { SpeciesId } from "#enums/species-id";
import { UiMode } from "#enums/ui-mode";
import { GameManager } from "#test/framework/game-manager";
import Phaser from "phaser";
import { beforeAll, beforeEach, describe, expect, it, vi } from "vitest";

describe("ER route map loads missing biome thumbnails", () => {
  let phaserGame: Phaser.Game;
  let game: GameManager;

  beforeAll(() => {
    phaserGame = new Phaser.Game({ type: Phaser.HEADLESS });
  });
  beforeEach(() => {
    game = new GameManager(phaserGame);
  });

  it("requests the background of an onward biome whose texture is missing", async () => {
    await game.classicMode.startBattle(SpeciesId.MAGIKARP);
    expect(game.scene.textures.exists("cave_bg")).toBe(false);
    const image = vi.spyOn(game.scene.load, "image");
    await game.scene.ui.setMode(UiMode.ER_MAP, {
      nodes: [{ biome: BiomeId.CAVE, revealed: true }],
      onSelect: () => {},
    });
    expect(image.mock.calls.some(([key]) => key === "cave_bg")).toBe(true);
  });
});
