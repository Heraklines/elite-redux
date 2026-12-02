import { ErMegaStoneChunkModifier, ErPrimalOrbModifier } from "#data/elite-redux/er-phase2-consumables";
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

  it("Mega Stone Chunk transforms Charizard into a Mega form without a held Mega Stone", async () => {
    await game.classicMode.startBattle(SpeciesId.CHARIZARD);
    const charizard = game.field.getPlayerPokemon();
    expect(charizard.getFormKey()).toBe("");

    const chunk = new ErMegaStoneChunkModifier({} as ModifierType, charizard.id);
    const applied = chunk.apply(charizard);
    expect(applied).toBe(true);

    // Advance past CommandPhase so the queued FormChangePhase runs.
    game.move.use(MoveId.CELEBRATE);
    await game.phaseInterceptor.to("FormChangePhase");

    expect(charizard.getFormKey()).toContain(SpeciesFormKey.MEGA);
  });

  it("Primal Orb transforms Kyogre into Primal Kyogre without a held Blue Orb", async () => {
    await game.classicMode.startBattle(SpeciesId.KYOGRE);
    const kyogre = game.field.getPlayerPokemon();
    expect(kyogre.getFormKey()).toBe("");

    const orb = new ErPrimalOrbModifier({} as ModifierType, kyogre.id);
    const applied = orb.apply(kyogre);
    expect(applied).toBe(true);

    game.move.use(MoveId.CELEBRATE);
    await game.phaseInterceptor.to("FormChangePhase");

    expect(kyogre.getFormKey()).toBe(SpeciesFormKey.PRIMAL);
  });
});
