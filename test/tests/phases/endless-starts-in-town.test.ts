import { resetErEndlessContinuation } from "#data/elite-redux/er-endless-continuation";
import { SpeciesId } from "#enums/species-id";
import { EndlessContinuationPhase } from "#phases/endless-continuation-phase";
import { GameManager } from "#test/framework/game-manager";
import Phaser from "phaser";
import { afterEach, beforeAll, describe, expect, it, vi } from "vitest";

describe("Phases - entering Endless", () => {
  let phaserGame: Phaser.Game;

  beforeAll(() => {
    phaserGame = new Phaser.Game({ type: Phaser.HEADLESS });
  });

  afterEach(() => resetErEndlessContinuation());

  it("moves to the new biome before creating the next wave", async () => {
    const game = new GameManager(phaserGame);
    await game.classicMode.startBattle(SpeciesId.MAGIKARP);
    vi.spyOn(game.scene.ui, "fadeOut").mockResolvedValue();
    vi.spyOn(game.scene.ui, "fadeIn").mockResolvedValue();
    vi.spyOn(game.scene.ui, "showEndlessRiftReceived").mockResolvedValue(undefined as never);
    const pm = game.scene.phaseManager;
    pm.clearAllPhases();
    const phase = new EndlessContinuationPhase();
    vi.spyOn(phase, "end").mockImplementation(() => {});

    await (phase as unknown as { enterEndless: () => Promise<void> }).enterEndless();

    const order: string[] = [];
    while (!order.includes("SwitchBiomePhase") || !order.includes("NewBattlePhase")) {
      pm.shiftPhase();
      order.push(pm.getCurrentPhase().phaseName);
    }
    expect(order.indexOf("SwitchBiomePhase")).toBeLessThan(order.indexOf("NewBattlePhase"));
  });
});
