import { defaultFusionBuild, type ErFusionBuild } from "#data/elite-redux/fusion-builder";
import { SpeciesId } from "#enums/species-id";
import { FusePokemonModifierType } from "#modifiers/modifier-type";
import { SelectModifierPhase } from "#phases/select-modifier-phase";
import { GameManager } from "#test/framework/game-manager";
import { buildFusionBuilderSession, isValidFusionBuild } from "#ui/handlers/fusion-builder-ui-handler";
import Phaser from "phaser";
import { beforeAll, beforeEach, describe, expect, it } from "vitest";

describe("Fusion Builder: relayed builds are validated on receipt", () => {
  let phaserGame: Phaser.Game;
  let game: GameManager;

  beforeAll(() => {
    phaserGame = new Phaser.Game({ type: Phaser.HEADLESS });
  });
  beforeEach(async () => {
    game = new GameManager(phaserGame);
    await game.classicMode.startBattle(SpeciesId.MACHOP, SpeciesId.GASTLY);
  });

  it("accepts a legal build and rejects an over-budget or off-grade one", () => {
    const [base, partner] = game.scene.getPlayerParty();
    const session = buildFusionBuilderSession(base, partner, "scrap");
    const legal: ErFusionBuild = defaultFusionBuild(session.pair, { item: "scrap", grades: [5, 5, 5, 5, 5] });
    expect(isValidFusionBuild(base, partner, legal, 8)).toBe(true);
    const greedy: ErFusionBuild = { ...legal, grades: [0, 0, 0, 0, 0] };
    expect(isValidFusionBuild(base, partner, greedy, 8)).toBe(false);
  });

  it("the phase drops a build that is over the item's budget or from another item", () => {
    const [base, partner] = game.scene.getPlayerParty();
    const type = new FusePokemonModifierType("modifierType:ModifierType.SCRAP_SPLICERS", "dna_splicers", "scrap");
    const session = buildFusionBuilderSession(base, partner, "scrap");
    const legal = defaultFusionBuild(session.pair, { item: "scrap", grades: [5, 5, 5, 5, 5] });
    const check = (b: ErFusionBuild | null) =>
      (new SelectModifierPhase() as any).checkedFuseBuild(type, base, partner, b);
    expect(check(legal)).toEqual(legal);
    expect(check({ ...legal, grades: [0, 0, 0, 0, 0] })).toBeNull();
    expect(check({ ...legal, item: "machine" })).toBeNull();
    expect(check(null)).toBeNull();
  });
});
