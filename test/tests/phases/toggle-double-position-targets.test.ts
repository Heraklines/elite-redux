import { AbilityId } from "#enums/ability-id";
import { BattlerIndex } from "#enums/battler-index";
import { MoveId } from "#enums/move-id";
import { PositionalTagType } from "#enums/positional-tag-type";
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

  it("a pending Future Sight aimed at the slot-1 survivor follows it to slot 0", async () => {
    await game.classicMode.startBattle(SpeciesId.SNORLAX, SpeciesId.SHUCKLE);
    const [partner, survivor] = game.scene.getPlayerField();
    partner.hp = 1;
    game.scene.arena.positionalTagManager.addTag({
      tagType: PositionalTagType.DELAYED_ATTACK,
      sourceId: game.scene.getEnemyField()[0].id,
      targetIndex: BattlerIndex.PLAYER_2,
      sourceMove: MoveId.FUTURE_SIGHT,
      turnCount: 3,
    });

    game.move.select(MoveId.SPLASH, 0);
    game.move.select(MoveId.SPLASH, 1);
    await game.move.selectEnemyMove(MoveId.TACKLE, BattlerIndex.PLAYER);
    await game.move.selectEnemyMove(MoveId.HAPPY_HOUR);
    await game.toEndOfTurn();

    expect(partner.isFainted()).toBe(true);
    expect(survivor.getBattlerIndex()).toBe(BattlerIndex.PLAYER);
    expect(game.scene.arena.positionalTagManager.tags[0].targetIndex).toBe(BattlerIndex.PLAYER);
  });
});
