// The five settings screens hold ~43 MB of Text canvases, so their rows are built on first show, not at boot.
import { UiMode } from "#enums/ui-mode";
import { SettingKeys } from "#system/settings";
import { GameManager } from "#test/framework/game-manager";
import Phaser from "phaser";
import { beforeAll, beforeEach, describe, expect, it } from "vitest";

describe("Settings screens build lazily", () => {
  let phaserGame: Phaser.Game;
  let game: GameManager;

  beforeAll(() => {
    phaserGame = new Phaser.Game({ type: Phaser.HEADLESS });
  });

  beforeEach(() => {
    game = new GameManager(phaserGame);
  });

  const handler = (mode: UiMode): any => game.scene.ui.handlers[mode];

  it("holds no option rows after boot, whatever inputs-controller does", () => {
    for (const mode of [UiMode.SETTINGS, UiMode.SETTINGS_DISPLAY, UiMode.SETTINGS_AUDIO]) {
      expect(handler(mode).settingLabels).toHaveLength(0);
      expect(handler(mode).optionValueLabels).toHaveLength(0);
    }
    for (const mode of [UiMode.SETTINGS_GAMEPAD, UiMode.SETTINGS_KEYBOARD]) {
      expect(handler(mode).built).toBe(false);
      expect(Object.keys(handler(mode).layout).filter(k => !k.startsWith("no"))).toHaveLength(0);
    }

    // inputs-controller calls these on the closed screens; they must neither throw nor force a build.
    const ic = game.scene.inputController;
    expect(() => ic.initChosenGamepad()).not.toThrow();
    expect(() => ic.initChosenLayoutKeyboard()).not.toThrow();
    expect(() => ic.setupKeyboard()).not.toThrow();
    expect(handler(UiMode.SETTINGS_GAMEPAD).built).toBe(false);
    expect(handler(UiMode.SETTINGS_KEYBOARD).built).toBe(false);
  });

  it("builds every row, with saved values selected, on first show", async () => {
    game.scene.gameData.saveSetting(SettingKeys.Game_Speed, 3);
    await game.scene.ui.setMode(UiMode.SETTINGS_DISPLAY);
    const display = handler(UiMode.SETTINGS_DISPLAY);
    expect(display.settingLabels).toHaveLength(display.settings.length);
    expect(display.optionValueLabels).toHaveLength(display.settings.length);
    display.settings.forEach((setting, s) => {
      expect(display.optionValueLabels[s]).toHaveLength(setting.options.length);
      expect(display.optionCursors[s]).toBeLessThan(setting.options.length);
    });

    await game.scene.ui.setMode(UiMode.SETTINGS);
    const general = handler(UiMode.SETTINGS);
    expect(general.optionValueLabels).toHaveLength(general.settings.length);
    const speed = general.settings.findIndex(s => s.key === SettingKeys.Game_Speed);
    expect(general.optionCursors[speed]).toBe(3);
  });

  it("builds the gamepad and keyboard layouts on first show", async () => {
    for (const mode of [UiMode.SETTINGS_GAMEPAD, UiMode.SETTINGS_KEYBOARD]) {
      await game.scene.ui.setMode(mode);
      const h = handler(mode);
      expect(h.built).toBe(true);
      const padTypes = new Set<string>(h.configs.map(c => c.padType));
      expect(Object.keys(h.layout).filter(k => !k.startsWith("no"))).toHaveLength(padTypes.size);
    }
  });

  it("opens the keyboard and gamepad screens after the keyboard was set up while they were closed", async () => {
    game.scene.inputController.setupKeyboard();
    await game.scene.ui.setMode(UiMode.SETTINGS_KEYBOARD);
    await game.scene.ui.setMode(UiMode.SETTINGS_GAMEPAD);
    expect(handler(UiMode.SETTINGS_KEYBOARD).built).toBe(true);
    expect(handler(UiMode.SETTINGS_GAMEPAD).built).toBe(true);
  });
});
