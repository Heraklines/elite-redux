import type { PokemonMove } from "#data/moves/pokemon-move";
import { MoveUseMode } from "#enums/move-use-mode";
import { SpeciesId } from "#enums/species-id";
import { GameManager } from "#test/framework/game-manager";
import Phaser from "phaser";
import { beforeAll, beforeEach, describe, expect, it } from "vitest";

describe("Phases - removed queued move", () => {
  let phaserGame: Phaser.Game;
  let game: GameManager;

  beforeAll(() => {
    phaserGame = new Phaser.Game({ type: Phaser.HEADLESS });
  });

  beforeEach(() => {
    game = new GameManager(phaserGame);
  });

  it("carries on with the queue instead of starting a new turn", async () => {
    await game.classicMode.startBattle(SpeciesId.MAGIKARP);
    const pm = game.scene.phaseManager;
    const user = game.field.getPlayerPokemon();
    const move = user.getMoveset()[0] as PokemonMove;
    const first = pm.create("MovePhase", user, [], move, MoveUseMode.NORMAL);
    const second = pm.create("MovePhase", user, [], move, MoveUseMode.NORMAL);
    pm.clearAllPhases();
    pm.pushPhase(first);
    pm.pushPhase(second);
    pm.pushNew("TurnEndPhase");
    expect(pm.tryRemovePhase("MovePhase", phase => phase === first)).toBe(true);

    pm.shiftPhase();
    expect(pm.getCurrentPhase().phaseName).toBe("MovePhase");
    pm.shiftPhase();
    expect(pm.getCurrentPhase().phaseName).toBe("TurnEndPhase");
  });
});
