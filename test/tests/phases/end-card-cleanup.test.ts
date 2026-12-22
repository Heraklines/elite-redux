/*
 * SPDX-FileCopyrightText: 2024-2026 Pagefault Games
 * SPDX-License-Identifier: AGPL-3.0-only
 */

import { PostGameOverPhase } from "#phases/post-game-over-phase";
import { GameManager } from "#test/framework/game-manager";
import Phaser from "phaser";
import { afterEach, beforeAll, describe, expect, it, vi } from "vitest";

describe("end card cleanup", () => {
  let phaserGame: Phaser.Game;

  beforeAll(() => {
    phaserGame = new Phaser.Game({ type: Phaser.HEADLESS });
  });

  afterEach(() => {
    vi.restoreAllMocks();
  });

  it("removes the card, its title and the difficulty label", async () => {
    const game = new GameManager(phaserGame);
    const { ui, gameData } = game.scene;
    vi.spyOn(ui, "fadeOut").mockResolvedValue(undefined as never);
    vi.spyOn(ui, "getMessageHandler").mockReturnValue({ bg: { setVisible: () => {} } } as never);
    vi.spyOn(gameData, "saveAll").mockReturnValue(new Promise(() => {}));
    const card = { destroy: vi.fn() };
    const title = { destroy: vi.fn() };
    const difficulty = { destroy: vi.fn() };

    new PostGameOverPhase(0, { endCard: card, text: title, difficultyText: difficulty } as never).start();

    await vi.waitFor(() => expect(gameData.saveAll).toHaveBeenCalled());
    for (const object of [card, title, difficulty]) {
      expect(object.destroy).toHaveBeenCalled();
    }
  });
});
