import { fusionDev, fusionItemForBudget, grantFusionItem } from "#app/dev-tools/fusion-dev";
import Overrides from "#app/overrides";
import { FUSION_BUDGETS } from "#data/elite-redux/fusion-builder";
import { Button } from "#enums/buttons";
import { MysteryEncounterType } from "#enums/mystery-encounter-type";
import { SpeciesId } from "#enums/species-id";
import { UiMode } from "#enums/ui-mode";
import { GameManager } from "#test/framework/game-manager";
import type { FusionBuilderUiHandler } from "#ui/handlers/fusion-builder-ui-handler";
import Phaser from "phaser";
import { beforeAll, beforeEach, describe, expect, it, vi } from "vitest";

describe("Fusion Builder dev tools", () => {
  let phaserGame: Phaser.Game;
  let game: GameManager;

  beforeAll(() => {
    phaserGame = new Phaser.Game({ type: Phaser.HEADLESS });
  });
  beforeEach(() => {
    game = new GameManager(phaserGame);
  });

  it("each budget maps to its own item and budget; anything else throws", () => {
    for (const [budget, kind] of [
      [8, "scrap"],
      [12, "dna"],
      [15, "machine"],
    ] as const) {
      const { func, kind: k } = fusionItemForBudget(budget);
      expect(k).toBe(kind);
      const type = func();
      expect(type.kind).toBe(kind);
      expect(type.budget).toBe(budget);
      expect(FUSION_BUDGETS[kind]).toBe(budget);
    }
    expect(() => fusionItemForBudget(10)).toThrow();
  });

  /** Keep the queued phases from running once the dev call ends the current phase. */
  function freezeCurrentPhase() {
    (game.scene.phaseManager.getCurrentPhase() as unknown as { end: () => void }).end = () => {};
  }

  it("grant queues a reward screen with only that splicer, then the next wave", async () => {
    await game.classicMode.startBattle(SpeciesId.MACHOP, SpeciesId.GASTLY);
    freezeCurrentPhase();
    grantFusionItem(15);
    const pm = game.scene.phaseManager;
    let settings: { guaranteedModifierTypeFuncs?: (() => { budget?: number })[]; fillRemaining?: boolean } | undefined;
    expect(
      pm.hasPhaseOfType("SelectModifierPhase", p => {
        settings = (p as unknown as { customModifierSettings: typeof settings }).customModifierSettings;
        return true;
      }),
    ).toBe(true);
    expect(pm.hasPhaseOfType("NewBattlePhase")).toBe(true);
    expect(settings?.guaranteedModifierTypeFuncs).toHaveLength(1);
    expect(settings?.guaranteedModifierTypeFuncs?.[0]().budget).toBe(15);
    expect(settings?.fillRemaining).toBe(false);
  });

  it("event arms the Splicer Machine for the next wave and skips the wave gate once", async () => {
    await game.classicMode.startBattle(SpeciesId.MACHOP, SpeciesId.GASTLY);
    freezeCurrentPhase();
    // The test framework makes these getter-only; the dev tool writes them like the game does.
    for (const key of [
      "MYSTERY_ENCOUNTER_OVERRIDE",
      "MYSTERY_ENCOUNTER_RATE_OVERRIDE",
      "DISABLE_STANDARD_TRAINERS_OVERRIDE",
    ]) {
      Object.defineProperty(Overrides, key, { value: null, writable: true, configurable: true });
    }
    fusionDev.event();
    expect(Overrides.MYSTERY_ENCOUNTER_OVERRIDE).toBe(MysteryEncounterType.ER_SPLICER_MACHINE);
    expect(game.scene.isMysteryEncounterValidForWave(0 as never, 11)).toBe(true); // an x1 wave is normally never valid
    expect(game.scene.isMysteryEncounterValidForWave(0 as never, 11)).toBe(false); // one-shot
    expect(Overrides.MYSTERY_ENCOUNTER_RATE_OVERRIDE).toBe(256);
  });

  it("fuse opens the builder with the chosen budget on the two mons", async () => {
    await game.classicMode.startBattle(SpeciesId.MACHOP, SpeciesId.GASTLY);
    for (const budget of [8, 12, 15]) {
      await game.scene.ui.setMode(UiMode.MESSAGE);
      fusionDev.fuse(0, 1, budget);
      await vi.waitFor(() => expect(game.scene.ui.getMode()).toBe(UiMode.FUSION_BUILDER));
      expect(game.scene.ui.getMode()).toBe(UiMode.FUSION_BUILDER);
      expect(game.scene.ui.getHandler<FusionBuilderUiHandler>().getSession()?.budget).toBe(budget);
    }
    expect(() => fusionDev.fuse(0, 0, 8)).toThrow();
  });

  it("confirming the dev builder opens the summary at once; closing it returns to the command screen", async () => {
    await game.classicMode.startBattle(SpeciesId.MACHOP, SpeciesId.GASTLY);
    const base = game.scene.getPlayerParty()[0];
    fusionDev.fuse(0, 1, 8);
    await vi.waitFor(() => expect(game.scene.ui.getMode()).toBe(UiMode.FUSION_BUILDER));
    const ui = game.scene.ui;
    ui.getHandler<FusionBuilderUiHandler>().processInput(Button.MENU); // Start
    ui.getHandler<FusionBuilderUiHandler>().processInput(Button.ACTION); // Yes
    await vi.waitFor(() => expect(ui.getMode()).toBe(UiMode.SUMMARY));
    expect(base.fusionSpecies).not.toBeNull();
    // Before: a FusionSummaryPhase was queued and only opened after a move was picked.
    expect(game.scene.phaseManager.hasPhaseOfType("FusionSummaryPhase")).toBe(false);
    expect(game.scene.phaseManager.getCurrentPhase()?.phaseName).toBe("CommandPhase");
    ui.getHandler().processInput(Button.CANCEL);
    await vi.waitFor(() => expect(ui.getMode()).toBe(UiMode.COMMAND));
  });
});
