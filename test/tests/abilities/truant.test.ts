import { getPokemonNameWithAffix } from "#app/messages";
import { AbilityId } from "#enums/ability-id";
import { MoveId } from "#enums/move-id";
import { MoveResult } from "#enums/move-result";
import { SpeciesId } from "#enums/species-id";
import { GameManager } from "#test/framework/game-manager";
import i18next from "i18next";
import Phaser from "phaser";
import { beforeAll, beforeEach, describe, expect, it } from "vitest";

describe("Ability - Truant", () => {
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
      .battleStyle("single")
      .criticalHits(false)
      .moveset([MoveId.HARDEN, MoveId.TACKLE])
      .ability(AbilityId.TRUANT)
      .enemySpecies(SpeciesId.MAGIKARP)
      .enemyAbility(AbilityId.BALL_FETCH)
      .enemyMoveset(MoveId.HARDEN);
  });

  it("should loaf around and prevent attacking on consecutive turns", async () => {
    await game.classicMode.startBattle(SpeciesId.FEEBAS);

    const player = game.field.getPlayerPokemon();
    const enemy = game.field.getEnemyPokemon();

    // Turn 1: Tackle succeeds
    game.move.select(MoveId.TACKLE);
    await game.toNextTurn();

    expect(player.getLastXMoves(1)[0]).toEqual(
      expect.objectContaining({ move: MoveId.TACKLE, result: MoveResult.SUCCESS }),
    );
    const hpAfterFirstHit = enemy.hp;

    // Turn 2: Truant activates, cancelling tackle and displaying message
    game.move.select(MoveId.TACKLE);
    await game.toNextTurn();

    expect(player.getLastXMoves(1)[0]).toEqual(expect.objectContaining({ move: MoveId.NONE, result: MoveResult.FAIL }));
    expect(enemy.hp).toBe(hpAfterFirstHit);
    expect(game).toHaveShownMessage(
      i18next.t("battlerTags:truantLapse", {
        pokemonNameWithAffix: getPokemonNameWithAffix(player),
      }),
    );

    // Turn 3: Truant didn't activate, tackle worked
    game.move.select(MoveId.TACKLE);
    await game.toNextTurn();

    expect(player.getLastXMoves(1)[0]).toEqual(
      expect.objectContaining({ move: MoveId.TACKLE, result: MoveResult.SUCCESS }),
    );
    expect(enemy.hp).toBeLessThan(hpAfterFirstHit);
  });

  it("should not stop status moves, nor an attack after a status move (Elite Redux)", async () => {
    await game.classicMode.startBattle(SpeciesId.FEEBAS);

    const player = game.field.getPlayerPokemon();
    const enemy = game.field.getEnemyPokemon();

    // Turn 1: Tackle, turn 2: Splash is not loafed
    game.move.select(MoveId.TACKLE);
    await game.toNextTurn();
    game.move.select(MoveId.HARDEN);
    await game.toNextTurn();
    expect(player.getLastXMoves(1)[0]).toEqual(
      expect.objectContaining({ move: MoveId.HARDEN, result: MoveResult.SUCCESS }),
    );

    // Turn 3: attacking after a status move is allowed
    const hp = enemy.hp;
    game.move.select(MoveId.TACKLE);
    await game.toNextTurn();
    expect(player.getLastXMoves(1)[0]).toEqual(
      expect.objectContaining({ move: MoveId.TACKLE, result: MoveResult.SUCCESS }),
    );
    expect(enemy.hp).toBeLessThan(hp);
  });
});
