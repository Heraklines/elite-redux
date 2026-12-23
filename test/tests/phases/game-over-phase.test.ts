import { initializeErEndlessContinuation, resetErEndlessContinuation } from "#data/elite-redux/er-endless-continuation";
import { AbilityId } from "#enums/ability-id";
import { BiomeId } from "#enums/biome-id";
import { MoveId } from "#enums/move-id";
import { SpeciesId } from "#enums/species-id";
import { UiMode } from "#enums/ui-mode";
import { Unlockables } from "#enums/unlockables";
import { achvs } from "#system/achv";
import { GameManager } from "#test/framework/game-manager";
import Phaser from "phaser";
import { afterEach, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";

describe("Game Over Phase", () => {
  let phaserGame: Phaser.Game;
  let game: GameManager;

  beforeAll(() => {
    phaserGame = new Phaser.Game({
      type: Phaser.HEADLESS,
    });
  });

  beforeEach(() => {
    game = new GameManager(phaserGame);
    game.override
      .moveset([MoveId.MEMENTO, MoveId.ICE_BEAM, MoveId.SPLASH])
      .ability(AbilityId.BALL_FETCH)
      .battleStyle("single")
      .criticalHits(false)
      .enemyAbility(AbilityId.BALL_FETCH)
      .enemyMoveset(MoveId.SPLASH)
      .startingWave(200)
      .startingBiome(BiomeId.END)
      .startingLevel(10000);
  });

  afterEach(() => {
    resetErEndlessContinuation();
  });

  it("winning a run should give rewards", async () => {
    await game.classicMode.startBattle(SpeciesId.BULBASAUR);
    vi.spyOn(game.scene, "validateAchv");

    // Note: `game.doKillOpponents()` does not properly handle final boss
    // Final boss phase 1
    game.move.select(MoveId.ICE_BEAM);
    await game.toNextTurn();

    // Final boss phase 2
    game.move.select(MoveId.ICE_BEAM);
    await game.phaseInterceptor.to("PostGameOverPhase", false);

    // The game refused to actually give the vouchers during tests,
    // so the best we can do is to check that their reward phases occurred.
    expect(game.phaseInterceptor.log.includes("GameOverPhase")).toBe(true);
    expect(game.phaseInterceptor.log.includes("UnlockPhase")).toBe(true);
    expect(game.phaseInterceptor.log.includes("RibbonModifierRewardPhase")).toBe(true);
    expect(game.scene.gameData.unlocks[Unlockables.ENDLESS_MODE]).toBe(true);
    expect(game.scene.validateAchv).toHaveBeenCalledWith(achvs.CLASSIC_VICTORY);
    expect(game.scene.gameData.achvUnlocks[achvs.CLASSIC_VICTORY.id]).toBeTruthy();
  });

  it("losing a run should not give rewards", async () => {
    await game.classicMode.startBattle(SpeciesId.BULBASAUR);
    vi.spyOn(game.scene, "validateAchv");

    game.move.select(MoveId.MEMENTO);
    await game.phaseInterceptor.to("PostGameOverPhase", false);

    expect(game.phaseInterceptor.log.includes("GameOverPhase")).toBe(true);
    expect(game.phaseInterceptor.log.includes("UnlockPhase")).toBe(false);
    expect(game.phaseInterceptor.log.includes("RibbonModifierRewardPhase")).toBe(false);
    expect(game.phaseInterceptor.log.includes("GameOverModifierRewardPhase")).toBe(false);
    expect(game.scene.gameData.unlocks[Unlockables.ENDLESS_MODE]).toBe(false);
    expect(game.scene.validateAchv).not.toHaveBeenCalledWith(achvs.CLASSIC_VICTORY);
    expect(game.scene.gameData.achvUnlocks[achvs.CLASSIC_VICTORY.id]).toBeFalsy();
  });

  it("still ends the run when the history entry cannot be read", async () => {
    await game.classicMode.startBattle(SpeciesId.BULBASAUR);
    vi.spyOn(game.scene.gameData, "getSession").mockRejectedValue(new Error("offline"));

    game.move.select(MoveId.MEMENTO);
    await game.phaseInterceptor.to("PostGameOverPhase", false);

    expect(game.scene.phaseManager.getCurrentPhase().phaseName).toBe("PostGameOverPhase");
  });

  it.each([
    ["finds no save", () => Promise.resolve(false)],
    ["throws", () => Promise.reject(new Error("offline"))],
  ])("returns to the title when a retry %s", async (_name, load) => {
    await game.classicMode.startBattle(SpeciesId.BULBASAUR);
    game.scene.enableRetries = true;
    vi.spyOn(game.scene.gameData, "loadSession").mockImplementation(load);
    // Answer "yes" to the retry question as soon as it is asked.
    const { ui } = game.scene;
    const setMode = ui.setMode.bind(ui);
    vi.spyOn(ui, "setMode").mockImplementation((mode, ...args: any[]) => {
      if (mode === UiMode.CONFIRM) {
        args[0]();
        return Promise.resolve();
      }
      return setMode(mode, ...args);
    });
    vi.spyOn(ui, "showText").mockImplementation((_text, _delay, callback) => callback?.());

    game.move.select(MoveId.MEMENTO);
    await game.phaseInterceptor.to("TitlePhase", false);

    expect(game.scene.phaseManager.getCurrentPhase().phaseName).toBe("TitlePhase");
  });

  it("does not turn a post-game Endless loss into a Classic victory", async () => {
    await game.classicMode.startBattle(SpeciesId.BULBASAUR);
    vi.spyOn(game.scene.gameData, "getSession").mockResolvedValue(null);
    game.scene.currentBattle.waveIndex = 201;
    game.scene.enableRetries = false;
    initializeErEndlessContinuation(200, "endless-loss-regression");
    vi.spyOn(game.scene, "validateAchv");

    game.move.select(MoveId.MEMENTO);
    await game.phaseInterceptor.to("PostGameOverPhase", false);

    expect(game.phaseInterceptor.log.includes("GameOverPhase")).toBe(true);
    expect(game.phaseInterceptor.log.includes("UnlockPhase")).toBe(false);
    expect(game.phaseInterceptor.log.includes("RibbonModifierRewardPhase")).toBe(false);
    expect(game.scene.validateAchv).not.toHaveBeenCalledWith(achvs.CLASSIC_VICTORY);
  });
});
