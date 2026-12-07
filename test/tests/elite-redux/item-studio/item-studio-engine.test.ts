/*
 * SPDX-FileCopyrightText: 2024-2026 Pagefault Games
 *
 * SPDX-License-Identifier: AGPL-3.0-only
 */

import type { BattleScene } from "#app/battle-scene";
import { globalScene, initGlobalScene } from "#app/global-scene";
import { allMoves, modifierTypes } from "#data/data-lists";
import { compileComposition } from "#data/elite-redux/ability-studio/vocabulary/evaluate/compile-composition";
import { validateComposition } from "#data/elite-redux/ability-studio/vocabulary/validate-composition";
import { resolveErModifierClass } from "#data/elite-redux/er-persistent-modifiers";
import {
  customItemEggHatchBonus,
  customItemExtraMapRoutes,
  customItemMysteryEncounterTargetBonus,
  customItemNotorietyLootMultiplier,
  customItemNotorietyOverstayScale,
  customItemRecordCatch,
  customItemShopCostMultiplier,
  customItemTrainerExtraRewards,
  customItemTrainerMoneyMultiplier,
  customItemWaveStartTick,
  getChargeCount,
  getCustomHeldItemAttrs,
  onCustomItemBiomeChange,
} from "#data/elite-redux/item-studio/custom-item-hook";
import {
  advanceAllCustomItemCharges,
  applyCustomHeldItemAttrs,
  applyItemEffectRef,
  CustomConsumableItemModifier,
  CustomHeldItemModifier,
  CustomPassiveItemModifier,
  handleCustomItemPokemonSwitchOut,
  initCustomItems,
  resetBiomeScopedCustomItemCharges,
  resolveCustomItemIconKey,
} from "#data/elite-redux/item-studio/init-custom-items";
import { buildDecomposedItemCatalog } from "#data/elite-redux/item-studio/item-catalog-builder";
import {
  CONSUMABLE_EFFECT_REGISTRY,
  exportItemVocabulary,
  PASSIVE_EFFECT_REGISTRY,
  validateCustomItemBlueprint,
} from "#data/elite-redux/item-studio/item-effects";
import { BattlerTagType } from "#enums/battler-tag-type";
import { HitResult } from "#enums/hit-result";
import { MoveId } from "#enums/move-id";
import { Nature } from "#enums/nature";
import { PokeballType } from "#enums/pokeball";
import { PokemonType } from "#enums/pokemon-type";
import { SpeciesId } from "#enums/species-id";
import { Stat } from "#enums/stat";
import { StatusEffect } from "#enums/status-effect";
import type { Pokemon } from "#field/pokemon";
import {
  BaseStatModifier,
  DoubleBattleChanceBoosterModifier,
  ExpBoosterModifier,
  ExtraModifierModifier,
  MegaEvolutionAccessModifier,
  MoneyMultiplierModifier,
  ShinyRateBoosterModifier,
  TempCritBoosterModifier,
  TempStatStageBoosterModifier,
} from "#modifiers/modifier";
import { ModifierType } from "#modifiers/modifier-type";
import { ModifierData } from "#system/modifier-data";
import { BooleanHolder, NumberHolder } from "#utils/common";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

interface MockMonOpts {
  id: number;
  speciesId?: SpeciesId;
  name?: string;
  hp?: number;
  maxHp?: number;
  types?: PokemonType[];
  isPlayer?: boolean;
  status?: StatusEffect | null;
  tags?: BattlerTagType[];
  stages?: Partial<Record<Stat, number>>;
}

function makeMockMon(opts: MockMonOpts) {
  const maxHp = opts.maxHp ?? 100;
  let curHp = opts.hp ?? maxHp;
  const types = opts.types ?? [PokemonType.NORMAL];
  const tags = new Map<BattlerTagType, { tagType: BattlerTagType }>((opts.tags ?? []).map(t => [t, { tagType: t }]));
  const stages: Record<number, number> = {
    [Stat.ATK]: 0,
    [Stat.DEF]: 0,
    [Stat.SPATK]: 0,
    [Stat.SPDEF]: 0,
    [Stat.SPD]: 0,
    [Stat.ACC]: 0,
    [Stat.EVA]: 0,
    ...(opts.stages ?? {}),
  };
  const baseStats = [80, 80, 80, 80, 80, 80];
  const speciesId = opts.speciesId ?? SpeciesId.PIKACHU;
  const moveset = [
    { moveId: MoveId.TACKLE, ppUsed: 8, ppUp: 0, getMovePp: () => 35, getName: () => "Tackle" },
    { moveId: MoveId.THUNDERBOLT, ppUsed: 14, ppUp: 0, getMovePp: () => 15, getName: () => "Thunderbolt" },
  ];
  const mon: Record<string, unknown> = {
    id: opts.id,
    name: opts.name ?? "Pikachu",
    level: 20,
    ivs: [10, 10, 10, 10, 10, 10],
    nature: Nature.HARDY,
    teraType: PokemonType.ELECTRIC,
    shiny: false,
    variant: 0,
    friendship: 50,
    species: { speciesId, name: opts.name ?? "Pikachu", baseStats },
    getSpeciesForm: () => ({ speciesId }),
    get hp() {
      return curHp;
    },
    set hp(v: number) {
      curHp = v;
    },
    getMaxHp: () => maxHp,
    isFullHp: () => curHp >= maxHp,
    getHpRatio: () => curHp / maxHp,
    isFainted: () => curHp <= 0,
    isPlayer: () => opts.isPlayer ?? true,
    isEnemy: () => !(opts.isPlayer ?? true),
    isActive: () => curHp > 0,
    getTypes: () => [...types],
    isOfType: (t: PokemonType) => types.includes(t),
    status: opts.status ? { effect: opts.status } : null,
    resetStatus: vi.fn(() => {
      mon.status = null;
    }),
    heal: vi.fn((amt: number) => {
      curHp = Math.min(maxHp, curHp + amt);
      return amt;
    }),
    damageAndUpdate: vi.fn((amt: number) => {
      curHp = Math.max(0, curHp - amt);
      return amt;
    }),
    getStatStage: (s: Stat) => stages[s] ?? 0,
    setStatStage: (s: Stat, v: number) => {
      stages[s] = v;
    },
    getTag: (t: BattlerTagType) => tags.get(t),
    addTag: (t: BattlerTagType) => {
      tags.set(t, { tagType: t });
      return true;
    },
    removeTag: (t: BattlerTagType) => tags.delete(t),
    getMoveset: () => moveset,
    moveset,
    getOpponents: () => [],
    getAllies: () => [],
    getAlly: () => undefined,
    getBattlerIndex: () => (opts.isPlayer === false ? 2 : 0),
    getNameToRender: () => opts.name ?? "Pikachu",
    hasAbility: () => false,
    hasAbilityWithAttr: () => false,
    getAllActiveAbilityAttrs: () => [],
    getActiveAbilitySources: () => [],
    getHeldItems: () => [],
    isBoss: () => false,
    getMoveType: (move: { type: PokemonType }) => move.type,
    getMoveCategory: (_target: unknown, move: { category: number }) => move.category,
    getAbility: () => ({ id: 0, name: "Static", ignorable: true, suppressable: true, hasAttr: () => false }),
    calculateStats: vi.fn(),
    updateInfo: vi.fn(),
    battleData: { erAbilityProvenance: [] },
    turnData: { erAbilityProvenance: [], attacksReceived: [] },
    summonData: { erAbilityProvenance: [], stats: [100, 100, 100, 100, 100, 100] },
    waveData: { entryEffectsFired: new Set<string>() },
    randBattleSeedInt: () => 0,
  };
  return { mon: mon as unknown as Pokemon, raw: mon, stages, tags, baseStats, moveset };
}

describe("Item Studio Engine — Decoupled Vocabulary, Runtime & Persistence", () => {
  let prevScene: BattleScene;
  let mockScene: {
    modifiers: unknown[];
    pokeballCounts: Record<number, number>;
    currentBattle: { waveIndex: number };
    addModifier: ReturnType<typeof vi.fn>;
    removeModifier: ReturnType<typeof vi.fn>;
    queueMessage: ReturnType<typeof vi.fn>;
    addMoney: ReturnType<typeof vi.fn>;
    getPlayerParty: ReturnType<typeof vi.fn>;
    getPlayerField: ReturnType<typeof vi.fn>;
    getEnemyField: ReturnType<typeof vi.fn>;
    getField: ReturnType<typeof vi.fn>;
    enemyModifiers: unknown[];
    findModifiers: ReturnType<typeof vi.fn>;
    phaseManager: { queueMessage: ReturnType<typeof vi.fn>; unshiftNew: ReturnType<typeof vi.fn> };
  };

  beforeEach(() => {
    prevScene = globalScene;
    mockScene = {
      modifiers: [],
      pokeballCounts: { [PokeballType.POKEBALL]: 5, [PokeballType.MASTER_BALL]: 0 },
      currentBattle: { waveIndex: 10 },
      addModifier: vi.fn((m: unknown) => {
        mockScene.modifiers.push(m);
        return true;
      }),
      removeModifier: vi.fn((m: unknown) => {
        const idx = mockScene.modifiers.indexOf(m);
        if (idx >= 0) {
          mockScene.modifiers.splice(idx, 1);
        }
        return true;
      }),
      queueMessage: vi.fn(),
      addMoney: vi.fn(),
      getPlayerParty: vi.fn(() => []),
      getPlayerField: vi.fn(() => []),
      getEnemyField: vi.fn(() => []),
      getField: vi.fn(() => []),
      enemyModifiers: [],
      findModifiers: vi.fn((filter: (m: unknown) => boolean, isPlayer = true) =>
        (isPlayer ? mockScene.modifiers : mockScene.enemyModifiers).filter(filter),
      ),
      phaseManager: { queueMessage: vi.fn(), unshiftNew: vi.fn() },
    };
    initGlobalScene(mockScene as unknown as BattleScene);
  });

  afterEach(() => {
    vi.restoreAllMocks();
    initGlobalScene(prevScene);
  });

  it("exports full pure item vocabulary and validates all 70+ decomposed catalog items", () => {
    const vocab = exportItemVocabulary();
    expect(vocab.consumableEffects.length).toBe(CONSUMABLE_EFFECT_REGISTRY.length);
    expect(vocab.consumableEffects.length).toBeGreaterThanOrEqual(25);
    expect(vocab.passiveEffects.length).toBe(PASSIVE_EFFECT_REGISTRY.length);
    expect(vocab.passiveEffects.length).toBeGreaterThanOrEqual(10);
    expect(vocab.hash.length).toBe(14);

    const catalog = buildDecomposedItemCatalog();
    expect(catalog.length).toBeGreaterThanOrEqual(65);
    const heldCount = catalog.filter(e => e.kind === "held").length;
    const consumableCount = catalog.filter(e => e.kind === "consumable").length;
    const passiveCount = catalog.filter(e => e.kind === "passive").length;
    expect(heldCount).toBeGreaterThanOrEqual(40);
    expect(consumableCount).toBeGreaterThanOrEqual(14);
    expect(passiveCount).toBeGreaterThanOrEqual(10);

    for (const entry of catalog) {
      expect(validateCustomItemBlueprint(entry.blueprint), entry.id).toEqual([]);
      if (entry.blueprint.composition?.length > 0) {
        expect(validateComposition(entry.blueprint.composition), entry.id).toEqual([]);
        const compiled = compileComposition(entry.blueprint.composition);
        expect(compiled.length, entry.id).toBeGreaterThan(0);
      }
    }
  });

  it("registers CustomHeldItemModifier and CustomPassiveItemModifier in save persistence", () => {
    expect(resolveErModifierClass("CustomHeldItemModifier")).toBe(CustomHeldItemModifier);
    expect(resolveErModifierClass("CustomPassiveItemModifier")).toBe(CustomPassiveItemModifier);
    const reg = initCustomItems({
      literal_name_guard: {
        version: 1,
        id: "literal_name_guard",
        name: "Solar Crown Test",
        description: "Verifies literal name getter and lowercase icon key.",
        kind: "passive",
        tier: "ROGUE",
        weight: 6,
        maxStack: 1,
        icon: "SHINY_CHARM",
        passiveEffects: [{ block: "passive.exp-multiplier", params: { percent: 20 } }],
        composition: [],
      },
    });
    expect(reg.registered).toBe(1);
    const mt = (
      modifierTypes as unknown as Record<
        string,
        (() => { name: string; iconImage: string; getDescription: () => string }) | undefined
      >
    ).ER_CUSTOM_LITERAL_NAME_GUARD?.();
    expect(mt?.name).toBe("Solar Crown Test");
    expect(mt?.getDescription()).toBe("Verifies literal name getter and lowercase icon key.");
    expect(mt?.iconImage).toBe("shiny_charm");
  });

  it("executes hybrid Air Balloon consumption (only on hit), additive & multiplicative stack scaling, and species filters", () => {
    const res = initCustomItems({
      "test-air-balloon": {
        version: 1,
        id: "test-air-balloon",
        name: "Test Air Balloon",
        description: "Ground immune until hit.",
        kind: "held",
        tier: "ULTRA",
        weight: 8,
        maxStack: 2,
        icon: "er_air_balloon",
        consumable: false,
        transferable: true,
        stackMode: "none",
        composition: [
          {
            key: "ground-immune",
            when: { block: "calc.move-immunity" },
            if: [],
            do: [{ block: "effect.immune-to-type", params: { type: "GROUND" } }],
            chance: 100,
          },
          {
            key: "pop-on-hit",
            when: { block: "event.after-hit" },
            if: [{ block: "move.damaging" }],
            do: [{ block: "effect.consume-held-item" }],
            chance: 100,
          },
        ],
      },
      "test-wide-lens": {
        version: 1,
        id: "test-wide-lens",
        name: "Test Wide Lens",
        description: "+10% accuracy per stack (additive).",
        kind: "held",
        tier: "ULTRA",
        weight: 8,
        maxStack: 3,
        icon: "wide_lens",
        stackMode: "additive",
        composition: [
          {
            key: "acc-boost",
            when: { block: "calc.accuracy" },
            if: [],
            do: [{ block: "effect.multiply-accuracy", params: { multiplier: 1.1 } }],
            chance: 100,
          },
        ],
      },
      "test-compound-orb": {
        version: 1,
        id: "test-compound-orb",
        name: "Test Compound Orb",
        description: "1.2x damage compounding per stack.",
        kind: "held",
        tier: "ROGUE",
        weight: 5,
        maxStack: 3,
        icon: "er_life_orb",
        stackMode: "multiplicative",
        speciesFilter: { species: ["Pikachu"] },
        composition: [
          {
            key: "dmg-boost",
            when: { block: "calc.damage-dealt" },
            if: [],
            do: [{ block: "effect.multiply-damage-dealt", params: { multiplier: 1.2 } }],
            chance: 100,
          },
        ],
      },
      "test-mold-charm": {
        version: 1,
        id: "test-mold-charm",
        name: "Test Mold Charm",
        description: "Ignores target abilities.",
        kind: "held",
        tier: "ROGUE",
        weight: 5,
        maxStack: 1,
        icon: "er_expert_belt",
        composition: [
          {
            key: "mold-bypass",
            when: { block: "calc.ability-bypass" },
            if: [],
            do: [{ block: "effect.ignore-target-abilities" }],
            chance: 100,
          },
        ],
      },
    });
    expect(res.heldRegistered).toBe(4);

    const pika = makeMockMon({ id: 101, speciesId: SpeciesId.PIKACHU, name: "Pikachu" });
    const zard = makeMockMon({ id: 102, speciesId: SpeciesId.CHARIZARD, name: "Charizard" });
    const dummyType = new ModifierType(
      () => "Dummy",
      "leftovers",
      () => null,
    );
    dummyType.id = "ER_TEST_DUMMY";
    const balloon = new CustomHeldItemModifier(dummyType, 101, "test-air-balloon", 2);
    const wideLens = new CustomHeldItemModifier(dummyType, 101, "test-wide-lens", 3);
    const compoundPika = new CustomHeldItemModifier(dummyType, 101, "test-compound-orb", 2);
    const compoundZard = new CustomHeldItemModifier(dummyType, 102, "test-compound-orb", 2);
    const moldCharm = new CustomHeldItemModifier(dummyType, 101, "test-mold-charm", 1);

    const mods = [balloon, wideLens, compoundPika, compoundZard, moldCharm];
    mockScene.modifiers = mods;

    // 1. Presence check via getCustomHeldItemAttrs exposes MoveAbilityBypassAbAttr!
    const activeAttrs = getCustomHeldItemAttrs(pika.mon);
    expect(activeAttrs.some(a => a.is("MoveAbilityBypassAbAttr"))).toBe(true);

    // 2. Additive stackMode (3 stacks of 1.1x accuracy on 80 -> 80 + 8*3 = 104)
    const acc = new NumberHolder(80);
    applyCustomHeldItemAttrs("SetMoveAccuracyAbAttr", {
      pokemon: pika.mon,
      move: allMoves[MoveId.THUNDERBOLT],
      accuracy: acc,
      simulated: false,
    } as never);
    expect(acc.value).toBeCloseTo(104, 4);

    // 3. Multiplicative stackMode (2 stacks of 1.2x damage on 100 -> 144) AND speciesFilter skips Charizard!
    const dmgPika = new NumberHolder(100);
    applyCustomHeldItemAttrs("MoveDamageBoostAbAttr", {
      pokemon: pika.mon,
      opponent: zard.mon,
      move: allMoves[MoveId.THUNDERBOLT],
      damage: dmgPika,
      simulated: false,
    } as never);
    expect(dmgPika.value).toBe(144);

    const dmgZard = new NumberHolder(100);
    applyCustomHeldItemAttrs("MoveDamageBoostAbAttr", {
      pokemon: zard.mon,
      opponent: pika.mon,
      move: allMoves[MoveId.FLAMETHROWER],
      damage: dmgZard,
      simulated: false,
    } as never);
    expect(dmgZard.value).toBe(100);

    // 4. Air Balloon pops ONLY on after-hit (stackCount 2 -> 1, then second hit removes modifier!)
    expect(balloon.stackCount).toBe(2);
    applyCustomHeldItemAttrs("PostDefendAbAttr", {
      pokemon: pika.mon,
      opponent: zard.mon,
      attacker: zard.mon,
      move: allMoves[MoveId.TACKLE],
      damage: 20,
      hitResult: HitResult.EFFECTIVE,
      simulated: false,
    } as never);
    expect(balloon.stackCount).toBe(1);
    expect(mods).toContain(balloon);

    applyCustomHeldItemAttrs("PostDefendAbAttr", {
      pokemon: pika.mon,
      opponent: zard.mon,
      attacker: zard.mon,
      move: allMoves[MoveId.TACKLE],
      damage: 20,
      hitResult: HitResult.EFFECTIVE,
      simulated: false,
    } as never);
    expect(mods).not.toContain(balloon);
  });

  it("executes White Herb, Mental Herb, Lucky Heart, Leppa Berry, Rocky Helmet, and Eviolite decoupled effects", () => {
    initCustomItems({
      "test-herbs-pack": {
        version: 1,
        id: "test-herbs-pack",
        name: "Test Utility Pack",
        description: "Tests White Herb, Mental Herb, Leppa Berry, Lucky Heart, Rocky Helmet, Eviolite.",
        kind: "held",
        tier: "ULTRA",
        weight: 5,
        maxStack: 1,
        icon: "white_herb",
        composition: [
          {
            key: "white-herb",
            when: { block: "event.stat-changed" },
            if: [{ block: "stage.has-negative", params: { who: "holder" } }],
            do: [{ block: "effect.reset-negative-stages", params: { target: "holder" } }],
            chance: 100,
          },
          {
            key: "mental-herb",
            when: { block: "event.end-of-turn" },
            if: [{ block: "tag.has-mental", params: { who: "holder" } }],
            do: [
              { block: "effect.cure-mental-tags", params: { target: "holder" } },
              { block: "effect.restore-pp", params: { target: "holder", which: "lowest-pp", amount: 10 } },
            ],
            chance: 100,
          },
          {
            key: "lucky-heart",
            when: { block: "calc.effect-chance" },
            if: [],
            do: [{ block: "effect.add-effect-chance", params: { bonus: 15 } }],
            chance: 100,
          },
          {
            key: "rocky-helmet",
            when: { block: "event.after-hit" },
            if: [{ block: "move.flag", params: { flag: "MAKES_CONTACT" } }],
            do: [{ block: "effect.damage-percent", params: { target: "other", percent: 17, basedOn: "target" } }],
            chance: 100,
          },
          {
            key: "eviolite-def",
            when: { block: "calc.stat-value" },
            if: [{ block: "mon.not-fully-evolved", params: { who: "holder" } }],
            do: [{ block: "effect.multiply-stat", params: { stat: "DEF", multiplier: 1.5 } }],
            chance: 100,
          },
        ],
      },
    });

    const pika = makeMockMon({
      id: 201,
      speciesId: SpeciesId.PIKACHU,
      name: "Pikachu",
      stages: { [Stat.ATK]: -2, [Stat.SPD]: 2 },
      tags: [BattlerTagType.TAUNT, BattlerTagType.ENCORE],
    });
    const foe = makeMockMon({
      id: 202,
      speciesId: SpeciesId.CHARIZARD,
      name: "Charizard",
      isPlayer: false,
      maxHp: 200,
    });
    const dummyType = new ModifierType(
      () => "Pack",
      "white_herb",
      () => null,
    );
    dummyType.id = "ER_TEST_PACK";
    const mod = new CustomHeldItemModifier(dummyType, 201, "test-herbs-pack", 1);
    mockScene.modifiers = [mod];

    // White Herb resets -2 ATK to 0 while keeping +2 SPD!
    applyCustomHeldItemAttrs("PostStatStageChangeAbAttr", {
      pokemon: pika.mon,
      stats: [Stat.ATK],
      stages: -2,
      simulated: false,
    } as never);
    expect(pika.stages[Stat.ATK]).toBe(0);
    expect(pika.stages[Stat.SPD]).toBe(2);

    // Mental Herb clears TAUNT & ENCORE + Leppa Berry restores 10 PP to Thunderbolt (14 -> 4 used)!
    applyCustomHeldItemAttrs("PostTurnAbAttr", { pokemon: pika.mon, simulated: false } as never);
    expect(pika.tags.has(BattlerTagType.TAUNT)).toBe(false);
    expect(pika.tags.has(BattlerTagType.ENCORE)).toBe(false);
    expect(pika.moveset[1].ppUsed).toBe(4);

    // Lucky Heart adds +15% flat secondary effect chance (10 -> 25)
    const chance = new NumberHolder(10);
    applyCustomHeldItemAttrs("MoveEffectChanceMultiplierAbAttr", {
      pokemon: pika.mon,
      move: allMoves[MoveId.THUNDERBOLT],
      chance,
      simulated: false,
    } as never);
    expect(chance.value).toBe(25);

    // Rocky Helmet deals 17% of foe's 200 max HP = 34 indirect damage on contact
    applyCustomHeldItemAttrs("PostDefendAbAttr", {
      pokemon: pika.mon,
      opponent: foe.mon,
      attacker: foe.mon,
      move: allMoves[MoveId.TACKLE],
      damage: 15,
      hitResult: HitResult.EFFECTIVE,
      simulated: false,
    } as never);
    expect(foe.mon.hp).toBe(166);

    // Eviolite boosts DEF 1.5x for NFE Pikachu (100 -> 150)
    const defVal = new NumberHolder(100);
    applyCustomHeldItemAttrs("StatMultiplierAbAttr", {
      pokemon: pika.mon,
      stat: Stat.DEF,
      statVal: defVal,
      move: allMoves[MoveId.NONE],
      simulated: false,
    } as never);
    expect(defVal.value).toBe(150);
  });

  it("executes parameterized Consumable / Picker effects safely without mutating species.baseStats", () => {
    const pika = makeMockMon({ id: 301, hp: 40, maxHp: 100, status: StatusEffect.BURN });
    const origSpeciesStats = [...pika.baseStats];
    const addedMods: unknown[] = [];
    mockScene.addModifier.mockImplementation((m: unknown) => {
      addedMods.push(m);
      return true;
    });
    mockScene.getPlayerParty.mockReturnValue([pika.mon]);

    // Chosen stat Bottle Cap (IVs) + Vitamin (BaseStatModifier without touching species.baseStats!)
    expect(
      applyItemEffectRef(
        pika.mon,
        { block: "item.boost-iv", params: { stat: "chosen-stat", setToMax: true } },
        { selectedStat: "SPD" },
      ),
    ).toBe(true);
    expect(pika.mon.ivs[Stat.SPD]).toBe(31);
    expect(pika.mon.ivs[Stat.ATK]).toBe(10);

    expect(
      applyItemEffectRef(
        pika.mon,
        { block: "item.boost-base-stat", params: { stat: "chosen-stat", amount: 2 } },
        { selectedStat: "SPATK" },
      ),
    ).toBe(true);
    expect(pika.baseStats).toEqual(origSpeciesStats);
    expect(addedMods.some(m => m instanceof BaseStatModifier)).toBe(true);

    // Nature Mint, Tera Shard, PP Max (on chosen move index 1), Shiny Upgrade, Temp X-Item + Dire Hit + Lure
    expect(
      applyItemEffectRef(
        pika.mon,
        { block: "item.set-nature", params: { nature: "chosen-nature" } },
        { selectedNature: "TIMID" },
      ),
    ).toBe(true);
    expect(pika.mon.nature).toBe(Nature.TIMID);

    expect(
      applyItemEffectRef(
        pika.mon,
        { block: "item.change-tera-type", params: { teraType: "chosen-type" } },
        { selectedType: "DRAGON" },
      ),
    ).toBe(true);
    expect(pika.mon.teraType).toBe(PokemonType.DRAGON);

    expect(
      applyItemEffectRef(
        pika.mon,
        { block: "item.pp-up", params: { amount: 3, which: "chosen-move" } },
        { selectedMoveIndex: 1 },
      ),
    ).toBe(true);
    expect(pika.moveset[1].ppUp).toBe(3);
    expect(pika.moveset[0].ppUp).toBe(0);

    expect(applyItemEffectRef(pika.mon, { block: "item.make-shiny", params: { tier: "rare" } })).toBe(true);
    expect(pika.mon.shiny).toBe(true);
    expect(pika.mon.variant).toBe(1);

    expect(
      applyItemEffectRef(null, { block: "item.temp-stat-boost", params: { stat: "ATK", stages: 2, waves: 5 } }),
    ).toBe(true);
    expect(applyItemEffectRef(null, { block: "item.temp-crit-boost", params: { stages: 1, waves: 5 } })).toBe(true);
    expect(applyItemEffectRef(null, { block: "item.temp-double-battle", params: { waves: 10 } })).toBe(true);
    expect(addedMods.some(m => m instanceof TempStatStageBoosterModifier)).toBe(true);
    expect(addedMods.some(m => m instanceof TempCritBoosterModifier)).toBe(true);
    expect(addedMods.some(m => m instanceof DoubleBattleChanceBoosterModifier)).toBe(true);

    // Custom-list multi-effect consumable via CustomConsumableItemModifier
    initCustomItems({
      "shrine-elixir": {
        version: 1,
        id: "shrine-elixir",
        name: "Shrine Elixir",
        description: "Pick a shrine blessing.",
        kind: "consumable",
        tier: "ROGUE",
        weight: 5,
        maxStack: 1,
        icon: "full_restore",
        ui: {
          partyPicker: true,
          partyFilter: "any",
          listPicker: "custom-list",
          listTitle: "Choose a Blessing",
          customOptions: [
            {
              id: "full-blessing",
              label: "Full Cleanse + Master Ball",
              effects: [
                { block: "item.heal-hp-percent", params: { percent: 100, scope: "target" } },
                { block: "item.cure-status", params: { status: "ANY", scope: "target" } },
                { block: "item.add-pokeballs", params: { ballType: "MASTER_BALL", amount: 1 } },
              ],
            },
          ],
        },
        effects: [],
      },
    });
    const beforeMaster = globalScene.pokeballCounts[PokeballType.MASTER_BALL] || 0;
    const dummyType = new ModifierType(
      () => "Shrine Elixir",
      "full_restore",
      () => null,
    );
    dummyType.id = "ER_TEST_SHRINE";
    const consMod = new CustomConsumableItemModifier(dummyType, pika.mon.id, "shrine-elixir", 0);
    expect(consMod.apply([pika.mon])).toBe(true);
    expect(pika.mon.hp).toBe(100);
    expect(pika.mon.status).toBeNull();
    expect(globalScene.pokeballCounts[PokeballType.MASTER_BALL]).toBe(beforeMaster + 1);
  });

  it("executes Run-Wide Passive Relics and Party-Wide Battle Auras for player Pokemon only", () => {
    const res = initCustomItems({
      "solar-crown": {
        version: 1,
        id: "solar-crown",
        name: "Solar Crown",
        description:
          "+1 Shiny Charm, +40% Money, +1 Shop Slot, +50% EXP, Mega Unlock, and party Fire moves get 1.25x power.",
        kind: "passive",
        tier: "MASTER",
        weight: 3,
        maxStack: 2,
        icon: "shiny_charm",
        passiveEffects: [
          { block: "passive.shiny-rate", params: { bonusRolls: 1 } },
          { block: "passive.money-multiplier", params: { percent: 40 } },
          { block: "passive.extra-shop-slot", params: { slots: 1 } },
          { block: "passive.exp-multiplier", params: { percent: 50 } },
          { block: "passive.unlock-mechanic", params: { mechanic: "mega" } },
        ],
        composition: [
          {
            key: "party-fire-aura",
            when: { block: "calc.move-power" },
            if: [{ block: "move.type", params: { type: "FIRE" } }],
            do: [{ block: "effect.multiply-power", params: { multiplier: 1.25 } }],
            chance: 100,
          },
        ],
      },
    });
    expect(res.passiveRegistered).toBe(1);
    const reg = modifierTypes as unknown as Record<string, () => ModifierType>;
    const mt = reg.ER_CUSTOM_SOLAR_CROWN();
    const passiveMod = mt.newModifier() as CustomPassiveItemModifier;
    expect(passiveMod).toBeInstanceOf(CustomPassiveItemModifier);

    const addedMods: unknown[] = [];
    mockScene.addModifier.mockImplementation((m: unknown) => {
      addedMods.push(m);
      return true;
    });
    expect(passiveMod.apply()).toBe(true);
    expect(addedMods.some(m => m instanceof ShinyRateBoosterModifier)).toBe(true);
    expect(addedMods.some(m => m instanceof MoneyMultiplierModifier)).toBe(true);
    expect(addedMods.some(m => m instanceof ExtraModifierModifier)).toBe(true);
    expect(addedMods.some(m => m instanceof ExpBoosterModifier)).toBe(true);
    expect(addedMods.some(m => m instanceof MegaEvolutionAccessModifier)).toBe(true);

    // Party-wide Battle Aura boosts player Fire move 100 -> 125, leaves enemy Fire move at 100!
    mockScene.modifiers = [passiveMod];
    const ally = makeMockMon({ id: 401, isPlayer: true });
    const enemy = makeMockMon({ id: 402, isPlayer: false });

    const playerPow = new NumberHolder(100);
    applyCustomHeldItemAttrs("MovePowerBoostAbAttr", {
      pokemon: ally.mon,
      opponent: enemy.mon,
      move: allMoves[MoveId.FLAMETHROWER],
      power: playerPow,
      simulated: false,
    } as never);
    expect(playerPow.value).toBe(125);

    const enemyPow = new NumberHolder(100);
    applyCustomHeldItemAttrs("MovePowerBoostAbAttr", {
      pokemon: enemy.mon,
      opponent: ally.mon,
      move: allMoves[MoveId.FLAMETHROWER],
      power: enemyPow,
      simulated: false,
    } as never);
    expect(enemyPow.value).toBe(100);
  });

  it("executes Ward-Stone-class persistent charges, atomic CC pre-blocks, wave recharge, drainOnSteal, and save persistence", () => {
    const catalog = buildDecomposedItemCatalog();
    const gws = catalog.find(e => e.id === "greater-ward-stone")!;
    expect(gws).toBeDefined();
    expect(gws.blueprint.charges?.maxCharges).toBe(2);
    expect(gws.blueprint.charges?.rechargeWaves).toBe(15);

    initCustomItems({ "greater-ward-stone": gws.blueprint });
    const { mon: holder } = makeMockMon({ id: 701, name: "Garchomp", isPlayer: true });
    const { mon: foe } = makeMockMon({ id: 702, name: "Gengar", isPlayer: false });
    const mt = (modifierTypes as unknown as Record<string, () => ModifierType>).ER_CUSTOM_GREATER_WARD_STONE();
    const mod = new CustomHeldItemModifier(mt, holder.id, "greater-ward-stone");
    mockScene.modifiers.push(mod);

    expect(mod.charges).toBe(2);
    expect(mod.getArgs()).toEqual([holder.id, "greater-ward-stone", 2, 0]);
    expect(mod.shouldDrainOnSteal()).toBe(true);

    // 1. Simulated status check returns cancelled=true WITHOUT spending a charge!
    const simCancelled = new BooleanHolder(false);
    applyCustomHeldItemAttrs("StatusEffectImmunityAbAttr", {
      pokemon: holder,
      effect: StatusEffect.BURN,
      cancelled: simCancelled,
      simulated: true,
      sourcePokemon: foe,
    } as never);
    expect(simCancelled.value).toBe(true);
    expect(mod.charges).toBe(2);

    // 2. Self-inflicted status (e.g. Rest) is NOT blocked when ignoreSelf=true!
    const selfCancelled = new BooleanHolder(false);
    applyCustomHeldItemAttrs("StatusEffectImmunityAbAttr", {
      pokemon: holder,
      effect: StatusEffect.SLEEP,
      cancelled: selfCancelled,
      simulated: false,
      sourcePokemon: holder,
    } as never);
    expect(selfCancelled.value).toBe(false);
    expect(mod.charges).toBe(2);

    // 3. Live external Burn blocks and atomically spends 1 charge (2 -> 1)!
    const liveBurn = new BooleanHolder(false);
    applyCustomHeldItemAttrs("StatusEffectImmunityAbAttr", {
      pokemon: holder,
      effect: StatusEffect.BURN,
      cancelled: liveBurn,
      simulated: false,
      sourcePokemon: foe,
    } as never);
    expect(liveBurn.value).toBe(true);
    expect(mod.charges).toBe(1);

    // 4. Live external ER Frostbite CC tag blocks and spends the 2nd charge (1 -> 0)!
    const liveFrost = new BooleanHolder(false);
    applyCustomHeldItemAttrs("BattlerTagImmunityAbAttr", {
      pokemon: holder,
      tag: { tagType: BattlerTagType.ER_FROSTBITE, sourceId: foe.id },
      cancelled: liveFrost,
      simulated: false,
    } as never);
    expect(liveFrost.value).toBe(true);
    expect(mod.charges).toBe(0);

    // 5. With 0 charges left, another Burn is NOT blocked!
    const emptyBurn = new BooleanHolder(false);
    applyCustomHeldItemAttrs("StatusEffectImmunityAbAttr", {
      pokemon: holder,
      effect: StatusEffect.BURN,
      cancelled: emptyBurn,
      simulated: false,
      sourcePokemon: foe,
    } as never);
    expect(emptyBurn.value).toBe(false);
    expect(mod.charges).toBe(0);

    // 6. Wave recharge: 14 won waves -> still 0; 15th won wave -> refills BOTH charges to 2!
    for (let w = 0; w < 14; w++) {
      advanceAllCustomItemCharges();
    }
    expect(mod.charges).toBe(0);
    expect(mod.waveProgress).toBe(14);
    advanceAllCustomItemCharges();
    expect(mod.charges).toBe(2);
    expect(mod.waveProgress).toBe(0);

    // 7. Stealing drains charges to 0!
    mod.drainCharges();
    expect(mod.charges).toBe(0);
  });

  it("executes conditional charge buildup, charge-scaled damage, atomic spend-charge burst, party crit-charge relic, ability charges, and custom icon resolution", () => {
    const catalog = buildDecomposedItemCatalog();
    const cap = catalog.find(e => e.id === "kinetic-capacitor")!;
    const aegis = catalog.find(e => e.id === "aegis-ward-relic")!;
    expect(cap).toBeDefined();
    expect(aegis).toBeDefined();

    initCustomItems({
      "kinetic-capacitor": cap.blueprint,
      "aegis-ward-relic": aegis.blueprint,
    });

    const { mon: holder } = makeMockMon({ id: 801, name: "Electivire", hp: 100, maxHp: 200, isPlayer: true });
    const { mon: foe } = makeMockMon({ id: 802, name: "Tyranitar", hp: 200, maxHp: 200, isPlayer: false });
    const mtCap = (modifierTypes as unknown as Record<string, () => ModifierType>).ER_CUSTOM_KINETIC_CAPACITOR();
    const modCap = new CustomHeldItemModifier(mtCap, holder.id, "kinetic-capacitor");
    mockScene.modifiers.push(modCap);

    // Starts at 0 charges
    expect(modCap.charges).toBe(0);

    const damagingMove = allMoves[MoveId.TACKLE];

    // Hit holder 3 times -> gains 3 charges
    for (let i = 0; i < 3; i++) {
      applyCustomHeldItemAttrs("PostDefendAbAttr", {
        pokemon: holder,
        opponent: foe,
        attacker: foe,
        move: damagingMove,
        damage: 20,
        hitResult: HitResult.EFFECTIVE,
        simulated: false,
      } as never);
    }
    expect(modCap.charges).toBe(3);

    // At 3 charges, calc.damage-dealt scales by +30% (100 -> 130)
    const dmg3 = new NumberHolder(100);
    applyCustomHeldItemAttrs("MoveDamageBoostAbAttr", {
      pokemon: holder,
      defender: foe,
      move: damagingMove,
      damage: dmg3,
    } as never);
    expect(dmg3.value).toBe(130);

    // At 3 charges (< 5), atomic spend-charge payoff does NOT trigger
    applyCustomHeldItemAttrs("PostAttackAbAttr", {
      pokemon: holder,
      opponent: foe,
      defender: foe,
      move: damagingMove,
      damage: 20,
      hitResult: HitResult.EFFECTIVE,
      simulated: false,
    } as never);
    expect(modCap.charges).toBe(3);
    expect(holder.hp).toBe(100);

    // Hit 2 more times -> reaches 5 max charges -> attack discharges ALL 5 charges, heals 35% (70 HP) & +2 SPD!
    for (let i = 0; i < 2; i++) {
      applyCustomHeldItemAttrs("PostDefendAbAttr", {
        pokemon: holder,
        opponent: foe,
        attacker: foe,
        move: damagingMove,
        damage: 20,
        hitResult: HitResult.EFFECTIVE,
        simulated: false,
      } as never);
    }
    expect(modCap.charges).toBe(5);
    applyCustomHeldItemAttrs("PostAttackAbAttr", {
      pokemon: holder,
      opponent: foe,
      defender: foe,
      move: damagingMove,
      damage: 20,
      hitResult: HitResult.EFFECTIVE,
      simulated: false,
    } as never);
    expect(modCap.charges).toBe(0);
    expect(mockScene.phaseManager.unshiftNew).toHaveBeenCalled();

    // Party-wide Aegis Ward Relic: starts at 3 charges, blocks a live crit spending 1 charge (3 -> 2), and reduces damage taken by -10% at 2 charges!
    const mtAegis = (modifierTypes as unknown as Record<string, () => ModifierType>).ER_CUSTOM_AEGIS_WARD_RELIC();
    const modAegis = new CustomPassiveItemModifier(mtAegis, "aegis-ward-relic", 1);
    mockScene.modifiers.push(modAegis);
    expect(modAegis.charges).toBe(3);

    const blockCrit = new BooleanHolder(false);
    applyCustomHeldItemAttrs("BlockCritAbAttr", {
      pokemon: holder,
      attacker: foe,
      move: damagingMove,
      blockCrit,
      simulated: false,
    } as never);
    expect(blockCrit.value).toBe(true);
    expect(modAegis.charges).toBe(2);

    const dmgTaken = new NumberHolder(100);
    applyCustomHeldItemAttrs("ReceivedMoveDamageMultiplierAbAttr", {
      pokemon: holder,
      attacker: foe,
      move: damagingMove,
      damage: dmgTaken,
    } as never);
    expect(dmgTaken.value).toBe(90);

    // Standalone Ability using decoupled charge slot "frost" (works completely independently of any item!)
    const abRules = compileComposition([
      {
        key: "frost-gain",
        when: { block: "event.after-my-hit" },
        if: [{ block: "move.damaging" }],
        do: [{ block: "effect.gain-charge", params: { target: "holder", amount: 1, max: 4, slot: "frost" } }],
        chance: 100,
      },
      {
        key: "frost-power",
        when: { block: "calc.move-power" },
        if: [
          { block: "charge.compare", params: { who: "holder", cmp: "gte", compareTo: "number", n: 1, slot: "frost" } },
        ],
        do: [
          {
            block: "effect.multiply-power-per-charge",
            params: { percentPerCharge: 20, maxBonusPercent: 80, slot: "frost" },
          },
        ],
        chance: 100,
      },
    ]);
    expect(getChargeCount(holder, "frost")).toBe(0);
    for (const a of abRules) {
      const atkP = {
        pokemon: holder,
        opponent: foe,
        defender: foe,
        move: damagingMove,
        damage: 20,
        hitResult: HitResult.EFFECTIVE,
        simulated: false,
      } as never;
      if (a.is("PostAttackAbAttr") && a.canApply(atkP)) {
        a.apply(atkP);
      }
    }
    expect(getChargeCount(holder, "frost")).toBe(1);
    const pow = new NumberHolder(100);
    for (const a of abRules) {
      if (
        a.is("MovePowerBoostAbAttr")
        && a.canApply({ pokemon: holder, defender: foe, move: damagingMove, power: pow } as never)
      ) {
        a.apply({ pokemon: holder, defender: foe, move: damagingMove, power: pow } as never);
      }
    }
    expect(pow.value).toBe(120);

    // Switch-out reset scope verification
    const swKey = "switch_reset_orb";
    initCustomItems({
      [swKey]: {
        ...cap.blueprint,
        id: swKey,
        charges: { maxCharges: 4, startCharges: 0, rechargeWaves: 0, resetScope: "switch" },
      },
    });
    const mtSw = (modifierTypes as unknown as Record<string, () => ModifierType>).ER_CUSTOM_SWITCH_RESET_ORB();
    const modSw = new CustomHeldItemModifier(mtSw, holder.id, swKey, 3, 0, 1);
    mockScene.modifiers.push(modSw);
    expect(modSw.charges).toBe(3);
    handleCustomItemPokemonSwitchOut(holder);
    expect(modSw.charges).toBe(0);

    // Custom icon resolution (er-assets URL, inline base64 fallback, and lowercase atlas)
    expect(
      resolveCustomItemIconKey("storm-orb", {
        ...cap.blueprint,
        customIconUrl: "images/items/custom/er_custom_storm_orb.png",
      }),
    ).toBe("er_custom_storm_orb");
    expect(
      resolveCustomItemIconKey("inline-orb", {
        ...cap.blueprint,
        customIconUrl: "",
        customIconDataUrl:
          "data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNk+M9QDwADhgGAWjR9awAAAABJRU5ErkJggg==",
      }),
    ).toBe("er_custom_inline_inline_orb");
  });

  describe("Relic Forge catalog, ER relic decomposition & passive run hooks", () => {
    const catalog = buildDecomposedItemCatalog();
    const entry = (id: string) => {
      const found = catalog.find(e => e.id === id);
      expect(found, id).toBeDefined();
      return found!;
    };
    const typeFor = (key: string): ModifierType =>
      (modifierTypes as unknown as Record<string, () => ModifierType>)[
        `ER_CUSTOM_${key.toUpperCase().replace(/[^A-Z0-9]+/g, "_")}`
      ]();
    const addPassive = (id: string, stacks = 1): CustomPassiveItemModifier => {
      initCustomItems({ [id]: entry(id).blueprint });
      const mod = new CustomPassiveItemModifier(typeFor(id), id, stacks);
      mockScene.modifiers.push(mod);
      return mod;
    };
    const scene = () => mockScene as unknown as Record<string, unknown>;

    it("ships ~114 entries (incl. all 26 ER relics) that validate, compile, and register through initCustomItems", () => {
      expect(catalog.length).toBeGreaterThanOrEqual(114);
      expect(new Set(catalog.map(e => e.id)).size).toBe(catalog.length);
      expect(catalog.filter(e => e.category === "Relics")).toHaveLength(26);
      for (const e of catalog) {
        expect(validateCustomItemBlueprint(e.blueprint), e.id).toEqual([]);
        if ((e.blueprint.composition?.length ?? 0) > 0) {
          expect(validateComposition(e.blueprint.composition!), e.id).toEqual([]);
          expect(compileComposition(e.blueprint.composition!).length, e.id).toBeGreaterThan(0);
        }
      }
      const res = initCustomItems(Object.fromEntries(catalog.map(e => [e.id, e.blueprint])));
      expect(res.registered).toBe(catalog.length);
      expect(res.skippedInvalid).toBe(0);

      for (const id of ["choice-band", "choice-specs", "choice-scarf"]) {
        const lock = entry(id).blueprint.composition![1];
        expect(lock.when.block).toBe("cancel.move-selection");
        expect(lock.if).toEqual([{ block: "move.not-last-used" }]);
        expect(lock.do).toEqual([{ block: "effect.negate" }]);
      }
      expect(entry("choice-specs").description).toBe(
        "Boosts Sp. Atk by 50%, but locks the holder into its first move until it switches out.",
      );
      expect(entry("assault-vest").blueprint.composition![1].if).toEqual([
        { block: "move.category", params: { category: "STATUS" } },
      ]);
      expect(entry("punching-glove").blueprint.composition![1].when.block).toBe("cancel.strip-contact");
    });

    it("consumes Focus Sash only on a lethal hit and Custap Berry when it activates", () => {
      initCustomItems({ "focus-sash": entry("focus-sash").blueprint, "custap-berry": entry("custap-berry").blueprint });
      const { mon: holder, raw } = makeMockMon({ id: 901, hp: 100, maxHp: 100 });
      const { mon: foe } = makeMockMon({ id: 902, isPlayer: false });
      raw.canAddTag = () => true;
      const sash = new CustomHeldItemModifier(typeFor("focus-sash"), holder.id, "focus-sash");
      mockScene.modifiers.push(sash);
      const hit = (amount: number) => {
        const damage = new NumberHolder(amount);
        applyCustomHeldItemAttrs("ReceivedMoveDamageMultiplierAbAttr", {
          pokemon: holder,
          attacker: foe,
          move: allMoves[MoveId.TACKLE],
          damage,
          simulated: false,
        } as never);
        return damage.value;
      };
      expect(hit(40)).toBe(40);
      expect(mockScene.modifiers).toContain(sash);
      expect(hit(250)).toBe(99);
      expect(mockScene.modifiers).not.toContain(sash);

      raw.hp = 20;
      const custap = new CustomHeldItemModifier(typeFor("custap-berry"), holder.id, "custap-berry");
      mockScene.modifiers.push(custap);
      applyCustomHeldItemAttrs("BypassSpeedChanceAbAttr", { pokemon: holder, simulated: false } as never);
      expect(holder.getTag(BattlerTagType.BYPASS_SPEED)).toBeDefined();
      expect(mockScene.modifiers).not.toContain(custap);
    });

    it("refills biome-scoped charges only on a biome change (Second Wind) and saves charges/stacks in order", () => {
      const relic = addPassive("second-wind");
      expect(relic.charges).toBe(1);
      relic.charges = 0;
      advanceAllCustomItemCharges();
      expect(relic.charges).toBe(0);
      onCustomItemBiomeChange();
      expect(relic.charges).toBe(1);

      // The refilled charge saves exactly one lethal hit this biome.
      const { mon: saved } = makeMockMon({ id: 912, hp: 80, maxHp: 100, isPlayer: true });
      const { mon: attacker } = makeMockMon({ id: 913, isPlayer: false });
      const lethal = () => {
        const damage = new NumberHolder(200);
        applyCustomHeldItemAttrs("ReceivedMoveDamageMultiplierAbAttr", {
          pokemon: saved,
          attacker,
          move: allMoves[MoveId.TACKLE],
          damage,
          simulated: false,
        } as never);
        return damage.value;
      };
      expect(lethal()).toBe(79);
      expect(relic.charges).toBe(0);
      expect(lethal()).toBe(200);

      // Held item with a biome reset scope refills too; a "never" item does not.
      const gws = entry("greater-ward-stone").blueprint;
      initCustomItems({
        "biome-ward": { ...gws, id: "biome-ward", charges: { ...gws.charges!, resetScope: "biome" } },
      });
      const { mon: holder } = makeMockMon({ id: 911 });
      const biomeWard = new CustomHeldItemModifier(typeFor("biome-ward"), holder.id, "biome-ward", 0, 3, 1);
      mockScene.modifiers.push(biomeWard);
      resetBiomeScopedCustomItemCharges();
      expect(biomeWard.charges).toBe(2);
      expect(biomeWard.waveProgress).toBe(0);

      // Save round trip (ModifierData appends stackCount after getArgs()).
      scene().getPokemonById = () => holder;
      biomeWard.charges = 1;
      const heldBack = new ModifierData(biomeWard, true).toModifier(CustomHeldItemModifier) as CustomHeldItemModifier;
      expect(heldBack).toBeInstanceOf(CustomHeldItemModifier);
      expect(heldBack.charges).toBe(1);
      expect(heldBack.stackCount).toBe(1);
      relic.charges = 0;
      const relicBack = new ModifierData(relic, true).toModifier(
        CustomPassiveItemModifier,
      ) as CustomPassiveItemModifier;
      expect(relicBack.charges).toBe(0);
      expect(relicBack.stackCount).toBe(1);
    });

    it("installs companion run modifiers once per acquired stack and never again on reload", () => {
      initCustomItems({ "exp-charm": entry("exp-charm").blueprint });
      const companions: unknown[] = [];
      mockScene.addModifier.mockImplementation((m: unknown) => {
        companions.push(m);
        return true;
      });
      const list: CustomPassiveItemModifier[] = [];
      const charm = new CustomPassiveItemModifier(typeFor("exp-charm"), "exp-charm", 1);
      expect(charm.add(list as never, false)).toBe(true);
      expect(companions.filter(m => m instanceof ExpBoosterModifier)).toHaveLength(1);
      expect(new CustomPassiveItemModifier(typeFor("exp-charm"), "exp-charm", 1).add(list as never, false)).toBe(true);
      expect(list[0].stackCount).toBe(2);
      expect(companions.filter(m => m instanceof ExpBoosterModifier)).toHaveLength(2);

      const reloaded = new ModifierData(list[0], true).toModifier(
        CustomPassiveItemModifier,
      ) as CustomPassiveItemModifier;
      expect(reloaded.installedStacks).toBe(2);
      reloaded.add([] as never, false);
      expect(companions.filter(m => m instanceof ExpBoosterModifier)).toHaveLength(2);
    });

    it("applies passive.shop-discount per target at the shop hook sites", () => {
      addPassive("merchants-seal");
      expect(customItemShopCostMultiplier("rerolls")).toBe(0.5);
      expect(customItemShopCostMultiplier("healing-shop")).toBe(1);
      expect(customItemShopCostMultiplier("biome-market")).toBe(1);
      initCustomItems({
        coupon: {
          version: 1,
          id: "coupon",
          name: "Coupon Book",
          description: "20% off every shop price.",
          kind: "passive",
          tier: "ULTRA",
          weight: 4,
          maxStack: 1,
          icon: "coin_case",
          passiveEffects: [{ block: "passive.shop-discount", params: { percent: 20 } }],
        },
      });
      mockScene.modifiers.push(new CustomPassiveItemModifier(typeFor("coupon"), "coupon", 1));
      expect(customItemShopCostMultiplier("rerolls")).toBeCloseTo(0.4);
      expect(customItemShopCostMultiplier("healing-shop")).toBeCloseTo(0.8);
      expect(customItemShopCostMultiplier("biome-market")).toBeCloseTo(0.8);
      expect(
        validateCustomItemBlueprint({
          ...entry("merchants-seal").blueprint,
          passiveEffects: [{ block: "passive.shop-discount", params: { percent: 50, target: "potions" } }],
        }),
      ).toHaveLength(1);
    });

    it("heals the party on its wave interval (passive.wave-interval-heal) exactly once per due wave", () => {
      initCustomItems({
        "rest-stop": {
          version: 1,
          id: "rest-stop",
          name: "Rest Stop",
          description: "Heals the party 25% every 7 waves.",
          kind: "passive",
          tier: "ROGUE",
          weight: 4,
          maxStack: 1,
          icon: "healing_charm",
          passiveEffects: [{ block: "passive.wave-interval-heal", params: { everyNWaves: 7, percent: 25 } }],
        },
      });
      mockScene.modifiers.push(new CustomPassiveItemModifier(typeFor("rest-stop"), "rest-stop", 1));
      const { mon: hurt } = makeMockMon({ id: 921, hp: 40, maxHp: 100 });
      const { mon: fainted } = makeMockMon({ id: 922, hp: 0, maxHp: 100 });
      mockScene.getPlayerParty.mockReturnValue([hurt, fainted]);
      mockScene.currentBattle.waveIndex = 13;
      customItemWaveStartTick();
      expect(hurt.hp).toBe(40);
      mockScene.currentBattle.waveIndex = 14;
      customItemWaveStartTick();
      expect(hurt.hp).toBe(65);
      expect(fainted.hp).toBe(0);
      customItemWaveStartTick();
      expect(hurt.hp).toBe(65);

      // Covenant of Rest decomposition: 100% = the full PartyHealPhase on every 7th wave.
      addPassive("covenant-of-rest");
      mockScene.currentBattle.waveIndex = 21;
      customItemWaveStartTick();
      expect(mockScene.phaseManager.unshiftNew).toHaveBeenCalledWith("PartyHealPhase", false);
    });

    it("rolls Gambler's Coin and Scrap Magnet once per wave and sums the other meta passives", () => {
      let roll = 10;
      scene().randBattleSeedInt = vi.fn(() => roll);
      addPassive("gamblers-coin");
      addPassive("scrap-magnet");
      mockScene.currentBattle.waveIndex = 31;
      expect(customItemTrainerMoneyMultiplier()).toBe(2);
      expect(customItemTrainerExtraRewards()).toBe(1);
      roll = 90;
      expect(customItemTrainerMoneyMultiplier()).toBe(2);
      mockScene.currentBattle.waveIndex = 32;
      expect(customItemTrainerMoneyMultiplier()).toBe(0);
      expect(customItemTrainerExtraRewards()).toBe(0);

      addPassive("warm-incubator");
      addPassive("mystery-charm");
      addPassive("cartographers-lens");
      addPassive("trailblazers-mark");
      expect(customItemEggHatchBonus()).toBe(1);
      expect(customItemMysteryEncounterTargetBonus()).toBe(20);
      expect(customItemExtraMapRoutes()).toBe(1);
      expect(customItemNotorietyOverstayScale()).toBeCloseTo(0.5);
      expect(customItemNotorietyLootMultiplier(0)).toBe(1);
      expect(customItemNotorietyLootMultiplier(3)).toBeCloseTo(1.5);

      const addStarterCandy = vi.fn(() => true);
      scene().gameData = { addStarterCandy };
      addPassive("collectors-album");
      customItemRecordCatch(SpeciesId.BULBASAUR);
      customItemRecordCatch(SpeciesId.BULBASAUR);
      customItemRecordCatch(SpeciesId.CHARMANDER);
      expect(addStarterCandy).not.toHaveBeenCalled();
      customItemRecordCatch(SpeciesId.SQUIRTLE);
      expect(addStarterCandy).toHaveBeenCalledWith(SpeciesId.SQUIRTLE, 3);
    });

    it("runs ER relic battle auras for the player's team only (Molten Core +20% Fire, Blood Pact)", () => {
      addPassive("molten-core");
      const { mon: ally } = makeMockMon({ id: 931, isPlayer: true });
      const { mon: foe } = makeMockMon({ id: 932, isPlayer: false });
      const dealt = (attacker: Pokemon, defender: Pokemon, moveId: MoveId) => {
        const damage = new NumberHolder(100);
        applyCustomHeldItemAttrs("MoveDamageBoostAbAttr", {
          pokemon: attacker,
          defender,
          move: allMoves[moveId],
          damage,
          simulated: false,
        } as never);
        return damage.value;
      };
      expect(dealt(ally, foe, MoveId.FLAMETHROWER)).toBe(120);
      expect(dealt(ally, foe, MoveId.THUNDERBOLT)).toBe(100);
      expect(dealt(foe, ally, MoveId.FLAMETHROWER)).toBe(100);

      addPassive("blood-pact");
      expect(dealt(ally, foe, MoveId.THUNDERBOLT)).toBe(120);
      const taken = new NumberHolder(1000);
      applyCustomHeldItemAttrs("ReceivedMoveDamageMultiplierAbAttr", {
        pokemon: ally,
        attacker: foe,
        move: allMoves[MoveId.TACKLE],
        damage: taken,
        simulated: false,
      } as never);
      expect(taken.value).toBe(1150);
    });
  });
});
