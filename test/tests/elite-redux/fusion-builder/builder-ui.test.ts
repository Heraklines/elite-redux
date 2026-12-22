import type { ErFusionBuild } from "#data/elite-redux/fusion-builder";
import { Button } from "#enums/buttons";
import { SpeciesId } from "#enums/species-id";
import { UiMode } from "#enums/ui-mode";
import { GameManager } from "#test/framework/game-manager";
import type { FusionBuilderUiHandler } from "#ui/handlers/fusion-builder-ui-handler";
import Phaser from "phaser";
import { beforeAll, beforeEach, describe, expect, it } from "vitest";

describe("Fusion Builder M5: builder screen handler", () => {
  let phaserGame: Phaser.Game;
  let game: GameManager;

  beforeAll(() => {
    phaserGame = new Phaser.Game({ type: Phaser.HEADLESS });
  });
  beforeEach(() => {
    game = new GameManager(phaserGame);
  });

  async function open() {
    await game.classicMode.startBattle(SpeciesId.MACHOP, SpeciesId.GASTLY);
    const [base, partner] = game.scene.getPlayerParty();
    const calls: { confirm: [ErFusionBuild, boolean][]; cancel: number } = { confirm: [], cancel: 0 };
    await game.scene.ui.setMode(UiMode.FUSION_BUILDER, {
      base,
      partner,
      item: "dna",
      itemName: "DNA Splicer",
      onConfirm: (b: ErFusionBuild, swapped: boolean) => calls.confirm.push([b, swapped]),
      onCancel: () => calls.cancel++,
    });
    const handler = game.scene.ui.getHandler<FusionBuilderUiHandler>();
    return { handler, calls };
  }

  it("opens, redraws on every key without throwing, and B on an untouched build cancels", async () => {
    const { handler, calls } = await open();
    expect(handler.getSession()?.budget).toBe(9);
    for (const b of [Button.DOWN, Button.RIGHT, Button.LEFT, Button.UP]) {
      handler.processInput(b);
    }
    handler.processInput(Button.CANCEL);
    expect(calls.cancel).toBe(1);
  });

  it("the touch hint names the on-screen button labels, not keyboard keys", async () => {
    const { handler } = await open();
    game.scene.inputMethod = "touch";
    const hint = (handler as unknown as { controlsHint(): string }).controlsHint();
    expect(hint).toContain("Menu Fuse");
    expect(hint).not.toContain("Space");
  });

  it("B on a changed build asks first; No keeps the build, Yes leaves", async () => {
    const { handler, calls } = await open();
    handler.processInput(Button.RIGHT); // innates F -> E: spends a point
    const spent = handler.getSession()!.spent;
    expect(spent).toBeGreaterThan(0);
    handler.processInput(Button.CANCEL);
    expect(calls.cancel).toBe(0);
    handler.processInput(Button.ACTION); // cursor starts on No
    expect(calls.cancel).toBe(0);
    expect(handler.getSession()!.spent).toBe(spent);
    handler.processInput(Button.CANCEL);
    handler.processInput(Button.LEFT); // to Yes
    handler.processInput(Button.ACTION);
    expect(calls.cancel).toBe(1);
    expect(calls.confirm).toHaveLength(0);
  });

  it("Start with spare points asks, Yes fuses with the current build", async () => {
    const { handler, calls } = await open();
    handler.processInput(Button.MENU); // Start key: all F, 12 unused
    handler.processInput(Button.ACTION); // Yes
    expect(calls.confirm).toHaveLength(1);
    expect(calls.confirm[0][0].grades).toEqual([5, 5, 5, 5, 5]);
    expect(calls.confirm[0][1]).toBe(false);
  });

  it("No in the confirm box stays on the screen", async () => {
    const { handler, calls } = await open();
    handler.processInput(Button.MENU);
    handler.processInput(Button.RIGHT); // cursor to No
    handler.processInput(Button.ACTION);
    expect(calls.confirm).toHaveLength(0);
    expect(handler.getSession()).not.toBeNull();
  });

  // The reward screen opens the next surface with setModeWithoutClear, which never clears this handler.
  async function openWithoutClearNext(next: "cancel" | "confirm") {
    await game.classicMode.startBattle(SpeciesId.MACHOP, SpeciesId.GASTLY);
    const [base, partner] = game.scene.getPlayerParty();
    const ui = game.scene.ui;
    let next$: Promise<void> | null = null;
    const go = () => {
      next$ = ui.setModeWithoutClear(UiMode.MESSAGE);
    };
    await ui.setMode(UiMode.FUSION_BUILDER, {
      base,
      partner,
      item: "dna",
      itemName: "DNA Splicer",
      onConfirm: go,
      onCancel: go,
    });
    const handler = ui.getHandler<FusionBuilderUiHandler>();
    const container = (handler as unknown as { container: Phaser.GameObjects.Container }).container;
    expect(container.visible).toBe(true);
    if (next === "cancel") {
      handler.processInput(Button.CANCEL);
    } else {
      handler.processInput(Button.MENU);
      handler.processInput(Button.ACTION);
    }
    await next$;
    return { container, ui };
  }

  it("B hides the builder before the next screen opens", async () => {
    const { container, ui } = await openWithoutClearNext("cancel");
    expect(container.visible).toBe(false);
    expect(ui.getMode()).toBe(UiMode.MESSAGE);
  });

  it("confirming hides the builder before the next screen opens", async () => {
    const { container, ui } = await openWithoutClearNext("confirm");
    expect(container.visible).toBe(false);
    expect(ui.getMode()).toBe(UiMode.MESSAGE);
  });

  it("Start while a complete picker is open auto-closes the picker and opens confirm", async () => {
    const { handler, calls } = await open();
    handler.processInput(Button.RIGHT); // innates F -> E (auto-selects valid picks)
    handler.processInput(Button.ACTION); // open innates picker (already complete)
    expect(handler.getSession()?.picker).not.toBeNull();
    handler.processInput(Button.MENU); // Start closes complete picker and asks/confirms
    expect(handler.getSession()?.picker).toBeNull();
    handler.processInput(Button.ACTION); // Yes in confirm box (if spare points prompt opened)
    expect(calls.confirm).toHaveLength(1);
  });

  it("Start while an incomplete picker is open reports an explicit error reason instead of failing silently", async () => {
    const { handler, calls } = await open();
    handler.processInput(Button.RIGHT); // innates F -> E
    handler.processInput(Button.ACTION); // open innates picker
    handler.processInput(Button.ACTION); // deselect first picked innate -> picker incomplete
    handler.processInput(Button.MENU); // Start rejected with reason
    expect(calls.confirm).toHaveLength(0);
    const err = (handler as unknown as { errorText: string | null }).errorText;
    expect(err).toBeTruthy();
    expect(err).toContain("Cannot fuse: Finish picking");
  });

  it("Start when over budget reports an explicit over-budget error reason", async () => {
    const { handler, calls } = await open();
    // Push multiple rows to A so we exceed the 9-point budget
    for (let row = 0; row < 4; row++) {
      for (let i = 0; i < 5; i++) {
        handler.processInput(Button.RIGHT);
      }
      handler.processInput(Button.DOWN);
    }
    expect(handler.getSession()!.over).toBe(true);
    handler.processInput(Button.MENU);
    expect(calls.confirm).toHaveLength(0);
    const err = (handler as unknown as { errorText: string | null }).errorText;
    expect(err).toBeTruthy();
    expect(err).toContain("Over budget");
  });
});
