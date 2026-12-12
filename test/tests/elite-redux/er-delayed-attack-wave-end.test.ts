import { AbilityId } from "#enums/ability-id";
import { BattlerIndex } from "#enums/battler-index";
import { MoveId } from "#enums/move-id";
import { PositionalTagType } from "#enums/positional-tag-type";
import { SpeciesId } from "#enums/species-id";
import { GameManager } from "#test/framework/game-manager";
import Phaser from "phaser";
import { beforeAll, describe, expect, it } from "vitest";

describe("ER - delayed attacks do not outlive their battle", () => {
  let phaserGame: Phaser.Game;
  let game: GameManager;

  beforeAll(() => {
    phaserGame = new Phaser.Game({ type: Phaser.HEADLESS });
  });

  it("a Doom Desire aimed in a double never lands on a player slot of the next triple", async () => {
    game = new GameManager(phaserGame);
    game.override
      .battleStyle("double")
      .startingWave(2)
      .startingLevel(100)
      .moveset([MoveId.SPLASH])
      .enemySpecies(SpeciesId.MAGIKARP)
      .enemyAbility(AbilityId.BALL_FETCH)
      .enemyMoveset([MoveId.SPLASH]);
    await game.classicMode.startBattle(SpeciesId.SNORLAX, SpeciesId.EEVEE, SpeciesId.PIKACHU);
    const [snorlax] = game.scene.getPlayerField();

    // cast in the double: aimed at the first foe slot (flat index 2), still pending when the wave ends
    game.scene.arena.positionalTagManager.addTag({
      tagType: PositionalTagType.DELAYED_ATTACK,
      sourceId: snorlax.id,
      targetIndex: BattlerIndex.ENEMY,
      sourceMove: MoveId.DOOM_DESIRE,
      turnCount: 3,
    });
    expect(game.scene.arena.positionalTagManager.tags).toHaveLength(1);

    game.override.battleStyle("triple");
    game.move.select(MoveId.SPLASH, 0);
    game.move.select(MoveId.SPLASH, 1);
    await game.doKillOpponents();
    await game.toNextWave();

    expect(game.scene.currentBattle.getBattlerCount()).toBe(3);
    expect(game.scene.arena.positionalTagManager.tags).toHaveLength(0);
  });
});
