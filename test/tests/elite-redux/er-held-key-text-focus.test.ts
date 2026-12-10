import { Button } from "#enums/buttons";
import { GameManager } from "#test/framework/game-manager";
import Phaser from "phaser";
import { afterAll, afterEach, beforeAll, describe, expect, it, vi } from "vitest";

const RUN = process.env.ER_SCENARIO === "1";

// A held printable key must still be released when a text field takes focus mid-hold.
describe.runIf(RUN)("held key survives a text field taking focus", () => {
  let phaserGame: Phaser.Game;
  let game: GameManager;
  let domInput: HTMLInputElement | null = null;

  beforeAll(() => {
    phaserGame = new Phaser.Game({ type: Phaser.HEADLESS });
    game = new GameManager(phaserGame);
    // The scene's own listeners need a live battle phase; only the controller's bookkeeping is under test.
    game.scene.inputController.events.removeAllListeners();
  });
  afterAll(() => phaserGame.destroy(true));
  afterEach(() => {
    (document.activeElement as HTMLElement | null)?.blur?.();
    game.scene.inputController.deactivatePressedKey();
    vi.useRealTimers();
    domInput?.remove();
    domInput = null;
  });

  const SPACE = { key: " ", keyCode: 32 } as KeyboardEvent;
  const ARROW_UP = { key: "ArrowUp", keyCode: 38 } as KeyboardEvent;
  const lock = () => (game.scene.inputController as any).buttonLock as Button[];

  it("a repeat keydown after focus moves to a text field still lets the keyup clear the lock and the timer", () => {
    const ic = game.scene.inputController;
    ic.ensureKeyboardIsInit();
    vi.useFakeTimers({ toFake: ["setInterval", "clearInterval"] });

    ic.keyboardKeyDown(SPACE);
    expect(lock()).toEqual([Button.ACTION]);

    domInput = document.createElement("input");
    document.body.appendChild(domInput);
    domInput.focus();
    ic.keyboardKeyDown(SPACE); // browser auto-repeat while the text field has focus
    ic.keyboardKeyUp(SPACE);

    expect(lock()).toEqual([]);
    expect(vi.getTimerCount()).toBe(0);
  });

  it("releasing a key that is not held does not unlock a different held button", () => {
    const ic = game.scene.inputController;
    ic.ensureKeyboardIsInit();
    vi.useFakeTimers({ toFake: ["setInterval", "clearInterval"] });

    ic.keyboardKeyDown(SPACE);
    ic.keyboardKeyUp(ARROW_UP);

    expect(lock()).toEqual([Button.ACTION]);
  });
});
