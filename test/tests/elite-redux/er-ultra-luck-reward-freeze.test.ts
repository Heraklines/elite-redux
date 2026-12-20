import { getGameMode } from "#app/game-mode";
import { DEFAULT_FUN_MODE_CONFIG, resetFunModeConfig, setFunModeConfig } from "#data/elite-redux/er-fun-mode";
import { GameModes } from "#enums/game-modes";
import { ModifierPoolType } from "#enums/modifier-pool-type";
import { SpeciesId } from "#enums/species-id";
import {
  getLuckUpgradeOdds,
  getPartyLuckValue,
  getPlayerModifierTypeOptions,
  regenerateModifierPoolThresholds,
} from "#modifiers/modifier-type";
import { GameManager } from "#test/framework/game-manager";
import Phaser from "phaser";
import { afterEach, beforeAll, beforeEach, describe, expect, it } from "vitest";

// Fun mode Ultra Luck uncaps party luck; past ~56 the upgrade odds drop to 4, so
// randSeedInt(4) < 4 always succeeds and the reward roll used to loop forever (tab freeze).
describe("Ultra Luck reward roll", () => {
  let phaserGame: Phaser.Game;
  let game: GameManager;

  beforeAll(() => {
    phaserGame = new Phaser.Game({ type: Phaser.HEADLESS });
  });

  beforeEach(() => {
    game = new GameManager(phaserGame);
    game.override.battleStyle("single").disableTrainerWaves().startingWave(141);
  });

  afterEach(() => {
    resetFunModeConfig();
  });

  it("still finishes when party luck is far past the old cap", async () => {
    await game.classicMode.startBattle(
      SpeciesId.MANAPHY,
      SpeciesId.FURRET,
      SpeciesId.JELLICENT,
      SpeciesId.GASTRODON,
      SpeciesId.LANTURN,
      SpeciesId.PIDGEY,
    );
    game.scene.gameMode = getGameMode(GameModes.FUN);
    setFunModeConfig({ ...DEFAULT_FUN_MODE_CONFIG, ultraLuck: true });
    game.scene.currentBattle.waveIndex = 400; // +34 luck per Pokemon

    const party = game.scene.getPlayerParty();
    expect(getLuckUpgradeOdds(getPartyLuckValue(party))).toBeLessThanOrEqual(4);

    regenerateModifierPoolThresholds(party, ModifierPoolType.PLAYER);
    const options = getPlayerModifierTypeOptions(3, party);
    expect(options.length).toBeGreaterThan(0);
  }, 60_000);
});
