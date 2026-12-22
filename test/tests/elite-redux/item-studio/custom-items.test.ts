import { initGlobalScene } from "#app/global-scene";
import { allMoves, modifierTypes } from "#data/data-lists";
import { compileComposition } from "#data/elite-redux/ability-studio/vocabulary/evaluate/compile-composition";
import {
  resolveArenaTagType,
  resolveBattlerTagType,
  resolveEnumValue,
  resolvePokemonType,
  resolveStat,
  resolveStatusEffect,
  resolveTerrainType,
  resolveWeatherType,
} from "#data/elite-redux/ability-studio/vocabulary/evaluate/conditions";
import {
  applyCustomHeldItemAttrs,
  CustomConsumableItemModifier,
  CustomHeldItemModifier,
  initCustomItems,
  resolveCustomItemIconKey,
} from "#data/elite-redux/item-studio/init-custom-items";
import { SHOWDOWN_ITEM_POOL } from "#data/elite-redux/showdown/showdown-item-pool";
import { TerrainType } from "#data/terrain";
import { ArenaTagType } from "#enums/arena-tag-type";
import { BattlerTagType } from "#enums/battler-tag-type";
import { HitResult } from "#enums/hit-result";
import { ModifierTier } from "#enums/modifier-tier";
import { MoveFlags } from "#enums/move-flags";
import { MoveId } from "#enums/move-id";
import { PokemonType } from "#enums/pokemon-type";
import { SpeciesId } from "#enums/species-id";
import { Stat } from "#enums/stat";
import { StatusEffect } from "#enums/status-effect";
import { WeatherType } from "#enums/weather-type";
import type { Pokemon } from "#field/pokemon";
import { modifierPool } from "#modifiers/modifier-pools";
import { PokemonHeldItemModifierType } from "#modifiers/modifier-type";
import { resolveHeldItemKey } from "#system/llm-director/held-item-resolver";
import { ModifierData } from "#system/modifier-data";
import type { ModifierTypeFunc } from "#types/modifier-types";
import { BooleanHolder, NumberHolder } from "#utils/common";
import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { describe, expect, it, vi } from "vitest";
import customItemsJson from "../../../../src/data/elite-redux/er-custom-items.json";

describe("Item Studio runtime (initCustomItems)", () => {
  it("registers held V2 composition items and consumable list-picker items into modifierTypes", () => {
    const res = initCustomItems({
      "repel-charm": {
        version: 1,
        id: "repel-charm",
        name: "Repel Charm",
        description: "Forces opposing side out on entry, then consumes itself.",
        kind: "held",
        tier: "GREAT",
        weight: 10,
        maxStack: 3,
        icon: "red_card",
        iconTint: "#f87171",
        consumable: true,
        transferable: true,
        stackMode: "none",
        lapsingWaves: 0,
        composition: [
          {
            key: "entry-phaze",
            when: { block: "event.on-entry" },
            if: [],
            do: [{ block: "effect.force-other-out", params: { target: "opposing-side" } }],
            chance: 100,
          },
        ],
      },
      "tacticians-kit": {
        version: 1,
        id: "tacticians-kit",
        name: "Tactician's Kit",
        description: "Pick a party Pokemon and choose an upgrade.",
        kind: "consumable",
        tier: "ULTRA",
        weight: 6,
        maxStack: 1,
        icon: "tm_case",
        ui: {
          partyPicker: true,
          partyFilter: "any",
          listPicker: "custom-list",
          listTitle: "Choose a Tactical Upgrade",
          customOptions: [
            {
              id: "opt-heal",
              label: "Field Patch",
              effect: { kind: "heal-hp-percent", percent: 100 },
            },
          ],
        },
        effect: { kind: "heal-hp-percent", percent: 100 },
      },
    });

    expect(res.registered).toBe(2);
    expect(res.heldRegistered).toBe(1);
    expect(res.consumableRegistered).toBe(1);

    const reg = modifierTypes as unknown as Record<string, () => { newModifier: (...a: unknown[]) => unknown }>;
    expect(typeof reg.ER_CUSTOM_REPEL_CHARM).toBe("function");
    expect(typeof reg.ER_CUSTOM_TACTICIANS_KIT).toBe("function");

    const heldMod = reg.ER_CUSTOM_REPEL_CHARM().newModifier({ id: 42 });
    expect(heldMod).toBeInstanceOf(CustomHeldItemModifier);
    expect((heldMod as CustomHeldItemModifier).getMaxHeldItemCount()).toBe(3);

    const consMod = reg.ER_CUSTOM_TACTICIANS_KIT().newModifier({ id: 42 });
    expect(consMod).toBeInstanceOf(CustomConsumableItemModifier);
  });

  it("resolves canonical in-game item sprites and legacy modifier-pool icon aliases", () => {
    const base = {
      version: 1 as const,
      id: "test-icon",
      name: "Test Icon",
      description: "",
      kind: "held" as const,
      tier: "GREAT" as const,
      weight: 5,
      maxStack: 1,
      icon: "leftovers",
    };

    expect(resolveCustomItemIconKey("a", { ...base, icon: "er_assault_vest" })).toBe("er_assault_vest");
    expect(resolveCustomItemIconKey("b", { ...base, icon: "er_life_orb" })).toBe("er_life_orb");
    expect(resolveCustomItemIconKey("c", { ...base, icon: "choice_scarf" })).toBe("choice_scarf");
    expect(resolveCustomItemIconKey("d", { ...base, icon: "pb" })).toBe("pb");
    expect(resolveCustomItemIconKey("e", { ...base, icon: "POKEBALL" })).toBe("pb");
    expect(resolveCustomItemIconKey("f", { ...base, icon: "BERRY" })).toBe("sitrus_berry");
    expect(resolveCustomItemIconKey("g", { ...base, icon: "ER_METRONOME_ITEM" })).toBe("er_metronome");
    expect(resolveCustomItemIconKey("h", { ...base, icon: "ER_OMNI_GEM" })).toBe("omni_gem");
    expect(resolveCustomItemIconKey("i", { ...base, icon: "MINT" })).toBe("mint_atk");
    expect(resolveCustomItemIconKey("j", { ...base, icon: "MEMORY_MUSHROOM" })).toBe("big_mushroom");
    expect(resolveCustomItemIconKey("k", { ...base, icon: "GOLDEN_POKEBALL" })).toBe("pb_gold");
  });

  it("resolves ER-prefixed and player-friendly battle effect tags (including Bleed -> ER_BLEED)", () => {
    expect(resolveBattlerTagType("Bleed")).toBe(BattlerTagType.ER_BLEED);
    expect(resolveBattlerTagType("Bleeding")).toBe(BattlerTagType.ER_BLEED);
    expect(resolveBattlerTagType("ER_BLEED")).toBe(BattlerTagType.ER_BLEED);
    expect(resolveBattlerTagType("Frostbite")).toBe(BattlerTagType.ER_FROSTBITE);
    expect(resolveBattlerTagType("Fear")).toBe(BattlerTagType.ER_FEAR);
    expect(resolveBattlerTagType("Flinch")).toBe(BattlerTagType.FLINCHED);
    expect(resolveBattlerTagType("Leech Seed")).toBe(BattlerTagType.SEEDED);
    expect(resolveBattlerTagType("Confusion")).toBe(BattlerTagType.CONFUSED);
  });

  it("registers all committed er-custom-items.json entries with valid ids, exact tiers, equippable modifiers, and save round-trips", () => {
    const res = initCustomItems();
    const expectedCount = Object.keys(customItemsJson).length;
    expect(res.skippedInvalid).toBe(0);
    expect(res.skippedRules).toBe(0);
    expect(res.registered).toBe(expectedCount);

    // Thermal Coat must live in ROGUE pool with preserved id AND ROGUE tier (never white/undefined)
    const thermalPoolEntry = modifierPool[ModifierTier.ROGUE].find(
      w => w.modifierType.id === "ER_CUSTOM_NEW_HELD_ITEM",
    );
    expect(thermalPoolEntry).toBeDefined();
    expect(thermalPoolEntry?.modifierType.id).toBe("ER_CUSTOM_NEW_HELD_ITEM");
    expect(thermalPoolEntry?.modifierType.tier).toBe(ModifierTier.ROGUE);
    expect(thermalPoolEntry?.modifierType.name).toBe("Thermal Coat");
    expect(thermalPoolEntry?.modifierType).toBeInstanceOf(PokemonHeldItemModifierType);

    // Every committed custom item in modifierPool must keep its id and tier
    const expectedTiers: Record<string, ModifierTier> = {
      COMMON: ModifierTier.COMMON,
      GREAT: ModifierTier.GREAT,
      ULTRA: ModifierTier.ULTRA,
      ROGUE: ModifierTier.ROGUE,
      MASTER: ModifierTier.MASTER,
    };
    for (const [slug, bp] of Object.entries(customItemsJson)) {
      const modKey = `ER_CUSTOM_${slug.toUpperCase().replace(/[^A-Z0-9]+/g, "_")}`;
      const tier = expectedTiers[bp.tier];
      const poolEntry = modifierPool[tier].find(w => w.modifierType.id === modKey);
      expect(poolEntry, `missing ${modKey} in tier ${bp.tier}`).toBeDefined();
      expect(poolEntry?.modifierType.tier).toBe(tier);
    }

    // Equipping Thermal Coat directly from the reward pool (selectFilter + newModifier) must succeed
    const mockMon = {
      id: 77,
      isPlayer: () => true,
      getNameToRender: () => "Pikachu",
      isEnemy: () => false,
    } as unknown as Pokemon;
    initGlobalScene({
      modifiers: [],
      findModifier: () => undefined,
      getPokemonById: (id: number) => (id === 77 ? mockMon : undefined),
      getPlayerParty: () => [mockMon],
    } as never);

    const heldType = thermalPoolEntry!.modifierType as PokemonHeldItemModifierType;
    expect(heldType.selectFilter?.(mockMon as never)).toBeNull();

    const equipped = heldType.newModifier(mockMon) as CustomHeldItemModifier;
    expect(equipped).toBeInstanceOf(CustomHeldItemModifier);
    expect(equipped.type.id).toBe("ER_CUSTOM_NEW_HELD_ITEM");
    expect(equipped.type.tier).toBe(ModifierTier.ROGUE);
    expect(equipped.isTransferable).toBe(true);

    // Save/Continue round-trip through ModifierData must preserve typeId and tier
    const saved = new ModifierData(equipped, true);
    expect(saved.typeId).toBe("ER_CUSTOM_NEW_HELD_ITEM");
    const restored = saved.toModifier(CustomHeldItemModifier) as CustomHeldItemModifier | null;
    expect(restored).toBeInstanceOf(CustomHeldItemModifier);
    expect(restored?.type.id).toBe("ER_CUSTOM_NEW_HELD_ITEM");
    expect(restored?.type.tier).toBe(ModifierTier.ROGUE);

    // Showdown pool & Custom Trainers held-item resolver must both include Thermal Coat
    expect(SHOWDOWN_ITEM_POOL).toContain("ER_CUSTOM_NEW_HELD_ITEM");
    expect(
      (resolveHeldItemKey("ER_CUSTOM_NEW_HELD_ITEM")?.modifier as PokemonHeldItemModifierType | undefined)?.id,
    ).toBe("ER_CUSTOM_NEW_HELD_ITEM");
    expect((resolveHeldItemKey("custom:new-held-item")?.modifier as PokemonHeldItemModifierType | undefined)?.id).toBe(
      "ER_CUSTOM_NEW_HELD_ITEM",
    );
    expect((resolveHeldItemKey("Thermal Coat")?.modifier as PokemonHeldItemModifierType | undefined)?.id).toBe(
      "ER_CUSTOM_NEW_HELD_ITEM",
    );
  });

  it("executes Thermal Coat and Sanguine Orb battle rules end-to-end", () => {
    initCustomItems();

    const makeBattleMon = (id: number, isPlayer: boolean) => {
      const tags = new Map<BattlerTagType, { tagType: BattlerTagType }>();
      let hp = 100;
      const maxHp = 200;
      const mon: Record<string, unknown> = {
        id,
        isPlayer: () => isPlayer,
        isFainted: () => hp <= 0,
        get hp() {
          return hp;
        },
        getMaxHp: () => maxHp,
        getTypes: () => [PokemonType.NORMAL],
        getMoveType: (move: { type: PokemonType }) => move.type,
        getNameToRender: () => (isPlayer ? "Holder" : "Foe"),
        isEnemy: () => false,
        getSpeciesForm: () => ({ speciesId: SpeciesId.PIKACHU }),
        species: { speciesId: SpeciesId.PIKACHU, name: "Pikachu" },
        getTag: (t: BattlerTagType) => tags.get(t),
        addTag: (t: BattlerTagType) => {
          tags.set(t, { tagType: t });
          return true;
        },
        removeTag: (t: BattlerTagType) => tags.delete(t),
        getOpponents: () => [],
        hasAbilityWithAttr: () => false,
        getActiveAbilitySources: () => [],
        getAllActiveAbilityAttrs: () => [],
        getHeldItems: () => [],
        isActive: () => true,
        hasSubstitute: () => false,
        isAlly: (other: Pokemon) => other.isPlayer() === isPlayer,
        randBattleSeedInt: () => 0,
        heal: (amt: number) => {
          hp = Math.min(maxHp, hp + amt);
          return amt;
        },
      };
      return { mon: mon as unknown as Pokemon, tags };
    };

    const { mon: holder } = makeBattleMon(101, true);
    const { mon: foe, tags: foeTags } = makeBattleMon(202, false);
    const healQueue = vi.fn();

    const thermalMod = modifierTypes.ER_CUSTOM_NEW_HELD_ITEM().newModifier(holder) as CustomHeldItemModifier;
    const sanguineMod = modifierTypes.ER_CUSTOM_NEW_PASSIVE_RELIC().newModifier(holder) as CustomHeldItemModifier;

    initGlobalScene({
      modifiers: [thermalMod],
      findModifiers: () => [],
      getPokemonById: (id: number) => (id === 101 ? holder : id === 202 ? foe : undefined),
      phaseManager: {
        queueMessage: vi.fn(),
        unshiftNew: healQueue,
      },
      queueMessage: vi.fn(),
    } as never);

    // Thermal Coat Rule 1: blocks BURN and FREEZE, allows PARALYSIS
    const burnCancelled = new BooleanHolder(false);
    applyCustomHeldItemAttrs("StatusEffectImmunityAbAttr", {
      pokemon: holder,
      effect: StatusEffect.BURN,
      cancelled: burnCancelled,
    } as never);
    expect(burnCancelled.value).toBe(true);

    const freezeCancelled = new BooleanHolder(false);
    applyCustomHeldItemAttrs("StatusEffectImmunityAbAttr", {
      pokemon: holder,
      effect: StatusEffect.FREEZE,
      cancelled: freezeCancelled,
    } as never);
    expect(freezeCancelled.value).toBe(true);

    const paraCancelled = new BooleanHolder(false);
    applyCustomHeldItemAttrs("StatusEffectImmunityAbAttr", {
      pokemon: holder,
      effect: StatusEffect.PARALYSIS,
      cancelled: paraCancelled,
    } as never);
    expect(paraCancelled.value).toBe(false);

    // Thermal Coat Rule 2: blocks damaging Fire and Ice moves, allows Water
    const flamethrower = allMoves[MoveId.FLAMETHROWER];
    const iceBeam = allMoves[MoveId.ICE_BEAM];
    const surf = allMoves[MoveId.SURF];
    const swordsDance = allMoves[MoveId.SWORDS_DANCE];

    const fireImmune = new BooleanHolder(false);
    applyCustomHeldItemAttrs("TypeImmunityAbAttr", {
      pokemon: holder,
      opponent: foe,
      move: flamethrower,
      cancelled: fireImmune,
      typeMultiplier: new NumberHolder(1),
    } as never);
    expect(fireImmune.value).toBe(true);

    const iceImmune = new BooleanHolder(false);
    applyCustomHeldItemAttrs("TypeImmunityAbAttr", {
      pokemon: holder,
      opponent: foe,
      move: iceBeam,
      cancelled: iceImmune,
      typeMultiplier: new NumberHolder(1),
    } as never);
    expect(iceImmune.value).toBe(true);

    const waterImmune = new BooleanHolder(false);
    applyCustomHeldItemAttrs("TypeImmunityAbAttr", {
      pokemon: holder,
      opponent: foe,
      move: surf,
      cancelled: waterImmune,
      typeMultiplier: new NumberHolder(1),
    } as never);
    expect(waterImmune.value).toBe(false);

    // Thermal Coat Rule 3: queues 25% heal before damaging Fire/Ice hit lands
    applyCustomHeldItemAttrs("PreHitResistTypeChangeAbAttr", {
      pokemon: holder,
      opponent: foe,
      move: flamethrower,
    } as never);
    expect(healQueue).toHaveBeenCalled();

    // Thermal Coat Rule 4: blocks selecting Fire, Ice, or Status moves; allows Surf
    const blockFire = new BooleanHolder(false);
    applyCustomHeldItemAttrs("CancelMoveSelectionAbAttr", {
      pokemon: holder,
      move: flamethrower,
      cancelled: blockFire,
      denial: { value: "" },
      simulated: true,
    } as never);
    expect(blockFire.value).toBe(true);

    const blockStatus = new BooleanHolder(false);
    applyCustomHeldItemAttrs("CancelMoveSelectionAbAttr", {
      pokemon: holder,
      move: swordsDance,
      cancelled: blockStatus,
      denial: { value: "" },
      simulated: true,
    } as never);
    expect(blockStatus.value).toBe(true);

    const allowSurf = new BooleanHolder(false);
    applyCustomHeldItemAttrs("CancelMoveSelectionAbAttr", {
      pokemon: holder,
      move: surf,
      cancelled: allowSurf,
      denial: { value: "" },
      simulated: true,
    } as never);
    expect(allowSurf.value).toBe(false);

    // Sanguine Orb: applies ER_BLEED via "Bleed" and boosts damage 1.15x against bleeding foes
    initGlobalScene({
      modifiers: [sanguineMod],
      findModifiers: () => [],
      getPokemonById: (id: number) => (id === 101 ? holder : id === 202 ? foe : undefined),
      phaseManager: { queueMessage: vi.fn(), unshiftNew: vi.fn() },
      queueMessage: vi.fn(),
    } as never);

    applyCustomHeldItemAttrs("PostAttackAbAttr", {
      pokemon: holder,
      opponent: foe,
      move: surf,
      damage: 40,
      hitResult: HitResult.EFFECTIVE,
    } as never);
    expect(foeTags.has(BattlerTagType.ER_BLEED)).toBe(true);

    const dmgHolder = new NumberHolder(200);
    applyCustomHeldItemAttrs("MoveDamageBoostAbAttr", {
      pokemon: holder,
      opponent: foe,
      move: surf,
      damage: dmgHolder,
    } as never);
    expect(dmgHolder.value).toBe(Math.floor(200 * 1.15));
  });

  it("resolves natural human wording across every engine enum in both conditions and effects", () => {
    expect(resolveArenaTagType("Stealth Rocks")).toBe(ArenaTagType.STEALTH_ROCK);
    expect(resolveArenaTagType("Rocks")).toBe(ArenaTagType.STEALTH_ROCK);
    expect(resolveArenaTagType("T-Spikes")).toBe(ArenaTagType.TOXIC_SPIKES);
    expect(resolveArenaTagType("Webs")).toBe(ArenaTagType.STICKY_WEB);
    expect(resolveArenaTagType("Smokescreen")).toBe(ArenaTagType.ER_SMOKESCREEN);

    expect(resolveWeatherType("Sun")).toBe(WeatherType.SUNNY);
    expect(resolveWeatherType("Sunny Day")).toBe(WeatherType.SUNNY);
    expect(resolveWeatherType("Rain Dance")).toBe(WeatherType.RAIN);
    expect(resolveWeatherType("Sand")).toBe(WeatherType.SANDSTORM);

    expect(resolveTerrainType("Grassy Terrain")).toBe(TerrainType.GRASSY);
    expect(resolveTerrainType("Electric Terrain")).toBe(TerrainType.ELECTRIC);
    expect(resolveTerrainType("Toxic Terrain")).toBe(TerrainType.TOXIC);

    expect(resolveStatusEffect("Burned")).toBe(StatusEffect.BURN);
    expect(resolveStatusEffect("Frozen")).toBe(StatusEffect.FREEZE);
    expect(resolveStatusEffect("Paralyzed")).toBe(StatusEffect.PARALYSIS);
    expect(resolveStatusEffect("Badly Poisoned")).toBe(StatusEffect.TOXIC);

    expect(resolveEnumValue(MoveFlags, "Slicing")).toBe(MoveFlags.SLICING_MOVE);
    expect(resolveEnumValue(MoveFlags, "Contact")).toBe(MoveFlags.MAKES_CONTACT);
    expect(resolveEnumValue(MoveFlags, "Horn")).toBe(MoveFlags.HORN_BASED);

    expect(resolveStat("Sp. Atk")).toBe(Stat.SPATK);
    expect(resolveStat("Special Defense")).toBe(Stat.SPDEF);
    expect(resolveStat("Speed")).toBe(Stat.SPD);
    expect(resolvePokemonType("Normal")).toBe(PokemonType.NORMAL);

    // Compiling natural human spellings in free-text IF + DO blocks must succeed cleanly
    const attrs = compileComposition([
      {
        key: "human-wording-test",
        when: { block: "event.after-hit" },
        if: [
          { block: "tag.has", params: { tag: "Bleed", who: "other" } },
          { block: "field.arena-tag", params: { tag: "Smokescreen", side: "holder-side" } },
          { block: "field.weather-in-effect", params: { weathers: "Sun, Rain Dance" } },
          { block: "field.terrain-unhidden", params: { terrains: "Grassy Terrain, Electric Terrain" } },
          { block: "status.has-any", params: { statuses: "Burned, Paralyzed", who: "other" } },
        ],
        do: [
          { block: "effect.apply-tag", params: { tag: "Frostbite", target: "other" } },
          { block: "effect.arena-tag", params: { tag: "Stealth Rocks", side: "opposing-side" } },
          { block: "effect.stat-stage-on-highest", params: { stats: "Sp. Atk, Speed", stages: 1, target: "holder" } },
        ],
        chance: 100,
      },
    ]);
    expect(attrs.length).toBe(1);
  });

  it("isolates a single malformed rule inside initCustomItems without breaking boot or other rules", () => {
    const res = initCustomItems({
      "resilient-charm": {
        version: 1,
        id: "resilient-charm",
        name: "Resilient Charm",
        description: "Valid rule keeps working even if a second rule has a bad parameter.",
        kind: "held",
        tier: "ULTRA",
        weight: 4,
        maxStack: 1,
        icon: "leftovers",
        composition: [
          {
            key: "good-rule",
            when: { block: "calc.damage-dealt" },
            if: [{ block: "move.damaging" }],
            do: [{ block: "effect.multiply-damage-dealt", params: { multiplier: 1.2 } }],
            chance: 100,
          },
          {
            key: "bad-rule",
            when: { block: "calc.damage-dealt" },
            if: [{ block: "tag.has", params: { tag: "TotallyMadeUpEffect999", who: "other" } }],
            do: [{ block: "effect.multiply-damage-dealt", params: { multiplier: 1.5 } }],
            chance: 100,
          },
        ],
      },
    });
    expect(res.registered).toBe(1);
    expect(res.skippedInvalid).toBe(0);
    expect(res.skippedRules).toBe(1);
    const poolEntry = modifierPool[ModifierTier.ULTRA].find(w => w.modifierType.id === "ER_CUSTOM_RESILIENT_CHARM");
    expect(poolEntry?.modifierType.tier).toBe(ModifierTier.ULTRA);
  });

  it("custom items in the reward pool keep their id, so the shipped Thermal Coat can be given to a mon", () => {
    const shipped = JSON.parse(
      readFileSync(resolve(process.cwd(), "src/data/elite-redux/er-custom-items.json"), "utf8"),
    );
    initCustomItems(shipped);
    const entry = Object.values(modifierPool)
      .flat()
      .find(w => w.modifierType.name === "Thermal Coat");
    expect(entry, "Thermal Coat is in the reward pool").toBeDefined();
    expect(entry!.modifierType.id).toBe("ER_CUSTOM_NEW_HELD_ITEM");
    expect(() =>
      (entry!.modifierType as { newModifier: (p: unknown) => unknown }).newModifier({ id: 1 }),
    ).not.toThrow();
  });

  it("withIdFromFunc gives a custom item its id (mystery encounter rewards go through it)", () => {
    const shipped = JSON.parse(
      readFileSync(resolve(process.cwd(), "src/data/elite-redux/er-custom-items.json"), "utf8"),
    );
    initCustomItems(shipped);
    const func = (modifierTypes as unknown as Record<string, ModifierTypeFunc>).ER_CUSTOM_NEW_HELD_ITEM;
    expect(func().withIdFromFunc(func).id).toBe("ER_CUSTOM_NEW_HELD_ITEM");
  });

  it("every shipped custom item compiles (Sanguine Orb's Bleed resolves), and broken rules/items never crash boot", () => {
    const shipped = JSON.parse(
      readFileSync(resolve(process.cwd(), "src/data/elite-redux/er-custom-items.json"), "utf8"),
    );
    const res = initCustomItems(shipped);
    expect(res.skippedInvalid).toBe(0);
    expect(res.skippedRules).toBe(0);
    expect(res.registered).toBe(Object.keys(shipped).length);

    const partialBroken = structuredClone(shipped["new-passive-relic"]);
    partialBroken.composition[3].if[1].params.tag = "NotARealEffect";
    const partialRes = initCustomItems({ partialBroken });
    expect(partialRes.skippedRules).toBe(1);
    expect(partialRes.skippedInvalid).toBe(0);

    const totallyBroken = structuredClone(shipped["new-held-item"]);
    totallyBroken.composition = [totallyBroken.composition[0]];
    totallyBroken.composition[0].when = { block: "no.such.block" };
    const totalRes = initCustomItems({ totallyBroken });
    expect(totalRes.skippedInvalid).toBe(1);
  });
});
