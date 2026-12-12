import { AbilityId } from "#enums/ability-id";
import { ArenaTagSide } from "#enums/arena-tag-side";
import { ArenaTagType } from "#enums/arena-tag-type";
import { MoveId } from "#enums/move-id";
import { SpeciesId } from "#enums/species-id";
import { Stat } from "#enums/stat";
import { WeatherType } from "#enums/weather-type";
import { GameManager } from "#test/framework/game-manager";
import Phaser from "phaser";
import { beforeAll, beforeEach, describe, expect, it } from "vitest";

describe("Moves - Quash (Elite Redux: raw Speed turn order)", () => {
  let phaserGame: Phaser.Game;
  let game: GameManager;

  beforeAll(() => {
    phaserGame = new Phaser.Game({ type: Phaser.HEADLESS });
  });

  beforeEach(() => {
    game = new GameManager(phaserGame);
    game.override
      .battleStyle("single")
      .criticalHits(false)
      .ability(AbilityId.BALL_FETCH)
      .enemySpecies(SpeciesId.MAGIKARP)
      .enemyAbility(AbilityId.BALL_FETCH)
      .enemyMoveset(MoveId.SPLASH);
  });

  // Each case changes the turn order on its own: Trick Room puts the slower foe first, and a +6 stage (60 -> 240)
  // makes the raw-slower foe faster. Quash must undo exactly that for this turn and the next.
  it.each([
    { what: "Trick Room", foeSpeed: 10, foeStage: 0, trickRoom: true },
    { what: "stat stages", foeSpeed: 60, foeStage: 6, trickRoom: false },
  ])("ignores $what for this turn and the next, then turn order goes back to normal", async ({
    foeSpeed,
    foeStage,
    trickRoom,
  }) => {
    await game.classicMode.startBattle(SpeciesId.FEEBAS);
    const feebas = game.field.getPlayerPokemon();
    const karp = game.field.getEnemyPokemon();
    feebas.setStat(Stat.SPD, 100);
    karp.setStat(Stat.SPD, foeSpeed);
    karp.setStatStage(Stat.SPD, foeStage);
    if (trickRoom) {
      game.scene.arena.addTag(ArenaTagType.TRICK_ROOM, 5, MoveId.TRICK_ROOM, karp.id, ArenaTagSide.BOTH, true);
    }

    // Turn 1: Quash is used.
    game.move.use(MoveId.QUASH);
    await game.toNextTurn();

    // Turn 2: raw Speed, so Feebas goes first and the foe's weather wins.
    game.move.use(MoveId.RAIN_DANCE);
    await game.move.forceEnemyMove(MoveId.SUNNY_DAY);
    await game.toNextTurn();
    expect(game).toHaveWeather(WeatherType.SUNNY);

    // Turn 3: Quash has worn off, so the foe moves first again and Feebas's weather wins.
    game.move.use(MoveId.RAIN_DANCE);
    await game.move.forceEnemyMove(MoveId.SUNNY_DAY);
    await game.toNextTurn();
    expect(game).toHaveWeather(WeatherType.RAIN);
  });
});
