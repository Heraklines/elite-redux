import { defaultFusionBuild, type ErFusionBuild } from "#data/elite-redux/fusion-builder";
import { AbilityId } from "#enums/ability-id";
import { SpeciesId } from "#enums/species-id";
import { PokemonType } from "#enums/pokemon-type";
import { GameManager } from "#test/framework/game-manager";
import Phaser from "phaser";
import { beforeAll, beforeEach, describe, expect, it } from "vitest";

describe("Fusion Builder M2: Pokemon hooks", () => {
  let phaserGame: Phaser.Game;
  let game: GameManager;

  beforeAll(() => {
    phaserGame = new Phaser.Game({ type: Phaser.HEADLESS });
  });
  beforeEach(() => {
    game = new GameManager(phaserGame);
  });

  async function fused(baseSp: SpeciesId, partnerSp: SpeciesId, grades: ErFusionBuild["grades"] | null) {
    await game.classicMode.startBattle(baseSp, partnerSp);
    const [base, partner] = game.scene.getPlayerParty();
    base.fusionSpecies = partner.species;
    base.fusionFormIndex = partner.formIndex;
    base.fusionAbilityIndex = partner.abilityIndex;
    if (grades) {
      base.erFusionBuild = defaultFusionBuild(base.getFusionPair()!, { item: "dna", grades });
    }
    base.calculateStats();
    return { base, partner };
  }

  it("no build: stats are today's ceil average and typing is today's", async () => {
    const { base, partner } = await fused(SpeciesId.MACHOP, SpeciesId.GASTLY, null);
    const a = base.getSpeciesForm(true).baseStats;
    const b = partner.getSpeciesForm(true).baseStats;
    const expected = a.map((s, i) => Math.ceil((s + b[i]) / 2));
    expect(base.calculateBaseStats(false).slice(0, 6)).toEqual(expected);
    expect(base.getErFusionBuild()).toBeNull();
  });

  it("stat grade A takes the higher of each stat, F the lower", async () => {
    const { base, partner } = await fused(SpeciesId.MACHOP, SpeciesId.GASTLY, [5, 5, 0, 5, 5]);
    const a = base.getSpeciesForm(true).baseStats;
    const b = partner.getSpeciesForm(true).baseStats;
    expect(base.calculateBaseStats(false).slice(0, 6)).toEqual(a.map((s, i) => Math.max(s, b[i])));
    base.erFusionBuild!.grades[2] = 5;
    expect(base.calculateBaseStats(false).slice(0, 6)).toEqual(a.map((s, i) => Math.min(s, b[i])));
  });

  it("types: grade A keeps every parent type; F keeps only the base's first", async () => {
    const { base } = await fused(SpeciesId.MACHOP, SpeciesId.GASTLY, [5, 0, 5, 5, 5]);
    expect(base.getTypes(false, false, true)).toEqual([PokemonType.FIGHTING, PokemonType.GHOST, PokemonType.POISON]);
    base.erFusionBuild = defaultFusionBuild(base.getFusionPair()!, { item: "dna", grades: [5, 5, 5, 5, 5] });
    expect(base.getTypes(false, false, true)).toEqual([PokemonType.FIGHTING]);
  });

  it("ability: a pick from the partner replaces the base's ability; null keeps it", async () => {
    const { base, partner } = await fused(SpeciesId.MACHOP, SpeciesId.GASTLY, [5, 5, 5, 5, 0]);
    const pair = base.getFusionPair()!;
    const partnerIds = pair.partner.abilities;
    const wanted = partnerIds.find(id => id !== AbilityId.NONE && id !== pair.base.abilities[base.abilityIndex])!;
    base.erFusionBuild!.ability = [1, partnerIds.indexOf(wanted)];
    expect(base.getAbility().id).toBe(wanted);
    base.erFusionBuild!.ability = null;
    expect(base.getAbility().id).toBe(pair.base.abilities[base.abilityIndex]);
    expect(partner).toBeTruthy();
  });

  it("innates: grade D keeps the first three candidates and they show up as the mon's innates", async () => {
    const { base } = await fused(SpeciesId.MACHOP, SpeciesId.GASTLY, [3, 5, 5, 5, 5]);
    const pair = base.getFusionPair()!;
    const wanted = [...pair.base.innates, ...pair.partner.innates].filter(
      (id, i, arr) => id !== AbilityId.NONE && arr.indexOf(id) === i,
    );
    const ids = base.getPassiveAbilities().map(a => a?.id);
    expect(ids.slice(0, 3)).toEqual(wanted.slice(0, 3));
  });

  it("Shedinja half keeps HP at 1 whatever the stat grade", async () => {
    const { base } = await fused(SpeciesId.MACHOP, SpeciesId.SHEDINJA, [5, 5, 0, 5, 5]);
    expect(base.getMaxHp()).toBe(1);
  });

  it("TMs: Moves grade C drops the partner's TMs; legacy and grade B keep them", async () => {
    const { base, partner } = await fused(SpeciesId.MACHOP, SpeciesId.GASTLY, null);
    base.generateCompatibleTms();
    const legacy = [...base.compatibleTms];
    base.erFusionBuild = defaultFusionBuild(base.getFusionPair()!, { item: "dna", grades: [5, 5, 5, 1, 5] });
    base.generateCompatibleTms();
    expect(base.compatibleTms).toEqual(legacy);
    base.erFusionBuild = defaultFusionBuild(base.getFusionPair()!, { item: "dna", grades: [5, 5, 5, 2, 5] });
    base.generateCompatibleTms();
    expect(base.compatibleTms.length).toBeLessThan(legacy.length);
    const own = [...base.compatibleTms];
    partner.fusionSpecies = null;
    base.fusionSpecies = null;
    base.generateCompatibleTms();
    expect(base.compatibleTms).toEqual(own); // C = the base's own TMs
  });

  it("level-up moves: grade E offers nothing from the partner", async () => {
    const { base } = await fused(SpeciesId.MACHOP, SpeciesId.GASTLY, null);
    base.level = 100;
    const legacy = base.getLevelMoves(1, true, false, true).length;
    base.erFusionBuild = defaultFusionBuild(base.getFusionPair()!, { item: "dna", grades: [5, 5, 5, 4, 5] });
    const own = base.getLevelMoves(1, true, false, true).length;
    expect(own).toBeLessThan(legacy);
    base.fusionSpecies = null;
    expect(base.getLevelMoves(1, true, false, true).length).toBe(own);
  });
});
