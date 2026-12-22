/*
 * SPDX-FileCopyrightText: 2024-2026 Pagefault Games
 * SPDX-License-Identifier: AGPL-3.0-only
 */

import { Button } from "#enums/buttons";
import { SpeciesId } from "#enums/species-id";
import { UiMode } from "#enums/ui-mode";
import { GameManager } from "#test/framework/game-manager";
import Phaser from "phaser";
import { afterEach, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";

describe("Save and Quit warnings", () => {
  let phaserGame: Phaser.Game;
  let game: GameManager;

  beforeAll(() => {
    phaserGame = new Phaser.Game({ type: Phaser.HEADLESS });
  });

  beforeEach(() => {
    game = new GameManager(phaserGame);
  });

  afterEach(() => {
    vi.restoreAllMocks();
  });

  /** Picks Save and Quit mid-battle, answers Yes, and returns the menu handler. */
  const saveAndQuit = async () => {
    await game.classicMode.startBattle(SpeciesId.FEEBAS);
    const { ui, currentBattle } = game.scene;
    currentBattle.turn = 2;
    await ui.setOverlayMode(UiMode.MENU);
    const menu = ui.getHandler() as any;
    const SAVE_AND_QUIT = 8; // MenuOptions is private to the handler
    menu.setCursor(menu.menuOptions.indexOf(SAVE_AND_QUIT));
    ui.processInput(Button.ACTION);
    await vi.waitFor(() => expect(ui.getMode()).toBe(UiMode.CONFIRM));
    const confirm = ui.getHandler() as any;
    confirm.unblockInput();
    confirm.setCursor(0);
    ui.processInput(Button.ACTION);
    return menu;
  };

  it.each([
    ["a save that throws", () => Promise.reject(new Error("full"))],
    ["a refused cloud push", () => Promise.resolve(true)],
  ])("%s shows a warning that ACTION dismisses", async (_name, result) => {
    const save = vi.fn(result);
    game.scene.gameData.saveAll = save as any;
    game.scene.gameData.lastCloudSyncFailed = true;
    const reset = vi.spyOn(game.scene, "reset").mockImplementation(() => {});
    const menu = await saveAndQuit();
    const { ui } = game.scene;

    await vi.waitFor(() => expect(menu.awaitingActionInput).toBe(true));
    expect(ui.getMode()).toBe(UiMode.MENU);
    ui.processInput(Button.ACTION);
    expect(save).toHaveBeenCalledTimes(1);
    expect(menu.awaitingActionInput).toBe(false);
    if (_name === "a refused cloud push") {
      await vi.waitFor(() => expect(ui.getMode()).toBe(UiMode.LOADING));
    } else {
      expect(menu.menuMessageBoxContainer.visible).toBe(false);
      expect(reset).not.toHaveBeenCalled();
    }
  });
});
