import { pokemonEvolutions } from "#balance/pokemon-evolutions";
import { allAbilities, allMoves } from "#data/data-lists";
import { MiracleBladeTypeChartAbAttr } from "#data/elite-redux/abilities/fakemon-pitch-mechanics";
import { OffensiveTypeChartOverrideAbAttr } from "#data/elite-redux/archetypes/offensive-type-chart-override";
import { greaterCapsulePermanentlyUnlockInnate } from "#data/elite-redux/er-greater-ability-capsule";
import { setErDifficulty, resetErDifficulty } from "#data/elite-redux/er-run-difficulty";
import { BestEffectivenessChartOverrideAttr } from "#data/elite-redux/move-archetype-dispatcher";
import { defaultFusionBuild, fusionInnateCandidates } from "#data/elite-redux/fusion-builder";
import { AbilityId } from "#enums/ability-id";
import { MoveFlags } from "#enums/move-flags";
import { MoveId } from "#enums/move-id";
import { PokemonType } from "#enums/pokemon-type";
import { SpeciesId } from "#enums/species-id";
import { GameManager } from "#test/framework/game-manager";
import { isSlotUnlocked } from "#utils/passive-utils";
import { getPokemonSpecies } from "#utils/pokemon-utils";
import { NumberHolder } from "#utils/common";
import Phaser from "phaser";
import { afterEach, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";

// Pairs tried in order until one has 6 distinct usable innates between the halves.
const PAIRS: [SpeciesId, SpeciesId][] = [
  [SpeciesId.CHARIZARD, SpeciesId.BLASTOISE],
  [SpeciesId.VENUSAUR, SpeciesId.GENGAR],
  [SpeciesId.GARCHOMP, SpeciesId.LUCARIO],
];

describe("Fusion Builder: combat and slot fixes", () => {
  let phaserGame: Phaser.Game;
  let game: GameManager;

  beforeAll(() => {
    phaserGame = new Phaser.Game({ type: Phaser.HEADLESS });
  });
  beforeEach(() => {
    game = new GameManager(phaserGame);
    game.override.battleStyle("single").enemySpecies(SpeciesId.SNORLAX).enemyMoveset(MoveId.SPLASH);
  });
  afterEach(() => {
    resetErDifficulty();
  });

  /** Squirtle (Water) fused with Charmander, typing "Doubled Water". */
  async function doubledWater() {
    await game.classicMode.startBattle(SpeciesId.SQUIRTLE, SpeciesId.CHARMANDER);
    const [base, partner] = game.scene.getPlayerParty();
    base.fusionSpecies = partner.species;
    base.fusionFormIndex = partner.formIndex;
    const pair = base.getFusionPair()!;
    const build = defaultFusionBuild(pair, { item: "dna", grades: [5, 0, 5, 5, 5] });
    build.doubled = [0, pair.base.typeSlots.findIndex(t => t === PokemonType.WATER)];
    base.erFusionBuild = build;
    expect(base.getDoubledType()).toBe(PokemonType.WATER);
    return base;
  }

  async function sixInnateMon(grades: [number, number, number, number, number] = [0, 5, 5, 5, 5]) {
    for (const [a, b] of PAIRS) {
      await game.classicMode.startBattle(a, b);
      const [base, partner] = game.scene.getPlayerParty();
      base.fusionSpecies = partner.species;
      base.fusionFormIndex = partner.formIndex;
      base.fusionAbilityIndex = partner.abilityIndex;
      const pair = base.getFusionPair()!;
      if (fusionInnateCandidates(pair).length === 6) {
        base.erFusionBuild = defaultFusionBuild(pair, { item: "machine", grades });
        base.calculateStats();
        return { base, partner, ids: fusionInnateCandidates(pair).map(c => c.id) };
      }
    }
    throw new Error("no test pair with 6 distinct innates");
  }

  describe("doubled type through type-chart overrides", () => {
    it("Freeze-Dry hits a doubled Water mon for x4", async () => {
      const mon = await doubledWater();
      const foe = game.field.getEnemyPokemon();
      expect(mon.getAttackTypeEffectiveness(PokemonType.ICE, { source: foe, move: allMoves[MoveId.FREEZE_DRY] })).toBe(
        4,
      );
    });

    it("an offensive chart override swaps both the natural and the new factor", async () => {
      const mon = await doubledWater();
      // Water vs Water is 0.5, doubled 0.25; the rule makes it x2, doubled x4.
      const attr = new OffensiveTypeChartOverrideAbAttr({
        rules: [{ attackType: PokemonType.WATER, defenderType: PokemonType.WATER, newMultiplier: 2 }],
      });
      const multi = new NumberHolder(0.25);
      attr.fire(PokemonType.WATER, [PokemonType.WATER], multi, t => mon.getDefenderTypeWeight(t));
      expect(multi.value).toBe(4);
    });

    it("Miracle Blade rewrite counts the doubled type twice", async () => {
      const mon = await doubledWater();
      const slicing = Object.values(allMoves).find(m => m?.hasFlag(MoveFlags.SLICING_MOVE))!;
      // Water attacking Water is 0.5, doubled 0.25 -> a doubled Water counted as x2 twice is x4.
      const multi = new NumberHolder(0.25);
      new MiracleBladeTypeChartAbAttr(MoveFlags.SLICING_MOVE, PokemonType.WATER, 2).fire(
        slicing,
        [PokemonType.WATER],
        multi,
        PokemonType.WATER,
        null,
        t => mon.getDefenderTypeWeight(t),
      );
      expect(multi.value).toBe(4);
    });

    it("best-of-types override weights the doubled type", async () => {
      const mon = await doubledWater();
      const multi = new NumberHolder(1);
      new BestEffectivenessChartOverrideAttr([PokemonType.ELECTRIC]).apply(
        game.field.getEnemyPokemon(),
        mon,
        allMoves[MoveId.TACKLE],
        [multi, [PokemonType.WATER], PokemonType.ELECTRIC],
      );
      expect(multi.value).toBe(4);
    });
  });

  describe("transform with a six-innate fused mon", () => {
    const COPIED = [
      AbilityId.BLAZE,
      AbilityId.SOLAR_POWER,
      AbilityId.FLAME_BODY,
      AbilityId.TORRENT,
      AbilityId.RAIN_DISH,
    ] as const;

    it("copying a three-innate target drops the mon's own innates 4 to 6", async () => {
      const { base, ids } = await sixInnateMon();
      expect(base.getBaseInnateSlotCount()).toBe(6);
      base.setTempPassives(COPIED.slice(0, 3).map(id => allAbilities[id]));
      expect(base.getBaseInnateSlotCount()).toBe(3);
      const own = new Set(ids.slice(3));
      const now = base.getPassiveAbilities().map(a => a?.id);
      expect(now.slice(0, 3)).toEqual(COPIED.slice(0, 3));
      expect(now.some(id => id != null && own.has(id))).toBe(false);
    });

    it("copying a five-innate target copies all five", async () => {
      const { base } = await sixInnateMon();
      base.setTempPassives(COPIED.map(id => allAbilities[id]));
      expect(base.getBaseInnateSlotCount()).toBe(5);
      expect(
        base
          .getPassiveAbilities()
          .slice(0, 5)
          .map(a => a?.id),
      ).toEqual([...COPIED]);
    });
  });

  it("Youngster level unlock follows the source slot of a kept innate", async () => {
    setErDifficulty("youngster");
    // Level 5 frees source slot 0 only. List positions 0 and 3 are the two slot-0 innates (base first, then partner).
    const { base } = await sixInnateMon([0, 5, 5, 5, 5]);
    base.level = 5;
    expect(base.innateSlotBit(3)).toBe(0);
    expect(base.canApplyAbility(true, 0)).toBe(true);
    expect(base.canApplyAbility(true, 3)).toBe(true);
    expect(base.canApplyAbility(true, 4)).toBe(false);
  });

  it("a capsule run-unlock frees the list position the capsule wrote (same key as er-ability-capsule)", async () => {
    const { base } = await sixInnateMon();
    base.level = 1;
    expect(base.canApplyAbility(true, 3)).toBe(false);
    base.customPokemonData.erRunUnlockedAbilitySlots = [4]; // capsule on list position 3 (source slot 0)
    expect(base.canApplyAbility(true, 3)).toBe(true);
    expect(base.canApplyAbility(true, 4)).toBe(false);
  });

  it("fuse() with a build that picks an ability clears a capsule or randomizer ability override", async () => {
    await game.classicMode.startBattle(SpeciesId.CHARIZARD, SpeciesId.BLASTOISE);
    const [base, partner] = game.scene.getPlayerParty();
    base.fusionSpecies = partner.species;
    base.fusionFormIndex = partner.formIndex;
    const build = defaultFusionBuild(base.getFusionPair()!, { item: "machine", grades: [5, 5, 5, 5, 0] });
    expect(build.ability).not.toBeNull();
    base.clearFusionSpecies();
    base.customPokemonData.ability = AbilityId.PRESSURE;
    base.fuse(partner, build);
    expect(base.customPokemonData.ability).toBe(-1);
    const [half, index] = build.ability!;
    const pickedHalf = half === 0 ? base.getSpeciesForm(true) : base.getFusionSpeciesForm(true);
    expect(base.getAbility().id).toBe(pickedHalf.getAbility(index));
  });

  it("a six-innate fused mon exposes ability slots 1 to 6, and a kept innate 4 to 6 takes a randomizer override", async () => {
    const { base, ids } = await sixInnateMon();
    expect(base.getAbilitySlots().map(s => s.slot)).toEqual([0, 1, 2, 3, 4, 5, 6]);
    const replacement = allAbilities.find(a => a != null && a.id !== AbilityId.NONE && !ids.includes(a.id))!.id;
    base.setAbilityOverrideForSlot(5, replacement);
    expect(base.getPassiveAbilities()[4]?.id).toBe(replacement);
    expect(base.getAbilitySlots()[5].ability.id).toBe(replacement);
  });

  it("a kept innate 4 to 6 randomizer override does not carry into the next fusion", async () => {
    const { base, partner, ids } = await sixInnateMon();
    const replacement = allAbilities.find(a => a != null && a.id !== AbilityId.NONE && !ids.includes(a.id))!.id;
    base.setAbilityOverrideForSlot(5, replacement);
    const build = base.erFusionBuild;
    base.clearFusionSpecies();
    expect(Object.keys(base.customPokemonData.erAvalancheAbilityOverrides)).toEqual([]);
    base.customPokemonData.erAvalancheAbilityOverrides["built:5"] = replacement;
    base.fuse(partner, build);
    expect(base.getPassiveAbilities()[4]?.id).not.toBe(replacement);
  });

  it("innateSlotPassiveAttr ignores build refs while transformed", async () => {
    const { base, partner, ids } = await sixInnateMon();
    const baseData = game.scene.gameData.starterData[base.species.getRootSpeciesId()];
    const partnerData = game.scene.gameData.starterData[partner.species.getRootSpeciesId()];
    baseData.passiveAttr = 0;
    partnerData.passiveAttr = 1;
    // List position 3 is a partner innate (source slot 0): the build says partner, the legacy rule says base.
    expect(base.innateSlotPassiveAttr(3)).toBe(1);
    base.setTempPassives(ids.slice(0, 3).map(id => allAbilities[id]));
    expect(base.innateSlotPassiveAttr(3)).toBe(0);
  });

  it("the Greater Capsule writes the permanent unlock to the half and bit the build maps the list position to", async () => {
    const { base, partner } = await sixInnateMon();
    const baseData = game.scene.gameData.starterData[base.species.getRootSpeciesId()];
    const partnerData = game.scene.gameData.starterData[partner.species.getRootSpeciesId()];
    baseData.passiveAttr = 0;
    partnerData.passiveAttr = 0;
    vi.spyOn(game.scene.gameData, "saveSystem").mockResolvedValue(true);
    // ER slot 4 is list position 3: a partner innate with source slot 0.
    expect(base.innateUnlockOwner(3)).toEqual({ species: partner.species, bit: 0 });
    greaterCapsulePermanentlyUnlockInnate(base, 4);
    expect(isSlotUnlocked(partnerData.passiveAttr, 0)).toBe(true);
    expect(baseData.passiveAttr).toBe(0);
    // ER slot 1 is list position 0: the base's own source slot 0.
    greaterCapsulePermanentlyUnlockInnate(base, 1);
    expect(isSlotUnlocked(baseData.passiveAttr, 0)).toBe(true);
  });

  it("the innate list follows abilityIndex when no ability is picked", async () => {
    const { base, ids } = await sixInnateMon();
    const species = base.getSpeciesForm(true) as unknown as { ability2: AbilityId };
    const original = species.ability2;
    try {
      // ability index 1 now reads an ability that is also a kept innate, so the list must skip it.
      species.ability2 = ids[1];
      base.abilityIndex = 0;
      expect(base.erFusionInnateIds()).toContain(ids[1]);
      base.abilityIndex = 1;
      expect(base.erFusionInnateIds()).not.toContain(ids[1]);
    } finally {
      species.ability2 = original;
    }
  });

  it("evolution remaps the paid ability pick like the ability index", async () => {
    await game.classicMode.startBattle(SpeciesId.BULBASAUR, SpeciesId.CHARMANDER);
    const [base, partner] = game.scene.getPlayerParty();
    base.fusionSpecies = partner.species;
    base.fusionFormIndex = partner.formIndex;
    const build = defaultFusionBuild(base.getFusionPair()!, { item: "dna", grades: [5, 5, 5, 5, 5] });
    build.ability = [0, 2];
    base.erFusionBuild = build;
    base.abilityIndex = 2;
    const ivysaur = getPokemonSpecies(SpeciesId.IVYSAUR) as unknown as { abilityHidden: AbilityId };
    const hidden = ivysaur.abilityHidden;
    try {
      ivysaur.abilityHidden = AbilityId.NONE; // 3 abilities -> 2
      await base.evolve(pokemonEvolutions[SpeciesId.BULBASAUR][0], base.species);
    } finally {
      ivysaur.abilityHidden = hidden;
    }
    expect(base.abilityIndex).toBe(1);
    expect(base.erFusionBuild!.ability).toEqual([0, 1]);
  });
});
