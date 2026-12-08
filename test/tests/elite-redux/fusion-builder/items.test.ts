import { modifierTypes } from "#data/data-lists";
import { defaultFusionBuild, FUSION_BUDGETS, FUSION_DNA_SPLICER_TIER } from "#data/elite-redux/fusion-builder";
import { CustomPokemonData } from "#data/pokemon/pokemon-data";
import { ModifierTier } from "#enums/modifier-tier";
import { SpeciesId } from "#enums/species-id";
import { FusePokemonModifier } from "#modifiers/modifier";
import { modifierPool } from "#modifiers/modifier-pools";
import { FusePokemonModifierType } from "#modifiers/modifier-type";
import { GameManager } from "#test/framework/game-manager";
import Phaser from "phaser";
import { beforeAll, beforeEach, describe, expect, it } from "vitest";

describe("Fusion Builder M7: splicer items", () => {
  let phaserGame: Phaser.Game;
  let game: GameManager;

  beforeAll(() => {
    phaserGame = new Phaser.Game({ type: Phaser.HEADLESS });
  });
  beforeEach(() => {
    game = new GameManager(phaserGame);
  });

  it("budgets: scrap 8, DNA 12, machine 15", () => {
    expect(FUSION_BUDGETS).toEqual({ scrap: 8, dna: 12, machine: 15 });
    const scrap = modifierTypes.SCRAP_SPLICERS() as FusePokemonModifierType;
    const dna = modifierTypes.DNA_SPLICERS() as FusePokemonModifierType;
    const machine = modifierTypes.SPLICER_MACHINE() as FusePokemonModifierType;
    expect([scrap.budget, dna.budget, machine.budget]).toEqual([8, 12, 15]);
    expect([scrap.kind, dna.kind, machine.kind]).toEqual(["scrap", "dna", "machine"]);
  });

  it("Splicer Machine has a tier, so its reward pokeball draws", () => {
    expect((modifierTypes.SPLICER_MACHINE() as FusePokemonModifierType).tier).toBe(ModifierTier.ROGUE);
  });

  it("the one-capsule-per-mon flag survives a CustomPokemonData copy", () => {
    expect(new CustomPokemonData({ erUltimateCapsuleUsed: true }).erUltimateCapsuleUsed).toBe(true);
    expect(new CustomPokemonData().erUltimateCapsuleUsed).toBe(false);
  });

  it("descriptions state the point budget", () => {
    expect((modifierTypes.SCRAP_SPLICERS() as FusePokemonModifierType).getDescription()).toContain("worth 8 points");
    expect((modifierTypes.DNA_SPLICERS() as FusePokemonModifierType).getDescription()).toContain("worth 12 points");
  });

  it("no build: newModifier + apply is legacy (no build stored)", async () => {
    await game.classicMode.startBattle(SpeciesId.MACHOP, SpeciesId.GASTLY);
    const [base, partner] = game.scene.getPlayerParty();
    const type = modifierTypes.DNA_SPLICERS() as FusePokemonModifierType;
    const mod = type.newModifier(base, partner) as FusePokemonModifier;
    expect(mod.build).toBeUndefined();
    mod.apply(base, partner);
    expect(base.fusionSpecies?.speciesId).toBe(SpeciesId.GASTLY);
    expect(base.erFusionBuild).toBeNull();
  });

  it("with a build: the modifier carries it and apply stores it on the fused mon", async () => {
    await game.classicMode.startBattle(SpeciesId.MACHOP, SpeciesId.GASTLY);
    const [base, partner] = game.scene.getPlayerParty();
    base.fusionSpecies = partner.species;
    base.fusionFormIndex = partner.formIndex;
    const build = defaultFusionBuild(base.getFusionPair()!, { item: "scrap", grades: [3, 5, 5, 5, 5] });
    base.clearFusionSpecies();
    const type = modifierTypes.SCRAP_SPLICERS() as FusePokemonModifierType;
    const mod = type.newModifier(base, partner, build) as FusePokemonModifier;
    expect(mod.build).toEqual(build);
    mod.apply(base, partner);
    expect(base.erFusionBuild).toEqual(build);
    expect(base.getBaseInnateSlotCount()).toBe(3);
  });

  it("pool tiers: Scrap Splicer in GREAT, DNA Splicer in the tier named by FUSION_DNA_SPLICER_TIER", async () => {
    await game.classicMode.startBattle(SpeciesId.MACHOP, SpeciesId.GASTLY);
    const has = (tier: ModifierTier, key: string) => modifierPool[tier]?.some(w => w.modifierType.id === key);
    expect(has(ModifierTier.GREAT, "SCRAP_SPLICERS")).toBe(true);
    expect(has(FUSION_DNA_SPLICER_TIER, "DNA_SPLICERS")).toBe(true);
  });
});
