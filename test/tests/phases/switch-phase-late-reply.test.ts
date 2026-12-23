import * as coopRuntime from "#data/elite-redux/coop/coop-runtime";
import { SpeciesId } from "#enums/species-id";
import { SwitchType } from "#enums/switch-type";
import { GameManager } from "#test/framework/game-manager";
import Phaser from "phaser";
import { beforeAll, describe, expect, it, vi } from "vitest";

describe("Phases - late co-op switch choice", () => {
  let phaserGame: Phaser.Game;

  beforeAll(() => {
    phaserGame = new Phaser.Game({ type: Phaser.HEADLESS });
  });

  it("does not end the phase that replaced the watcher", async () => {
    const game = new GameManager(phaserGame);
    await game.classicMode.startBattle(SpeciesId.MAGIKARP, SpeciesId.FEEBAS);
    let reply!: (choice: { choice: number }) => void;
    const choice = new Promise<{ choice: number }>(resolve => (reply = resolve));
    // Field slot 0 belongs to the host, so a guest only watches.
    vi.spyOn(game.scene.gameMode, "isCoop", "get").mockReturnValue(true);
    vi.spyOn(coopRuntime, "getCoopController").mockReturnValue({ role: "guest" } as never);
    vi.spyOn(coopRuntime, "getCoopInteractionRelay").mockReturnValue({
      awaitInteractionChoice: () => choice,
    } as never);
    vi.spyOn(coopRuntime, "getCoopNetcodeMode").mockReturnValue("lockstep");

    const pm = game.scene.phaseManager;
    const watcher = pm.create("SwitchPhase", SwitchType.SWITCH, 0, false, false);
    pm.clearAllPhases();
    pm.pushPhase(watcher);
    pm.pushNew("TurnEndPhase");
    pm.shiftPhase();
    watcher.start();
    pm.shiftPhase();
    const setMode = vi.spyOn(game.scene.ui, "setMode");

    reply({ choice: 1 });
    await choice;
    await new Promise(resolve => setTimeout(resolve, 100));

    expect(pm.getCurrentPhase().phaseName).toBe("TurnEndPhase");
    expect(pm.hasPhaseOfType("SwitchSummonPhase")).toBe(false);
    expect(setMode).not.toHaveBeenCalled();
  });
});
