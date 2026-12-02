import {
  ErMegaStoneChunkModifier,
  ErPrimalOrbModifier,
  findMegaFormChange,
  findPrimalFormChange,
} from "#data/elite-redux/er-phase2-consumables";
import { MoveId } from "#enums/move-id";
import { SpeciesFormKey } from "#enums/species-form-key";
import { SpeciesId } from "#enums/species-id";
import { ModifierType } from "#modifiers/modifier-type";
import { GameManager } from "#test/framework/game-manager";
import Phaser from "phaser";
import { beforeAll, beforeEach, describe, expect, it } from "vitest";

describe("ER - Phase 2 Consumables (Mega Stone Chunk & Primal Orb)", () => {
  let phaserGame: Phaser.Game;
  let game: GameManager;

  beforeAll(() => {
    phaserGame = new Phaser.Game({
      type: Phaser.HEADLESS,
    });
  });

  beforeEach(() => {
    game = new GameManager(phaserGame);
    game.override.battleStyle("single").enemyMoveset(MoveId.CELEBRATE);
  });

  it("Mega Stone Chunk transforms Charizard into Mega X and rejects an already-Mega Charizard", async () => {
    await game.classicMode.startBattle(SpeciesId.CHARIZARD);
    const charizard = game.field.getPlayerPokemon();
    expect(charizard.getFormKey()).toBe("");

    const chunk = new ErMegaStoneChunkModifier({} as ModifierType, charizard.id);
    expect(chunk.apply(charizard)).toBe(true);

    // Advance past CommandPhase so the queued FormChangePhase runs.
    game.move.use(MoveId.CELEBRATE);
    await game.phaseInterceptor.to("FormChangePhase");

    expect(charizard.getFormKey()).toBe(SpeciesFormKey.MEGA_X);

    // Once already Mega, neither findMegaFormChange nor apply() accepts it.
    expect(findMegaFormChange(charizard)).toBeNull();
    expect(findMegaFormChange(charizard, SpeciesFormKey.MEGA_Y)).toBeNull();
    expect(chunk.apply(charizard)).toBe(false);
  });

  it("Mega Stone Chunk Y transforms Charizard into Mega Charizard Y", async () => {
    await game.classicMode.startBattle(SpeciesId.CHARIZARD);
    const charizard = game.field.getPlayerPokemon();
    expect(charizard.getFormKey()).toBe("");
    expect(findMegaFormChange(charizard, SpeciesFormKey.MEGA_Y)).not.toBeNull();

    const chunkY = new ErMegaStoneChunkModifier({} as ModifierType, charizard.id, SpeciesFormKey.MEGA_Y);
    expect(chunkY.apply(charizard)).toBe(true);

    game.move.use(MoveId.CELEBRATE);
    await game.phaseInterceptor.to("FormChangePhase");

    expect(charizard.getFormKey()).toBe(SpeciesFormKey.MEGA_Y);
    expect(chunkY.apply(charizard)).toBe(false);
  });

  it("Primal Orb transforms Kyogre into Primal Kyogre and rejects an already-Primal Kyogre", async () => {
    await game.classicMode.startBattle(SpeciesId.KYOGRE);
    const kyogre = game.field.getPlayerPokemon();
    expect(kyogre.getFormKey()).toBe("");

    const orb = new ErPrimalOrbModifier({} as ModifierType, kyogre.id);
    expect(orb.apply(kyogre)).toBe(true);

    game.move.use(MoveId.CELEBRATE);
    await game.phaseInterceptor.to("FormChangePhase");

    expect(kyogre.getFormKey()).toBe(SpeciesFormKey.PRIMAL);
    expect(findPrimalFormChange(kyogre)).toBeNull();
    expect(orb.apply(kyogre)).toBe(false);
  });
});
