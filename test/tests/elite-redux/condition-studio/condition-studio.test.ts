/*
 * SPDX-FileCopyrightText: 2024-2026 Pagefault Games
 *
 * SPDX-License-Identifier: AGPL-3.0-only
 */

import { CustomEntryHazardTag, CustomFieldArenaTag, getArenaTag } from "#data/arena-tag";
import { CustomVolatileStatusTag, getBattlerTag } from "#data/battler-tags";
import { compileComposition } from "#data/elite-redux/ability-studio/vocabulary/evaluate/compile-composition";
import {
  resolveArenaTagType,
  resolveBattlerTagType,
  resolveStatusEffect,
  resolveTerrainType,
  resolveWeatherType,
} from "#data/elite-redux/ability-studio/vocabulary/evaluate/conditions";
import { validateCompositionWith } from "#data/elite-redux/ability-studio/vocabulary/validate-core";
import type { VocabularyJson } from "#data/elite-redux/ability-studio/vocabulary/vocabulary-json";
import type { CustomConditionCatalog } from "#data/elite-redux/condition-studio/condition-blueprint";
import {
  getActiveCustomStatusBadge,
  getActiveFieldAmbientVfx,
  getCustomConditionStatMods,
} from "#data/elite-redux/condition-studio/condition-registry";
import { initCustomConditions } from "#data/elite-redux/condition-studio/init-custom-conditions";
import {
  augmentVocabularyWithCustomConditions,
  validateCustomConditionBlueprint,
  validateCustomConditionsDelta,
} from "#data/elite-redux/condition-studio/validate-condition";
import {
  getNonVolatileStatusEffects,
  getStatusEffectActivationText,
  getStatusEffectCatchRateMultiplier,
  getStatusEffectHealText,
  getStatusEffectObtainText,
  Status,
} from "#data/status-effect";
import {
  getTerrainClearMessage,
  getTerrainColor,
  getTerrainName,
  getTerrainStartMessage,
  Terrain,
} from "#data/terrain";
import {
  getWeatherClearMessage,
  getWeatherDamageMessage,
  getWeatherLapseMessage,
  getWeatherStartMessage,
  Weather,
} from "#data/weather";
import { ArenaTagSide } from "#enums/arena-tag-side";
import type { ArenaTagType } from "#enums/arena-tag-type";
import type { BattlerTagType } from "#enums/battler-tag-type";
import { MoveCategory } from "#enums/move-category";
import { MoveId } from "#enums/move-id";
import { PokemonType } from "#enums/pokemon-type";
import { Stat } from "#enums/stat";
import type { StatusEffect } from "#enums/status-effect";
import type { WeatherType } from "#enums/weather-type";
import type { Pokemon } from "#field/pokemon";
import { NumberHolder } from "#utils/common";
import { afterEach, describe, expect, it } from "vitest";
import rawVocabulary from "../../../../editor/data/vocabulary.json";
import { diffManagedJsonFile } from "../../../../workers/er-editor-api/src/history";

const VOCAB = rawVocabulary as unknown as VocabularyJson;

const SAMPLE_CATALOG: CustomConditionCatalog = {
  "blood-moon": {
    version: 1,
    slug: "blood-moon",
    enumKey: "BLOOD_MOON",
    id: 100,
    kind: "weather",
    name: "Blood Moon",
    description: "Crimson eclipse boosting Ghost and Dark moves.",
    enabled: true,
    vfx: {
      animSourceKind: "common",
      commonAnim: "FOG",
      animRecolor: { tint: "#ff2a55", additive: true },
      ambientSprite: "ash",
      ambientTint: "#ff335c",
      ambientAlpha: 0.55,
      ambientScrollX: 0.45,
      ambientScrollY: -0.3,
      screenWashColor: "#5c071b",
      screenWashAlpha: 0.22,
    },
    weather: {
      defaultTurns: 5,
      immutable: true,
      typeMultipliers: { GHOST: 1.3, DARK: 1.3, FAIRY: 0.7 },
      endTurnDamageFraction: 0.0625,
      damageImmuneTypes: ["GHOST", "DARK"],
      weatherBallType: "GHOST",
      messages: {
        start: "A crimson Blood Moon rose!",
        lapse: "The Blood Moon glares ominously.",
        damage: "{{pokemon}} is drained by {{name}}!",
        clear: "The Blood Moon faded.",
      },
    },
    composition: [
      {
        key: "blood-moon-crit",
        when: { block: "calc.crit-stage" },
        if: [],
        do: [{ block: "effect.raise-crit-stage", params: { stages: 1 } }],
        chance: 100,
      },
    ],
  },
  "magma-field": {
    version: 1,
    slug: "magma-field",
    enumKey: "MAGMA_FIELD",
    id: 100,
    kind: "terrain",
    name: "Magma Field",
    description: "Molten rock boosting grounded Fire attacks and searing foes.",
    enabled: true,
    vfx: {
      animSourceKind: "common",
      commonAnim: "MAGMA_STORM",
      ambientSprite: "ash",
      ambientTint: "#ff7828",
      ambientAlpha: 0.4,
      groundColor: "#e84a18",
    },
    terrain: {
      defaultTurns: 5,
      groundedOnly: true,
      typeMultipliers: { FIRE: 1.3 },
      endTurnDamageFraction: 0.0625,
      damageImmuneTypes: ["FIRE"],
      terrainPulseType: "FIRE",
      messages: {
        start: "Molten rock erupted!",
        clear: "The magma cooled.",
      },
    },
    composition: [],
  },
  blight: {
    version: 1,
    slug: "blight",
    enumKey: "BLIGHT",
    id: 100,
    kind: "status",
    name: "Blight",
    description: "Escalating curse status that saps Sp. Atk.",
    enabled: true,
    vfx: {
      animSourceKind: "common",
      commonAnim: "TOXIC",
      badgeLabel: "BLIGHT",
      badgeColor: "#f3e8ff",
      badgeBgColor: "#6b21a8",
      spriteTint: "#a855f7",
      spriteTintAlpha: 0.28,
    },
    status: {
      mode: "primary",
      immuneTypes: ["POISON", "STEEL"],
      endTurnDamageFraction: 0.0625,
      escalatingDamage: true,
      statMultipliers: { SPATK: 0.75 },
      catchRateMultiplier: 2,
      messages: {
        obtain: "{{pokemon}} was blighted!",
        tick: "{{pokemon}} withers from Blight!",
        cure: "{{pokemon}} recovered from Blight!",
      },
    },
    composition: [],
  },
  shattered: {
    version: 1,
    slug: "shattered",
    enumKey: "ER_CUSTOM_STATUS_SHATTERED",
    kind: "status",
    name: "Shattered",
    description: "Stackable crystalline fracture lowering Defense and negating boosts.",
    enabled: true,
    vfx: {
      animSourceKind: "common",
      commonAnim: "CURSE",
      badgeLabel: "SHAT",
      badgeColor: "#e0f2fe",
      badgeBgColor: "#0369a1",
    },
    status: {
      mode: "volatile",
      immuneTypes: ["STEEL"],
      persistsOnSwitch: true,
      maxStacks: 3,
      statMultipliers: { DEF: 0.85 },
      negatesStatStages: true,
    },
    composition: [],
  },
  "glass-shards": {
    version: 1,
    slug: "glass-shards",
    enumKey: "ER_CUSTOM_ARENA_GLASS_SHARDS",
    kind: "hazard",
    name: "Glass Shards",
    description: "3-layer Ice entry hazard that slows grounded switch-ins.",
    enabled: true,
    vfx: {
      animSourceKind: "common",
      commonAnim: "HAIL",
      badgeLabel: "SHARD",
      badgeColor: "#e0f2fe",
      badgeBgColor: "#0284c7",
    },
    hazard: {
      scope: "entry-hazard",
      maxLayers: 3,
      groundedOnly: true,
      clearableByRapidSpin: true,
      clearableByDefog: true,
      switchInDamageFractions: [0.125, 0.1667, 0.25],
      switchInDamageType: "ICE",
      switchInStatus: "ER_CUSTOM_STATUS_SHATTERED",
      switchInStatChanges: { SPD: -1 },
      absorbedByTypes: ["STEEL"],
    },
    composition: [],
  },
  "astral-veil": {
    version: 1,
    slug: "astral-veil",
    enumKey: "ER_CUSTOM_ARENA_ASTRAL_VEIL",
    kind: "hazard",
    name: "Astral Veil",
    description: "5-turn side screen softening physical and special hits and raising Speed.",
    enabled: true,
    vfx: {
      animSourceKind: "common",
      commonAnim: "PROTECT",
      badgeLabel: "VEIL",
      badgeColor: "#fef3c7",
      badgeBgColor: "#92400e",
    },
    hazard: {
      scope: "side-screen",
      defaultTurns: 5,
      clearableByDefog: true,
      incomingPhysicalMult: 0.7,
      incomingSpecialMult: 0.7,
      speedMult: 1.25,
    },
    composition: [],
  },
};

afterEach(() => {
  initCustomConditions({}, { reset: true });
});

describe("Condition Studio — Validation & Cross-Studio Vocabulary Augmentation", () => {
  it("validates all 4 condition families cleanly", () => {
    const aug = augmentVocabularyWithCustomConditions(VOCAB, SAMPLE_CATALOG);
    const res = validateCustomConditionsDelta(SAMPLE_CATALOG, {}, aug);
    expect(res).toEqual({ ok: true });
  });

  it("rejects built-in collisions, out-of-range IDs, and missing volatile/hazard prefixes", () => {
    const badWeather = validateCustomConditionBlueprint(
      { ...SAMPLE_CATALOG["blood-moon"], enumKey: "SUNNY" },
      "blood-moon",
    );
    expect(badWeather.ok).toBe(false);

    const badId = validateCustomConditionBlueprint({ ...SAMPLE_CATALOG["blood-moon"], id: 42 }, "blood-moon");
    expect(badId.ok).toBe(false);

    const badVol = validateCustomConditionBlueprint({ ...SAMPLE_CATALOG.shattered, enumKey: "SHATTERED" }, "shattered");
    expect(badVol.ok).toBe(false);

    const badHz = validateCustomConditionBlueprint(
      { ...SAMPLE_CATALOG["glass-shards"], enumKey: "GLASS_SHARDS" },
      "glass-shards",
    );
    expect(badHz.ok).toBe(false);
  });

  it("augments VocabularyJson so Ability/Item/Move/Encounter V2 rules referencing custom conditions pass validation", () => {
    const aug = augmentVocabularyWithCustomConditions(VOCAB, SAMPLE_CATALOG);
    const crossStudioRules = [
      {
        key: "blood-moon-synergy",
        when: { block: "event.after-my-hit" },
        if: [{ block: "field.weather", params: { weather: "BLOOD_MOON" } }],
        do: [
          { block: "effect.set-terrain", params: { terrain: "MAGMA_FIELD", turns: 5 } },
          { block: "effect.inflict-status", params: { target: "other", status: "BLIGHT" } },
          { block: "effect.apply-tag", params: { target: "other", tag: "ER_CUSTOM_STATUS_SHATTERED" } },
          { block: "effect.arena-tag", params: { tag: "ER_CUSTOM_ARENA_GLASS_SHARDS", side: "opposing-side" } },
        ],
        chance: 100,
      },
    ];
    // Without augmentation, BLOOD_MOON / MAGMA_FIELD / BLIGHT fail strict option checks
    expect(validateCompositionWith(crossStudioRules, VOCAB, "composition").length).toBeGreaterThan(0);
    // With augmentation, zero validation problems!
    expect(validateCompositionWith(crossStudioRules, aug, "composition")).toEqual([]);
  });
});

describe("Condition Studio — Engine Runtime, VFX Hooks & Cross-Studio Compilation", () => {
  it("boots all 4 condition families, registers dynamic aliases, and compiles cross-studio V2 rules", () => {
    const res = initCustomConditions(SAMPLE_CATALOG, { reset: true });
    expect(res.registered).toBe(6);
    expect(res.weathers).toBe(1);
    expect(res.terrains).toBe(1);
    expect(res.primaryStatuses).toBe(1);
    expect(res.volatileStatuses).toBe(1);
    expect(res.hazards).toBe(2);
    expect(res.skippedInvalid).toBe(0);
    expect(res.skippedRules).toBe(0);

    // Dynamic enum & friendly alias resolution across all 5 condition resolver families
    expect(resolveWeatherType("BLOOD_MOON")).toBe(100);
    expect(resolveWeatherType("Blood Moon")).toBe(100);
    expect(resolveTerrainType("MAGMA_FIELD")).toBe(100);
    expect(resolveTerrainType("Magma Field")).toBe(100);
    expect(resolveStatusEffect("BLIGHT")).toBe(100);
    expect(resolveBattlerTagType("ER_CUSTOM_STATUS_SHATTERED")).toBe("ER_CUSTOM_STATUS_SHATTERED");
    expect(resolveBattlerTagType("Shattered")).toBe("ER_CUSTOM_STATUS_SHATTERED");
    expect(resolveArenaTagType("ER_CUSTOM_ARENA_GLASS_SHARDS")).toBe("ER_CUSTOM_ARENA_GLASS_SHARDS");
    expect(resolveArenaTagType("Glass Shards")).toBe("ER_CUSTOM_ARENA_GLASS_SHARDS");

    // Compile a cross-studio Custom Ability rule referencing ALL custom conditions!
    const compiled = compileComposition([
      {
        key: "eclipse-herald",
        when: { block: "event.after-my-hit" },
        if: [{ block: "field.weather", params: { weather: "BLOOD_MOON" } }],
        do: [
          { block: "effect.set-terrain", params: { terrain: "MAGMA_FIELD", turns: 5 } },
          { block: "effect.inflict-status", params: { target: "other", status: "BLIGHT" } },
          { block: "effect.apply-tag", params: { target: "other", tag: "ER_CUSTOM_STATUS_SHATTERED" } },
          { block: "effect.arena-tag", params: { tag: "ER_CUSTOM_ARENA_GLASS_SHARDS", side: "opposing-side" } },
        ],
        chance: 100,
      },
    ]);
    expect(compiled.length).toBeGreaterThan(0);
  });

  it("drives native Weather, Terrain, Status, Volatile, Entry Hazard & Side Screen runtime logic", () => {
    initCustomConditions(SAMPLE_CATALOG, { reset: true });

    // 1. Custom Weather
    const w = new Weather(100 as WeatherType, 5);
    expect(w.isImmutable()).toBe(true);
    expect(w.isDamaging()).toBe(true);
    expect(w.isTypeDamageImmune(PokemonType.GHOST)).toBe(true);
    expect(w.isTypeDamageImmune(PokemonType.FIRE)).toBe(false);
    expect(w.getAttackTypeMultiplier(PokemonType.GHOST)).toBe(1.3);
    expect(w.getAttackTypeMultiplier(PokemonType.FAIRY)).toBe(0.7);
    expect(w.getAttackTypeMultiplier(PokemonType.WATER)).toBe(1);
    expect(getWeatherStartMessage(100 as WeatherType)).toBe("A crimson Blood Moon rose!");
    expect(getWeatherLapseMessage(100 as WeatherType)).toBe("The Blood Moon glares ominously.");
    expect(getWeatherClearMessage(100 as WeatherType)).toBe("The Blood Moon faded.");
    expect(
      getWeatherDamageMessage(
        100 as WeatherType,
        {
          getNameToRender: () => "Pikachu",
          isPlayer: () => true,
          isEnemy: () => false,
        } as unknown as Pokemon,
      ),
    ).toContain("Blood Moon");

    // Active ambient VFX lookup
    const amb = getActiveFieldAmbientVfx({ weather: w });
    expect(amb?.slug).toBe("blood-moon");
    expect(amb?.vfx.ambientSprite).toBe("ash");
    expect(amb?.vfx.screenWashColor).toBe("#5c071b");

    // 2. Custom Terrain
    const t = new Terrain(100 as never, 5);
    expect(t.getAttackTypeMultiplier(PokemonType.FIRE)).toBe(1.3);
    expect(t.isDamaging()).toBe(true);
    expect(t.isTypeDamageImmune(PokemonType.FIRE)).toBe(true);
    expect(t.isTypeDamageImmune(PokemonType.GRASS)).toBe(false);
    expect(getTerrainName(100 as never)).toBe("Magma Field");
    expect(getTerrainColor(100 as never)).toEqual([232, 74, 24]);
    expect(getTerrainStartMessage(100 as never)).toBe("Molten rock erupted!");
    expect(getTerrainClearMessage(100 as never)).toBe("The magma cooled.");

    // 3. Custom Primary Status
    const st = new Status(100 as StatusEffect);
    expect(st.isPostTurn()).toBe(true);
    expect(getNonVolatileStatusEffects()).toContain(100);
    expect(getStatusEffectCatchRateMultiplier(100 as StatusEffect)).toBe(2);
    expect(getStatusEffectObtainText(100 as StatusEffect, "Gengar")).toBe("Gengar was blighted!");
    expect(getStatusEffectActivationText(100 as StatusEffect, "Gengar")).toBe("Gengar withers from Blight!");
    expect(getStatusEffectHealText(100 as StatusEffect, "Gengar")).toBe("Gengar recovered from Blight!");

    // 4. Custom Volatile Status + HUD Badge + Stat Mods
    const volTag = getBattlerTag("ER_CUSTOM_STATUS_SHATTERED" as BattlerTagType, 99, MoveId.NONE, 1);
    expect(volTag).toBeInstanceOf(CustomVolatileStatusTag);
    const mockMon = {
      status: st,
      summonData: { tags: [Object.assign(volTag, { stacks: 2 })] },
      isPlayer: () => true,
      scene: { arena: { tags: [{ tagType: "ER_CUSTOM_ARENA_ASTRAL_VEIL", side: ArenaTagSide.PLAYER }] } },
    } as unknown as Pokemon;
    const badge = getActiveCustomStatusBadge(mockMon);
    expect(badge?.label).toBe("BLIGHT");
    expect(badge?.bgColor).toBe("#6b21a8");
    expect(getCustomConditionStatMods(mockMon, Stat.SPATK).multiplier).toBeCloseTo(0.75, 4);
    expect(getCustomConditionStatMods(mockMon, Stat.DEF).multiplier).toBeCloseTo(0.85 * 0.85, 4);
    expect(getCustomConditionStatMods(mockMon, Stat.DEF).negateStages).toBe(true);
    expect(getCustomConditionStatMods(mockMon, Stat.SPD).multiplier).toBeCloseTo(1.25, 4);

    // 5. Custom Entry Hazard & Custom Side Screen
    const hzTag = getArenaTag("ER_CUSTOM_ARENA_GLASS_SHARDS" as ArenaTagType, 0, MoveId.NONE, 1, ArenaTagSide.ENEMY);
    expect(hzTag).toBeInstanceOf(CustomEntryHazardTag);
    expect((hzTag as CustomEntryHazardTag).maxLayers).toBe(3);

    const screenTag = getArenaTag(
      "ER_CUSTOM_ARENA_ASTRAL_VEIL" as ArenaTagType,
      5,
      MoveId.NONE,
      1,
      ArenaTagSide.PLAYER,
    );
    expect(screenTag).toBeInstanceOf(CustomFieldArenaTag);
    const dmgMult = new NumberHolder(1);
    expect((screenTag as CustomFieldArenaTag).apply(mockMon, MoveCategory.PHYSICAL, dmgMult)).toBe(true);
    expect(dmgMult.value).toBeCloseTo(0.7, 4);
  });

  it("diffs custom-conditions cleanly in Change History", () => {
    const entries = diffManagedJsonFile(
      "custom-conditions",
      "custom conditions",
      {},
      { "blood-moon": SAMPLE_CATALOG["blood-moon"] },
    );
    expect(entries).toHaveLength(1);
    expect(entries[0].category).toBe("conditions");
    expect(entries[0].action).toBe("created");
    expect(entries[0].entityName).toBe("Blood Moon");
    expect(entries[0].subtitle).toContain("Custom Weather");
    expect(entries[0].fieldDiffs.some(d => d.field === "Mechanics")).toBe(true);
    expect(entries[0].fieldDiffs.some(d => d.field === "VFX & Assets")).toBe(true);
    expect(entries[0].fieldDiffs.some(d => d.field === "V2 Rules")).toBe(true);
  });
});
