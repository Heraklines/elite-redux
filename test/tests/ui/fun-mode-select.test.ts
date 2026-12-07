import {
  DEFAULT_FUN_MODE_CONFIG,
  type FunModeConfig,
  getFunModeConfig,
  resetFunModeConfig,
} from "#data/elite-redux/er-fun-mode";
import { Button } from "#enums/buttons";
import { UiMode } from "#enums/ui-mode";
import { GameManager } from "#test/framework/game-manager";
import { FUN_MODE_OPTION_COUNT, type FunModeSelectUiHandler } from "#ui/handlers/fun-mode-select-ui-handler";
import { loadLastFunModeConfig, saveLastFunModeConfig } from "#utils/data";
import Phaser from "phaser";
import { afterEach, beforeAll, beforeEach, describe, expect, it } from "vitest";

describe("UI - Fun Mode select", () => {
  let phaserGame: Phaser.Game;
  let game: GameManager;

  beforeAll(() => {
    phaserGame = new Phaser.Game({ type: Phaser.HEADLESS });
  });

  beforeEach(async () => {
    game = new GameManager(phaserGame);
    resetFunModeConfig();
    if (game.scene.ui.getMode() === UiMode.FUN_MODE_SELECT) {
      game.scene.ui.getHandler().clear();
    }
    await game.scene.ui.setMode(UiMode.FUN_MODE_SELECT);
  });

  afterEach(() => {
    resetFunModeConfig();
    for (let index = localStorage.length - 1; index >= 0; index--) {
      const key = localStorage.key(index);
      if (key?.startsWith("lastFunMode_")) {
        localStorage.removeItem(key);
      }
    }
  });

  it("shows a fresh configuration with every modifier disabled", () => {
    expect(getFunModeConfig()).toEqual(DEFAULT_FUN_MODE_CONFIG);
  });

  it("uses Enter to focus START without rotating the selected rule", () => {
    const handler = game.scene.ui.getHandler<FunModeSelectUiHandler>();
    const state = handler as unknown as { config: FunModeConfig; startRegionOption: number };
    const difficulty = state.config.difficulty;

    expect(handler.getCursor()).toBe(0);
    expect(handler.processInput(Button.SUBMIT)).toBe(true);
    expect(handler.getCursor()).toBe(FUN_MODE_OPTION_COUNT);
    expect(state.config.difficulty).toBe(difficulty);
    expect(state.startRegionOption).toBe(0);
  });

  it("still focuses literal START when a saved setup exists", () => {
    saveLastFunModeConfig({ ...DEFAULT_FUN_MODE_CONFIG, randomizePokemon: true });
    const handler = game.scene.ui.getHandler<FunModeSelectUiHandler>();
    const state = handler as unknown as { startRegionOption: number; startText: Phaser.GameObjects.Text };

    expect(handler.processInput(Button.SUBMIT)).toBe(true);
    expect(handler.getCursor()).toBe(FUN_MODE_OPTION_COUNT);
    expect(state.startRegionOption).toBe(0);
    expect(state.startText.text).toBe("START");
  });

  it("uses a compact caption when switching to Last Setup", () => {
    saveLastFunModeConfig({ ...DEFAULT_FUN_MODE_CONFIG, randomizePokemon: true });
    const handler = game.scene.ui.getHandler<FunModeSelectUiHandler>();
    const state = handler as unknown as { startRegionOption: number; startText: Phaser.GameObjects.Text };

    expect(handler.processInput(Button.SUBMIT)).toBe(true);
    expect(handler.processInput(Button.RIGHT)).toBe(true);
    expect(state.startRegionOption).toBe(1);
    expect(state.startText.text).toBe("LAST SETUP");
  });

  it("keeps the action button assigned to changing rules", () => {
    const handler = game.scene.ui.getHandler<FunModeSelectUiHandler>();
    const state = handler as unknown as { config: FunModeConfig };

    expect(handler.processInput(Button.ACTION)).toBe(true);
    expect(handler.getCursor()).toBe(0);
    // Option 0 in FunModeSelectUiHandler is now debugMode (fun-mode-select-ui-handler.ts:35).
    expect(state.config.debugMode).toBe(true);
    expect(handler.processInput(Button.SUBMIT)).toBe(true);
    expect(handler.getCursor()).toBe(FUN_MODE_OPTION_COUNT);
  });

  it("never remembers Debug in the last setup, on save or on load", () => {
    const handler = game.scene.ui.getHandler<FunModeSelectUiHandler>();
    const state = handler as unknown as { config: FunModeConfig; applyLastSetup(): boolean };

    // Load: a setup saved before this rule (with Debug on) comes back with Debug off.
    saveLastFunModeConfig({ ...DEFAULT_FUN_MODE_CONFIG, randomizePokemon: true, debugMode: true });
    expect(state.applyLastSetup()).toBe(true);
    expect(state.config.debugMode).toBe(false);
    expect(state.config.randomizePokemon).toBe(true);

    // Save: starting with Debug on remembers the other choices but not Debug.
    state.config = { ...state.config, debugMode: true };
    expect(handler.processInput(Button.SUBMIT)).toBe(true);
    expect(handler.getCursor()).toBe(FUN_MODE_OPTION_COUNT);
    handler.processInput(Button.ACTION);
    expect(getFunModeConfig().debugMode, "this run is still Debug").toBe(true);
    expect(loadLastFunModeConfig()?.debugMode).toBe(false);
    expect(loadLastFunModeConfig()?.randomizePokemon).toBe(true);
  });

  it("[F] Filter reaches the screen through the real key dispatcher, and Stats steps back", () => {
    // F arrives as CYCLE_FORM, which ui-inputs swallowed unless the active screen is whitelisted.
    const handler = game.scene.ui.getHandler<FunModeSelectUiHandler>();
    const state = handler as unknown as { activeCategory: string };
    expect(state.activeCategory).toBe("all");

    game.scene.uiInputs.buttonCycleOption(Button.CYCLE_FORM);
    const afterForward = state.activeCategory;
    expect(afterForward, "F moves to the next filter category").not.toBe("all");

    game.scene.uiInputs.buttonGoToFilter(Button.STATS);
    expect(state.activeCategory, "Stats steps back to the previous category").toBe("all");
  });

  it("R does not silently replace the current choices with the last setup", () => {
    // Joining the cycle-key whitelist made R reach this screen; it must not apply Last Setup.
    saveLastFunModeConfig({ ...DEFAULT_FUN_MODE_CONFIG, randomizePokemon: true });
    const handler = game.scene.ui.getHandler<FunModeSelectUiHandler>();
    const state = handler as unknown as { config: FunModeConfig };
    const before = { ...state.config };
    game.scene.uiInputs.buttonCycleOption(Button.CYCLE_SHINY);
    expect(state.config).toEqual(before);
  });
});
