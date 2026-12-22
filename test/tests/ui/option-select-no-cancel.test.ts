import { Button } from "#enums/buttons";
import { SpeciesId } from "#enums/species-id";
import { UiMode } from "#enums/ui-mode";
import { ErCrossroadsPhase } from "#phases/er-crossroads-phase";
import { ErDexNavPhase } from "#phases/er-dex-nav-phase";
import { ErStormglassPickerPhase } from "#phases/er-stormglass-picker-phase";
import { MoodyCoordinatorChoicePhase } from "#phases/moody-coordinator-choice-phase";
import { SelectMagicCardPhase } from "#phases/select-magic-card-phase";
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

  it("still picks the last row on B when cancel is offered", async () => {
    await game.classicMode.startBattle(SpeciesId.MAGIKARP);
    const first = vi.fn(() => true);
    const last = vi.fn(() => true);
    await game.scene.ui.setMode(UiMode.OPTION_SELECT, {
      options: [
        { label: "Yes", handler: first },
        { label: "Cancel", handler: last },
      ],
    });
    (game.scene.ui.getHandler() as AbstractOptionSelectUiHandler).processInput(Button.CANCEL);

    expect(last).toHaveBeenCalledOnce();
    expect(first).not.toHaveBeenCalled();
  });

  it.each([
    ["Crossroads", UiMode.OPTION_SELECT, () => new ErCrossroadsPhase().start()],
    ["Dex Nav", UiMode.OPTION_SELECT, () => new ErDexNavPhase().start()],
    ["Stormglass", UiMode.OPTION_SELECT, () => new ErStormglassPickerPhase().start()],
    ["Magic Card", UiMode.MENU_OPTION_SELECT, () => new SelectMagicCardPhase(5).start()],
  ])("keeps the %s menu open on B", async (_name, mode, open) => {
    await game.classicMode.startBattle(SpeciesId.MAGIKARP);
    vi.spyOn(game.scene.arena, "getErDexNavSpeciesPool").mockReturnValue([SpeciesId.PIDGEY, SpeciesId.RATTATA]);
    vi.spyOn(game.scene.ui, "showText").mockImplementation((_text, _delay, callback) => callback?.());
    open();
    await vi.waitFor(() => expect(game.scene.ui.getMode()).toBe(mode));
    const menu = game.scene.ui.getHandler() as AbstractOptionSelectUiHandler;
    // Some of these menus ignore input for a moment after opening, which would hide a missing flag.
    menu.unblockInput();

    expect(menu.processInput(Button.CANCEL)).toBe(false);
    expect(game.scene.ui.getMode()).toBe(mode);
  });

  // The co-op Crossroads screens need a live session, so check what they ask the UI to open.
  it.each(["coopOwnerFlow", "coopWatchFlow"])("opens the co-op Crossroads menu from %s without cancel", async flow => {
    await game.classicMode.startBattle(SpeciesId.MAGIKARP);
    const phase = new ErCrossroadsPhase() as any;
    vi.spyOn(phase, "boundaryStillLive").mockReturnValue(true);
    vi.spyOn(phase, "requireCoopSourceWave").mockReturnValue(1);
    vi.spyOn(game.scene.ui, "showText").mockImplementation(() => {});
    const setMode = vi.spyOn(game.scene.ui, "setModeBoundedWhen").mockReturnValue(new Promise(() => {}));
    void phase[flow](0);

    expect(setMode).toHaveBeenCalledWith(
      UiMode.OPTION_SELECT,
      expect.anything(),
      expect.anything(),
      expect.objectContaining({ noCancel: true }),
    );
  });
});
