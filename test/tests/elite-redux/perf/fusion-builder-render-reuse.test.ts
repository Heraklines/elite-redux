import { Button } from "#enums/buttons";
import { SpeciesId } from "#enums/species-id";
import { UiMode } from "#enums/ui-mode";
import { GameManager } from "#test/framework/game-manager";
import type { FusionBuilderUiHandler } from "#ui/handlers/fusion-builder-ui-handler";
import Phaser from "phaser";
import { beforeAll, beforeEach, describe, expect, it, vi } from "vitest";

describe("Fusion Builder render reuses its display objects", () => {
  let phaserGame: Phaser.Game;
  let game: GameManager;

  beforeAll(() => {
    phaserGame = new Phaser.Game({ type: Phaser.HEADLESS });
  });
  beforeEach(() => {
    game = new GameManager(phaserGame);
  });

  async function open(started = false) {
    if (!started) {
      await game.classicMode.startBattle(SpeciesId.MACHOP, SpeciesId.GASTLY);
    }
    const [base, partner] = game.scene.getPlayerParty();
    await game.scene.ui.setMode(UiMode.FUSION_BUILDER, {
      base,
      partner,
      item: "dna",
      itemName: "DNA Splicer",
      onConfirm: () => {},
      onCancel: () => {},
    });
    const handler = game.scene.ui.getHandler<FusionBuilderUiHandler>();
    const dynamic = (handler as unknown as { dynamic: Phaser.GameObjects.Container }).dynamic;
    return { handler, dynamic };
  }

  // Text objects in the container (the test Text is a mock, so match by shape rather than instanceof).
  const isText = (o: unknown): o is Phaser.GameObjects.Text =>
    typeof (o as { setText?: unknown }).setText === "function" && typeof (o as { text?: unknown }).text === "string";

  /** Texts drawn by the last render, in draw order (the rest are hidden; the test Text mock has no visibility). */
  const drawnTexts = (handler: FusionBuilderUiHandler) =>
    (handler as unknown as { used: unknown[] }).used.filter(isText);

  /** What the player sees: the drawn texts in draw order. */
  const shown = (handler: FusionBuilderUiHandler) =>
    drawnTexts(handler).map(t => [t.x, t.y, t.text, t.style.fontSize, t.style.color, t.alpha]);

  const KEYS = [Button.DOWN, Button.RIGHT, Button.LEFT, Button.UP];

  it("repeated key presses add no Text objects and do not grow the container", async () => {
    const { handler, dynamic } = await open();
    for (const k of KEYS) {
      handler.processInput(k);
    }
    const textSpy = vi.spyOn(game.scene.add, "text");
    const children = dynamic.length;
    for (let i = 0; i < 3; i++) {
      for (const k of KEYS) {
        handler.processInput(k);
      }
    }
    expect(textSpy).not.toHaveBeenCalled();
    expect(dynamic.length).toBe(children);
  });

  it("moving the row cursor redraws only the texts whose content changes", async () => {
    const { handler, dynamic } = await open();
    // Warm up: visit every row so each row's cursor texts exist.
    for (const k of [Button.DOWN, Button.DOWN, Button.DOWN, Button.DOWN, Button.UP, Button.UP, Button.UP, Button.UP]) {
      handler.processInput(k);
    }
    const before = new Map(dynamic.list.filter(isText).map(t => [t, `${t.text}|${t.style.fontSize}|${t.style.color}`]));
    handler.processInput(Button.DOWN);
    // A changed string, size or colour on a reused Text re-draws its canvas and re-uploads its texture.
    const redrawn = drawnTexts(handler).filter(t => before.get(t) !== `${t.text}|${t.style.fontSize}|${t.style.color}`);
    // Call-order pooling shifted ~40 texts per cursor move; keyed by position only the moved cursor texts change.
    expect(drawnTexts(handler).length).toBeGreaterThan(30);
    expect(redrawn.length).toBeLessThanOrEqual(8);
  });

  it("a reused render shows exactly what a fresh render shows", async () => {
    const { handler, dynamic } = await open();
    for (const k of [...KEYS, Button.ACTION, Button.DOWN, Button.CANCEL, ...KEYS]) {
      handler.processInput(k);
    }
    const reused = shown(handler);

    // Same session state, drawn from scratch: drop every pooled object and render once.
    const h = handler as unknown as {
      texts: Map<string, unknown>;
      pool: { rect: unknown[]; win: unknown[] };
      render(): void;
    };
    dynamic.removeAll(true);
    h.texts.clear();
    h.pool = { rect: [], win: [] };
    h.render();
    expect(reused.length).toBeGreaterThan(30);
    expect(shown(handler)).toEqual(reused);
  });
});
