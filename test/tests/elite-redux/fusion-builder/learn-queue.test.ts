import { defaultFusionBuild, type ErFusionBuild } from "#data/elite-redux/fusion-builder";
import { MoveId } from "#enums/move-id";
import { SpeciesId } from "#enums/species-id";
import { GameManager } from "#test/framework/game-manager";
import Phaser from "phaser";
import { beforeAll, beforeEach, describe, expect, it } from "vitest";

describe("Fusion Builder M6: learn-move queue follows the Moves grade", () => {
  let phaserGame: Phaser.Game;
  let game: GameManager;

  beforeAll(() => {
    phaserGame = new Phaser.Game({ type: Phaser.HEADLESS });
  });
  beforeEach(() => {
    game = new GameManager(phaserGame);
  });

  /** Fuses party[0] with party[1] using a build with the given Moves grade; returns queued LearnMovePhase count. */
  async function learnCount(movesGrade: number | null, picks: MoveId[] = []): Promise<number> {
    await game.classicMode.startBattle(SpeciesId.MACHOP, SpeciesId.GENGAR);
    const [base, partner] = game.scene.getPlayerParty();
    let build: ErFusionBuild | null = null;
    if (movesGrade !== null) {
      base.fusionSpecies = partner.species;
      base.fusionFormIndex = partner.formIndex;
      build = defaultFusionBuild(base.getFusionPair()!, { item: "dna", grades: [5, 5, 5, movesGrade, 5] });
      build.moves = picks;
      base.clearFusionSpecies();
    }
    const before = game.scene.phaseManager.getQueuedPhaseNames().filter(n => n === "LearnMovePhase").length;
    base.fuse(partner, build);
    return game.scene.phaseManager.getQueuedPhaseNames().filter(n => n === "LearnMovePhase").length - before;
  }

  it("no build: the partner's known moves (legacy)", async () => {
    expect(await learnCount(null)).toBeGreaterThan(0);
  });
  it("grade D: only the picks", async () => {
    expect(await learnCount(3, [MoveId.SHADOW_BALL, MoveId.HYPNOSIS])).toBe(2);
  });
  it("grade E: nothing offered", async () => {
    expect(await learnCount(4)).toBe(0);
  });
  it("grade F: nothing offered", async () => {
    expect(await learnCount(5)).toBe(0);
  });
  it("grade A: the partner's known moves", async () => {
    expect(await learnCount(0)).toBeGreaterThan(0);
  });
  it("grade B: the partner's known moves", async () => {
    expect(await learnCount(1)).toBeGreaterThan(0);
  });
});
