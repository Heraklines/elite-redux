import { buildGhostDialogueCtx } from "#data/elite-redux/er-ghost-teams";
import { AbilityId } from "#enums/ability-id";
import { MoveId } from "#enums/move-id";
import { SpeciesId } from "#enums/species-id";
import { GameManager } from "#test/framework/game-manager";
import Phaser from "phaser";
import { beforeAll, beforeEach, describe, expect, it } from "vitest";

describe("ghost {slayer} token", () => {
  let phaserGame: Phaser.Game;
  let game: GameManager;

  beforeAll(() => {
    phaserGame = new Phaser.Game({ type: Phaser.HEADLESS });
  });

  beforeEach(() => {
    game = new GameManager(phaserGame);
    game.override
      .battleStyle("single")
      .ability(AbilityId.BALL_FETCH)
      .enemyAbility(AbilityId.BALL_FETCH)
      .enemySpecies(SpeciesId.MAGIKARP)
      .enemyMoveset(MoveId.SPLASH)
      .moveset(MoveId.THUNDERBOLT)
      .startingLevel(100)
      .startingWave(5);
  });

  it("names the party member that knocked out the ghost's team, not the lead", async () => {
    await game.classicMode.startBattle(SpeciesId.SNORLAX, SpeciesId.PIKACHU);
    expect(buildGhostDialogueCtx().slayer).toBe("Snorlax"); // nobody has a KO yet

    game.doSwitchPokemon(1);
    await game.toNextTurn();
    game.move.select(MoveId.THUNDERBOLT);
    await game.phaseInterceptor.to("VictoryPhase", false);

    // The switch moved Pikachu to slot 0; put the lead back to show the name follows the KO.
    game.scene.getPlayerParty().reverse();
    const ctx = buildGhostDialogueCtx();
    expect(ctx.lead).toBe("Snorlax");
    expect(ctx.slayer).toBe("Pikachu");
  });
});
