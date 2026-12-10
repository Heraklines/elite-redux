import type { InputsController } from "#app/inputs-controller";
import { UiInputs } from "#app/ui-inputs";
import { SpeciesId } from "#enums/species-id";
import { UiMode } from "#enums/ui-mode";
import { GameManager } from "#test/framework/game-manager";
import Phaser from "phaser";
import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";

describe("Menu button during a battle", () => {
  let phaserGame: Phaser.Game;
  let game: GameManager;

  beforeAll(() => {
    phaserGame = new Phaser.Game({ type: Phaser.HEADLESS });
  });

  beforeEach(() => {
    game = new GameManager(phaserGame);
  });

  afterAll(() => {
    phaserGame.destroy(true);
  });

  it.each([UiMode.COMMAND, UiMode.FIGHT, UiMode.BALL, UiMode.TARGET_SELECT])(
    "opens the pause menu from %s",
    async mode => {
      await game.classicMode.startBattle(SpeciesId.GARCHOMP);
      vi.spyOn(game.scene.ui, "getMode").mockReturnValue(mode);
      const overlay = vi.spyOn(game.scene.ui, "setOverlayMode").mockResolvedValue();

      new UiInputs({ events: new Phaser.Events.EventEmitter() } as unknown as InputsController).buttonMenu();

      expect(overlay).toHaveBeenCalledWith(UiMode.MENU);
    },
  );
});
