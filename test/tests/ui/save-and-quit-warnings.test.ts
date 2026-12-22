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
  }, 90_000);

  beforeEach(() => {
    game = new GameManager(phaserGame);
  }, 90_000);

  afterEach(() => {
    vi.restoreAllMocks();
  }, 90_000);

  /** Picks Save and Quit mid-battle, answers Yes, and returns the menu handler. */
  const saveAndQuit = async (save: () => Promise<boolean>) => {
    await game.classicMode.startBattle(SpeciesId.FEEBAS);
    // Mocked only now: starting the battle saves too.
    game.scene.gameData.saveAll = save;
    const { ui, currentBattle } = game.scene;
    currentBattle.turn = 2;
    await ui.setOverlayMode(UiMode.MENU);
    const menu = ui.getHandler() as any;
    // The test framework's ui.showText runs callbacks at once; send prompts to the real menu text box.
    vi.spyOn(ui, "showText").mockImplementation((text, delay, callback, callbackDelay, prompt) => {
      if (prompt) {
        menu.showText(text, delay, callback, callbackDelay, prompt);
      } else {
        callback?.();
      }
    });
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
  ])(
    "%s shows a warning that ACTION dismisses",
    async (_name, result) => {
      const save = vi.fn(result);
      game.scene.gameData.lastCloudSyncFailed = true;
      const reset = vi.spyOn(game.scene, "reset").mockImplementation(() => {});
      const menu = await saveAndQuit(save);
      const { ui } = game.scene;

      await vi.waitFor(() => expect(menu.awaitingActionInput).toBe(true), { timeout: 15_000 });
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
    },
    90_000,
  );

  it("drops a warning that is still typing when the menu closes", async () => {
    game.scene.gameData.lastCloudSyncFailed = true;
    const menu = await saveAndQuit(() => Promise.resolve(true));
    await vi.waitFor(() => expect(menu.isTextAnimationInProgress()).toBe(true));
    const typing = menu.textTimer;
    await game.scene.ui.revertMode();
    expect(typing.hasDispatched).toBe(true); // removed, not just forgotten
    expect(menu.textTimer).toBeNull();
    expect(menu.awaitingActionInput).toBe(false);
  }, 90_000);
});
