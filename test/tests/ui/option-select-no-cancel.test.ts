import { Button } from "#enums/buttons";
import { SpeciesId } from "#enums/species-id";
import { UiMode } from "#enums/ui-mode";
import { MoodyCoordinatorChoicePhase } from "#phases/moody-coordinator-choice-phase";
import { GameManager } from "#test/framework/game-manager";
import type { AbstractOptionSelectUiHandler } from "#ui/abstract-option-select-ui-handler";
import Phaser from "phaser";
import { beforeAll, beforeEach, describe, expect, it, vi } from "vitest";

describe("UI - option menus without a cancel", () => {
  let phaserGame: Phaser.Game;
  let game: GameManager;

  beforeAll(() => {
    phaserGame = new Phaser.Game({ type: Phaser.HEADLESS });
  });

  beforeEach(() => {
    game = new GameManager(phaserGame);
  });

  it("does nothing on B in a scrolling menu", async () => {
    await game.classicMode.startBattle(SpeciesId.MAGIKARP);
    const handler = vi.fn(() => true);
    const options = Array.from({ length: 10 }, (_, i) => ({ label: `${i}`, handler }));
    await game.scene.ui.setMode(UiMode.OPTION_SELECT, { options, maxOptions: 8, noCancel: true });
    const menu = game.scene.ui.getHandler() as AbstractOptionSelectUiHandler;

    expect(menu.processInput(Button.CANCEL)).toBe(false);
    expect(handler).not.toHaveBeenCalled();
    expect(game.scene.ui.getMode()).toBe(UiMode.OPTION_SELECT);
  });

  it("does not let B pick Hunter's Mark's last reward", async () => {
    await game.classicMode.startBattle(SpeciesId.MAGIKARP);
    const resolve = vi.fn();
    vi.spyOn(game.scene.ui, "showText").mockImplementation((_text, _delay, callback) => callback?.());
    const phase = new MoodyCoordinatorChoicePhase(["mega-capsule", "tera-orb"] as never, resolve);
    const setMode = vi.spyOn(game.scene.ui, "setMode");
    phase.start();
    await setMode.mock.results[0].value;
    const menu = game.scene.ui.getHandler() as AbstractOptionSelectUiHandler;
    menu.processInput(Button.CANCEL);

    expect(resolve).not.toHaveBeenCalled();
    expect(game.scene.ui.getMode()).toBe(UiMode.OPTION_SELECT);
  });
});
