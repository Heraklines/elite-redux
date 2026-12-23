// The Moody panels are refreshed every frame, so they may only redraw when something they show has changed.

import { getFunModeConfig, resetFunModeConfig, setFunModeConfig } from "#data/elite-redux/er-fun-mode";
import { grantMoodySetCollectorBarrier } from "#data/elite-redux/moody/moody-coordinator-combat-state";
import {
  getMoodyModeSaveData,
  getMoodyModeState,
  initializeMoodyModeState,
  resetMoodyModeState,
  restoreMoodyModeState,
} from "#data/elite-redux/moody/moody-state";
import type { MoodyBoonInstance } from "#data/elite-redux/moody/moody-types";
import { SpeciesId } from "#enums/species-id";
import { UiMode } from "#enums/ui-mode";
import { GameManager } from "#test/framework/game-manager";
import { createMoodyBattleHud } from "#ui/moody/moody-battle-hud";
import { MoodyRuntimeUi } from "#ui/moody/moody-runtime-ui";
import Phaser from "phaser";
import { afterEach, beforeAll, describe, expect, it, vi } from "vitest";

describe("Moody panel redraws", () => {
  let phaserGame: Phaser.Game;

  beforeAll(() => {
    phaserGame = new Phaser.Game({ type: Phaser.HEADLESS });
  });

  afterEach(() => {
    resetMoodyModeState();
    resetFunModeConfig();
    vi.restoreAllMocks();
  });

  it("does nothing on idle frames and redraws after a barrier, a switch and a load", async () => {
    const game = new GameManager(phaserGame);
    await game.classicMode.startBattle(SpeciesId.SNORLAX, SpeciesId.PIKACHU);
    setFunModeConfig({ ...getFunModeConfig(), moodyMode: true });
    initializeMoodyModeState("hud-refresh");
    const lead = game.scene.getPlayerParty()[0];
    (getMoodyModeState()!.boons as MoodyBoonInstance[]).push({
      instanceId: "set-collector",
      boonId: "set-collector",
      rank: 1,
      acquiredAtWave: 1,
      target: { pokemonIds: [lead.id] },
    });
    const saved = getMoodyModeSaveData()!;

    const ui = new MoodyRuntimeUi();
    const render = vi.spyOn((ui as any).hud, "render");
    ui.refresh(UiMode.COMMAND);
    expect(render).toHaveBeenCalledTimes(1);

    const markers = vi.spyOn(lead.getBattleInfo(), "setMoodyPresentation");
    const clone = vi.spyOn(globalThis, "structuredClone");
    for (let frame = 0; frame < 60; frame++) {
      ui.refresh(UiMode.COMMAND);
    }
    expect(render).toHaveBeenCalledTimes(1);
    expect(clone).not.toHaveBeenCalled();
    clone.mockRestore();
    // Markers follow the name and icons, so they are still placed while the panels stay as drawn.
    expect(markers).toHaveBeenCalledTimes(60);

    const redraws = () => {
      render.mockClear();
      ui.refresh(UiMode.COMMAND);
      ui.refresh(UiMode.COMMAND);
      return render.mock.calls.length;
    };
    grantMoodySetCollectorBarrier(lead.id, 25);
    // The second draw adds the trigger row for the boon whose progress just changed.
    expect(redraws()).toBeGreaterThan(0);
    expect(render.mock.lastCall![0]).toMatchObject({ hpOverlays: [{ pokemonId: lead.id, barrier: 25 }] });
    expect(redraws()).toBe(0);

    // A switch changes who is on the field; the party menu itself cannot be built headless under Moody.
    const field = vi.spyOn(game.scene, "getPlayerField").mockReturnValue([game.scene.getPlayerParty()[1]] as any);
    expect(redraws()).toBeGreaterThan(0);
    expect(redraws()).toBe(0);
    field.mockRestore();

    restoreMoodyModeState(saved);
    expect(redraws()).toBeGreaterThan(0);
  });

  it("leaves the rows of a closed drawer alone and fills them when it opens", async () => {
    const game = new GameManager(phaserGame);
    await game.classicMode.startBattle(SpeciesId.SNORLAX);
    const add = vi.spyOn(game.scene.add, "text");
    const hud = createMoodyBattleHud(0, 54, 120);
    const texts = add.mock.results.map(result => result.value as Phaser.GameObjects.Text);
    const spies = texts.map(text => vi.spyOn(text, "setText"));
    const shown = () => spies.flatMap(spy => spy.mock.calls.map(([text]) => text));
    const model = (label: string) => ({ ruleLines: [label], trackers: [], feed: [] });

    hud.render(model("first"));
    expect(shown()).not.toContain("first");
    hud.toggleFeed();
    expect(shown()).toContain("first");
    hud.toggleFeed();
    hud.render(model("second"));
    expect(shown()).not.toContain("second");
    hud.toggleFeed();
    expect(shown()).toContain("second");
  });
});
