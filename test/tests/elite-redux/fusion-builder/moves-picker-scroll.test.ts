import { Button } from "#enums/buttons";
import { SpeciesId } from "#enums/species-id";
import { UiMode } from "#enums/ui-mode";
import { GameManager } from "#test/framework/game-manager";
import type { FusionBuilderUiHandler } from "#ui/handlers/fusion-builder-ui-handler";
import Phaser from "phaser";
import { beforeAll, beforeEach, describe, expect, it } from "vitest";

describe("Fusion Builder: grade D move picker", () => {
  let phaserGame: Phaser.Game;
  let game: GameManager;

  beforeAll(() => {
    phaserGame = new Phaser.Game({ type: Phaser.HEADLESS });
  });
  beforeEach(() => {
    game = new GameManager(phaserGame);
  });

  it("Moltres + Torkoal: scrolling the whole list and toggling picks never throws or stalls", async () => {
    await game.classicMode.startBattle(SpeciesId.MOLTRES, SpeciesId.TORKOAL);
    const [base, partner] = game.scene.getPlayerParty();
    await game.scene.ui.setMode(UiMode.FUSION_BUILDER, {
      base,
      partner,
      item: "scrap",
      itemName: "Scrap Splicer",
      onConfirm: () => {},
      onCancel: () => {},
    });
    const handler = game.scene.ui.getHandler<FusionBuilderUiHandler>();
    const session = handler.getSession()!;
    session.cursorRow = 3;
    for (let i = 0; i < 1; i++) {
      handler.processInput(Button.RIGHT); // moves F -> D (E is not offered)
    }
    expect(session.grades[3]).toBe(3);
    handler.processInput(Button.ACTION);
    expect(session.picker?.part).toBe("moves");
    const n = session.pickerEntries().length;
    const t0 = Date.now();
    for (let i = 0; i < n * 2 + 5; i++) {
      handler.processInput(Button.DOWN);
      handler.processInput(Button.ACTION);
    }
    for (let i = 0; i < n + 3; i++) {
      handler.processInput(Button.UP);
    }
    expect(session.build_moves().length).toBeLessThanOrEqual(4);
    expect(Date.now() - t0).toBeLessThan(20000);
    handler.processInput(Button.CANCEL);
    expect(session.picker).toBeNull();
  });
});
