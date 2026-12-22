import { allMoves } from "#data/data-lists";
import { LearnMoveType } from "#enums/learn-move-type";
import { MoveId } from "#enums/move-id";
import { SpeciesId } from "#enums/species-id";
import type { Pokemon } from "#field/pokemon";
import type { Move } from "#moves/move";
import type { LearnMoveBatchDeps } from "#phases/learn-move-batch-phase";
import { LearnMovePhase } from "#phases/learn-move-phase";
import { GameManager } from "#test/framework/game-manager";
import Phaser from "phaser";
import { beforeAll, beforeEach, describe, expect, it, vi } from "vitest";

describe("Phases - Omniform move teaching", () => {
  let phaserGame: Phaser.Game;
  let game: GameManager;

  beforeAll(() => {
    phaserGame = new Phaser.Game({ type: Phaser.HEADLESS });
  });

  beforeEach(() => {
    game = new GameManager(phaserGame);
  });

  /** Open the Omniform panel for a taught move and hand back the callbacks the panel would drive. */
  async function openPanel(type: LearnMoveType, cost: number) {
    await game.classicMode.startBattle(SpeciesId.MAGIKARP);
    game.scene.money = 1000;
    const pokemon = game.field.getPlayerPokemon();
    const phase = new LearnMovePhase(0, MoveId.TACKLE, type, cost);
    vi.spyOn(phase, "end").mockImplementation(() => {});
    let deps!: LearnMoveBatchDeps;
    vi.spyOn(game.scene.ui, "setMode").mockImplementation((_mode, ...args) => {
      deps ??= args[0] as LearnMoveBatchDeps;
      return Promise.resolve();
    });
    (phase as unknown as { omniformLearnMove(mon: Pokemon, move: Move): void }).omniformLearnMove(
      pokemon,
      allMoves[MoveId.TACKLE],
    );
    return { deps, pokemon };
  }

  it("charges a Memory Mushroom once, however many forms learned", async () => {
    const { deps } = await openPanel(LearnMoveType.MEMORY, 500);
    deps.learnHook?.();
    deps.learnHook?.();
    deps.done();
    deps.done();

    expect(game.scene.money).toBe(500);
  });

  it("keeps the TM and the reward screen when the teach is undone", async () => {
    const { deps, pokemon } = await openPanel(LearnMoveType.TM, -1);
    const removePhase = vi.spyOn(game.scene.phaseManager, "tryRemovePhase");
    deps.learnHook?.();
    deps.revert();
    deps.done();

    expect(pokemon.usedTMs ?? []).not.toContain(MoveId.TACKLE);
    expect(removePhase).not.toHaveBeenCalled();
  });
});
