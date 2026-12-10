import { AbilityId } from "#enums/ability-id";
import { BattlerIndex } from "#enums/battler-index";
import { MoveId } from "#enums/move-id";
import { SpeciesId } from "#enums/species-id";
import { GameManager } from "#test/framework/game-manager";
import Phaser from "phaser";
import { beforeAll, beforeEach, describe, expect, it } from "vitest";

describe("ToggleDoublePositionPhase - queued moves aimed at the fainted partner", () => {
  let phaserGame: Phaser.Game;
  let game: GameManager;

  beforeAll(() => {
    phaserGame = new Phaser.Game({ type: Phaser.HEADLESS });
  });

  beforeEach(() => {
    game = new GameManager(phaserGame);
    game.override
      .battleStyle("double")
      .startingWave(2)
      .enemySpecies(SpeciesId.MAGIKARP)
      .enemyAbility(AbilityId.BALL_FETCH)
      .enemyMoveset([MoveId.TACKLE, MoveId.HAPPY_HOUR])
      .enemyLevel(100)
      .ability(AbilityId.BALL_FETCH)
      .moveset([MoveId.POUND, MoveId.SPLASH])
      .startingLevel(100)
      .criticalHits(false);
  });

  it("a survivor whose move was aimed at its now-dead partner does not hit itself", async () => {
    await game.classicMode.startBattle(SpeciesId.SNORLAX, SpeciesId.SHUCKLE);
    const [partner, survivor] = game.scene.getPlayerField();
    partner.hp = 1;
    const survivorHp = survivor.hp;

    game.move.select(MoveId.SPLASH, 0);
    game.move.select(MoveId.POUND, 1, BattlerIndex.PLAYER);
    await game.move.selectEnemyMove(MoveId.TACKLE, BattlerIndex.PLAYER);
    await game.move.selectEnemyMove(MoveId.HAPPY_HOUR);
    await game.toEndOfTurn();

    expect(partner.isFainted()).toBe(true);
    // The only damage the survivor may take is from enemy moves, none of which are aimed at it
    expect(survivor.hp).toBe(survivorHp);
  });
});
