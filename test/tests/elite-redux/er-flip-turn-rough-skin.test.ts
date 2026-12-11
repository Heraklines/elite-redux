import { AbilityId } from "#enums/ability-id";
import { BattleType } from "#enums/battle-type";
import { BattlerIndex } from "#enums/battler-index";
import { MoveId } from "#enums/move-id";
import { SpeciesId } from "#enums/species-id";
import { GameManager } from "#test/framework/game-manager";
import Phaser from "phaser";
import { beforeAll, beforeEach, describe, expect, it } from "vitest";

// A pivot user that is KO'd by contact recoil (Rough Skin) must not also switch out a second mon.
describe("Flip Turn into Rough Skin", () => {
  let phaserGame: Phaser.Game;
  let game: GameManager;

  beforeAll(() => {
    phaserGame = new Phaser.Game({ type: Phaser.HEADLESS });
  });

  beforeEach(() => {
    game = new GameManager(phaserGame);
  });

  it("doubles: the KO'd pivot is replaced once and the partner is untouched", async () => {
    game.override
      .battleStyle("double")
      .startingLevel(50)
      .enemyLevel(50)
      .moveset([MoveId.FLIP_TURN, MoveId.SPLASH])
      .enemySpecies(SpeciesId.GLISCOR)
      .enemyAbility(AbilityId.ROUGH_SKIN)
      .enemyMoveset([MoveId.SPLASH]);

    await game.classicMode.startBattle(SpeciesId.QWILFISH, SpeciesId.PIKACHU, SpeciesId.LUDICOLO, SpeciesId.SNORLAX);

    const [qwilfish, pikachu] = game.scene.getPlayerField();
    const ludicolo = game.scene.getPlayerParty()[2];
    qwilfish.hp = 1;

    game.move.use(MoveId.FLIP_TURN, 0, BattlerIndex.ENEMY);
    game.move.use(MoveId.SPLASH, 1);
    game.doSelectPartyPokemon(2);
    await game.toEndOfTurn();

    expect(qwilfish.isFainted()).toBe(true);
    expect(ludicolo.hp).toBe(ludicolo.getMaxHp());
    expect(game.scene.getPlayerField().filter(p => p.isActive())).toHaveLength(2);
    expect(game.scene.getPlayerField()).toContain(pikachu);
    expect(game.scene.getPlayerField()).toContain(ludicolo);
    expect(game.scene.getPlayerParty()[3].isOnField()).toBe(false);
  });

  it("enemy trainer pivot KO'd by player Rough Skin sends in exactly one replacement", async () => {
    game.override
      .battleStyle("single")
      .battleType(BattleType.TRAINER)
      .startingLevel(50)
      .enemyLevel(50)
      .ability(AbilityId.ROUGH_SKIN)
      .moveset([MoveId.SPLASH])
      .enemySpecies(SpeciesId.QWILFISH)
      .enemyAbility(AbilityId.BALL_FETCH)
      .enemyMoveset([MoveId.FLIP_TURN]);

    await game.classicMode.startBattle(SpeciesId.GLISCOR);

    const enemy = game.field.getEnemyPokemon();
    enemy.hp = 1;
    const enemyParty = game.scene.getEnemyParty();

    game.move.use(MoveId.SPLASH);
    await game.toNextTurn();

    expect(enemy.isFainted()).toBe(true);
    const onField = game.scene.getEnemyField().filter(p => p.isActive());
    expect(onField).toHaveLength(1);
    // Only one reserve mon may have been sent out: every other enemy is at full HP and off the field.
    expect(enemyParty.filter(p => p.isOnField() && !p.isFainted())).toHaveLength(1);
    expect(enemyParty.filter(p => !p.isFainted() && p !== onField[0]).every(p => p.hp === p.getMaxHp())).toBe(true);
  });
});
