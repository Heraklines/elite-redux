/*
 * SPDX-FileCopyrightText: 2024-2026 Pagefault Games
 *
 * SPDX-License-Identifier: AGPL-3.0-only
 */

/**
 * Runtime registry & AbAttr dispatcher for Condition Studio (Custom Weathers,
 * Custom Terrains, Custom Primary/Volatile Statuses, and Custom Field/Side Hazards).
 *
 * Kept lightweight with zero imports of `weather.ts` / `terrain.ts` / `arena.ts` /
 * `battle-scene.ts` so every engine module can read custom condition definitions
 * cleanly without circular imports.
 */

import type { AbAttr } from "#abilities/ab-attrs";
import type { ArenaTagSide } from "#enums/arena-tag-side";
import type { ArenaTagType } from "#enums/arena-tag-type";
import type { BattlerTagType } from "#enums/battler-tag-type";
import type { CommonAnim } from "#enums/move-anims-common";
import type { PokemonType } from "#enums/pokemon-type";
import type { Stat } from "#enums/stat";
import type { StatusEffect } from "#enums/status-effect";
import type { WeatherType } from "#enums/weather-type";
import type { Pokemon } from "#field/pokemon";
import type { AbAttrMap, AbAttrParamMap, AbAttrString } from "#types/ability-types";
import type { RGBArray } from "#types/sprite-types";
import type {
  ConditionVfxSpec,
  CustomConditionBlueprint,
  CustomHazardConfig,
  CustomStatusConfig,
  CustomTerrainConfig,
  CustomWeatherConfig,
} from "./condition-blueprint";

export interface CompiledCustomCondition {
  readonly blueprint: CustomConditionBlueprint;
  readonly attrs: readonly AbAttr[];
}

const customWeathersById = new Map<number, CompiledCustomCondition>();
const customTerrainsById = new Map<number, CompiledCustomCondition>();
const customPrimaryStatusesById = new Map<number, CompiledCustomCondition>();
const customVolatileStatusesByKey = new Map<string, CompiledCustomCondition>();
const customHazardsByKey = new Map<string, CompiledCustomCondition>();
const customConditionsBySlug = new Map<string, CompiledCustomCondition>();

export function clearCustomConditionRegistry(): void {
  customWeathersById.clear();
  customTerrainsById.clear();
  customPrimaryStatusesById.clear();
  customVolatileStatusesByKey.clear();
  customHazardsByKey.clear();
  customConditionsBySlug.clear();
}

export function registerCompiledCustomCondition(entry: CompiledCustomCondition): void {
  const bp = entry.blueprint;
  customConditionsBySlug.set(bp.slug, entry);
  if (bp.kind === "weather" && typeof bp.id === "number") {
    customWeathersById.set(bp.id, entry);
  } else if (bp.kind === "terrain" && typeof bp.id === "number") {
    customTerrainsById.set(bp.id, entry);
  } else if (bp.kind === "status") {
    if (bp.status?.mode === "volatile") {
      customVolatileStatusesByKey.set(bp.enumKey, entry);
    } else if (typeof bp.id === "number") {
      customPrimaryStatusesById.set(bp.id, entry);
    }
  } else if (bp.kind === "hazard") {
    customHazardsByKey.set(bp.enumKey, entry);
  }
}

export function getCustomWeatherEntry(id: WeatherType | number | undefined): CompiledCustomCondition | undefined {
  return typeof id === "number" ? customWeathersById.get(id) : undefined;
}

export function getCustomWeatherConfig(id: WeatherType | number | undefined): CustomWeatherConfig | undefined {
  return getCustomWeatherEntry(id)?.blueprint.weather;
}

export function getCustomTerrainEntry(id: number | undefined): CompiledCustomCondition | undefined {
  return typeof id === "number" ? customTerrainsById.get(id) : undefined;
}

export function getCustomTerrainConfig(id: number | undefined): CustomTerrainConfig | undefined {
  return getCustomTerrainEntry(id)?.blueprint.terrain;
}

export function getCustomPrimaryStatusEntry(
  id: StatusEffect | number | undefined,
): CompiledCustomCondition | undefined {
  return typeof id === "number" ? customPrimaryStatusesById.get(id) : undefined;
}

export function getCustomPrimaryStatusConfig(id: StatusEffect | number | undefined): CustomStatusConfig | undefined {
  return getCustomPrimaryStatusEntry(id)?.blueprint.status;
}

export function getCustomVolatileStatusEntry(
  key: BattlerTagType | string | undefined,
): CompiledCustomCondition | undefined {
  return typeof key === "string" ? customVolatileStatusesByKey.get(key) : undefined;
}

export function getCustomVolatileStatusConfig(
  key: BattlerTagType | string | undefined,
): CustomStatusConfig | undefined {
  return getCustomVolatileStatusEntry(key)?.blueprint.status;
}

export function getCustomHazardEntry(key: ArenaTagType | string | undefined): CompiledCustomCondition | undefined {
  return typeof key === "string" ? customHazardsByKey.get(key) : undefined;
}

export function getCustomHazardConfig(key: ArenaTagType | string | undefined): CustomHazardConfig | undefined {
  return getCustomHazardEntry(key)?.blueprint.hazard;
}

export function getCustomConditionVfxForWeather(id: WeatherType | number | undefined): ConditionVfxSpec | undefined {
  return getCustomWeatherEntry(id)?.blueprint.vfx;
}

export function getCustomConditionVfxForTerrain(id: number | undefined): ConditionVfxSpec | undefined {
  return getCustomTerrainEntry(id)?.blueprint.vfx;
}

export function getCustomConditionVfxForStatus(id: StatusEffect | number | undefined): ConditionVfxSpec | undefined {
  return getCustomPrimaryStatusEntry(id)?.blueprint.vfx;
}

export function getCustomConditionVfxForVolatile(
  key: BattlerTagType | string | undefined,
): ConditionVfxSpec | undefined {
  return getCustomVolatileStatusEntry(key)?.blueprint.vfx;
}

export function getCustomConditionVfxForHazard(key: ArenaTagType | string | undefined): ConditionVfxSpec | undefined {
  return getCustomHazardEntry(key)?.blueprint.vfx;
}

function isWeatherEffectSuppressedSafe(w: { isEffectSuppressed?: () => boolean } | null | undefined): boolean {
  if (!w || typeof w.isEffectSuppressed !== "function") {
    return false;
  }
  try {
    return Boolean(w.isEffectSuppressed());
  } catch {
    return false;
  }
}

export function getActiveFieldAmbientVfx(
  arena:
    | {
        weather?: { weatherType?: number; isEffectSuppressed?: () => boolean } | null;
        weatherType?: number;
        terrain?: { terrainType?: number } | null;
        terrainType?: number;
        tags?: readonly { tagType: string; side: number }[];
      }
    | null
    | undefined,
): { slug: string; vfx: ConditionVfxSpec } | null {
  if (!arena || !hasAnyCustomConditions()) {
    return null;
  }
  const wType =
    arena.weather && !isWeatherEffectSuppressedSafe(arena.weather) ? arena.weather.weatherType : arena.weatherType;
  const wEntry = getCustomWeatherEntry(wType);
  if (
    wEntry
    && ((wEntry.blueprint.vfx.ambientSprite && wEntry.blueprint.vfx.ambientSprite !== "none")
      || (wEntry.blueprint.vfx.screenWashAlpha ?? 0) > 0)
  ) {
    return { slug: wEntry.blueprint.slug, vfx: wEntry.blueprint.vfx };
  }
  const tType = arena.terrain?.terrainType ?? arena.terrainType;
  const tEntry = getCustomTerrainEntry(tType);
  if (
    tEntry
    && ((tEntry.blueprint.vfx.ambientSprite && tEntry.blueprint.vfx.ambientSprite !== "none")
      || (tEntry.blueprint.vfx.screenWashAlpha ?? 0) > 0)
  ) {
    return { slug: tEntry.blueprint.slug, vfx: tEntry.blueprint.vfx };
  }
  if (Array.isArray(arena.tags)) {
    for (const tag of arena.tags) {
      const hEntry = getCustomHazardEntry(tag.tagType);
      if (
        hEntry
        && ((hEntry.blueprint.vfx.ambientSprite && hEntry.blueprint.vfx.ambientSprite !== "none")
          || (hEntry.blueprint.vfx.screenWashAlpha ?? 0) > 0)
      ) {
        return { slug: hEntry.blueprint.slug, vfx: hEntry.blueprint.vfx };
      }
    }
  }
  return null;
}

export function getCustomConditionDisplayName(
  kind: "weather" | "terrain" | "status" | "volatile" | "hazard",
  keyOrId: string | number | undefined,
): string | undefined {
  if (kind === "weather") {
    return getCustomWeatherEntry(keyOrId as number)?.blueprint.name;
  }
  if (kind === "terrain") {
    return getCustomTerrainEntry(keyOrId as number)?.blueprint.name;
  }
  if (kind === "status") {
    return getCustomPrimaryStatusEntry(keyOrId as number)?.blueprint.name;
  }
  if (kind === "volatile") {
    return getCustomVolatileStatusEntry(keyOrId as string)?.blueprint.name;
  }
  return getCustomHazardEntry(keyOrId as string)?.blueprint.name;
}

export function getAllCustomPrimaryStatusIds(): StatusEffect[] {
  return [...customPrimaryStatusesById.keys()] as StatusEffect[];
}

export function getAllCustomHazardKeys(): string[] {
  return [...customHazardsByKey.keys()];
}

export function getAllCustomConditions(): CompiledCustomCondition[] {
  return [...customConditionsBySlug.values()];
}

export function hasAnyCustomConditions(): boolean {
  return customConditionsBySlug.size > 0;
}

export function getCustomConditionCatalogSnapshot(): Record<string, CustomConditionBlueprint> {
  const out: Record<string, CustomConditionBlueprint> = {};
  for (const [slug, entry] of customConditionsBySlug.entries()) {
    out[slug] = entry.blueprint;
  }
  return out;
}

/** Parse "#rrggbb" into [r, g, b] for WebGL shaders (`FieldSpritePipeline.terrainColor`). */
export function hexToRgbArray(hex: string | undefined, fallback: RGBArray = [0, 0, 0]): RGBArray {
  if (!hex || !/^#[0-9a-fA-F]{6}$/.test(hex)) {
    return fallback;
  }
  return [
    Number.parseInt(hex.slice(1, 3), 16),
    Number.parseInt(hex.slice(3, 5), 16),
    Number.parseInt(hex.slice(5, 7), 16),
  ];
}

export function hexToNumber(hex: string | undefined, fallback = 0xffffff): number {
  if (!hex || !/^#[0-9a-fA-F]{6}$/.test(hex)) {
    return fallback;
  }
  return Number.parseInt(hex.slice(1), 16);
}

/** Map a numeric PokemonType enum value to its uppercase type name ("FIRE", "GHOST", etc.). */
const POKEMON_TYPE_NAMES: readonly string[] = [
  "NORMAL",
  "FIGHTING",
  "FLYING",
  "POISON",
  "GROUND",
  "ROCK",
  "BUG",
  "GHOST",
  "STEEL",
  "FIRE",
  "WATER",
  "GRASS",
  "ELECTRIC",
  "PSYCHIC",
  "ICE",
  "DRAGON",
  "DARK",
  "FAIRY",
  "STELLAR",
];

export function pokemonTypeKey(type: PokemonType): string {
  return POKEMON_TYPE_NAMES[Number(type)] ?? "";
}

export function pokemonTypeFromKey(key: string | undefined): PokemonType | undefined {
  if (!key) {
    return;
  }
  const idx = POKEMON_TYPE_NAMES.indexOf(key.toUpperCase());
  return idx >= 0 ? (idx as PokemonType) : undefined;
}

const STAT_KEY_BY_ID: Record<number, "ATK" | "DEF" | "SPATK" | "SPDEF" | "SPD"> = {
  1: "ATK",
  2: "DEF",
  3: "SPATK",
  4: "SPDEF",
  5: "SPD",
};

export function conditionStatKey(stat: Stat): "ATK" | "DEF" | "SPATK" | "SPDEF" | "SPD" | undefined {
  return STAT_KEY_BY_ID[Number(stat)];
}

/** Format a battle message template substituting {{pokemon}} and {{name}}. */
export function formatConditionMessage(
  template: string | undefined,
  fallback: string,
  vars: { pokemon?: string; name?: string } = {},
): string {
  const raw = template?.trim() ? template : fallback;
  return raw.replace(/\{\{\s*pokemon\s*\}\}/gi, vars.pokemon ?? "").replace(/\{\{\s*name\s*\}\}/gi, vars.name ?? "");
}

/** Resolve a ConditionVfxSpec's CommonAnim key to its numeric CommonAnim enum value. */
const COMMON_ANIM_LOOKUP: Record<string, number> = {
  USE_ITEM: 2000,
  HEALTH_UP: 2001,
  TERASTALLIZE: 2002,
  POISON: 2010,
  TOXIC: 2011,
  PARALYSIS: 2012,
  SLEEP: 2013,
  FROZEN: 2014,
  BURN: 2015,
  CONFUSION: 2016,
  ATTRACT: 2017,
  BIND: 2018,
  WRAP: 2019,
  CURSE_NO_GHOST: 2020,
  LEECH_SEED: 2021,
  FIRE_SPIN: 2022,
  PROTECT: 2023,
  COVET: 2024,
  WHIRLPOOL: 2025,
  BIDE: 2026,
  SAND_TOMB: 2027,
  QUICK_GUARD: 2028,
  WIDE_GUARD: 2029,
  CURSE: 2030,
  MAGMA_STORM: 2031,
  CLAMP: 2032,
  SNAP_TRAP: 2033,
  THUNDER_CAGE: 2034,
  INFESTATION: 2035,
  SALT_CURE: 2041,
  POWDER: 2042,
  SUNNY: 2100,
  RAIN: 2101,
  SANDSTORM: 2102,
  HAIL: 2103,
  SNOW: 2104,
  WIND: 2105,
  HEAVY_RAIN: 2106,
  HARSH_SUN: 2107,
  STRONG_WINDS: 2108,
  FOG: 2109,
  MISTY_TERRAIN: 2110,
  ELECTRIC_TERRAIN: 2111,
  GRASSY_TERRAIN: 2112,
  PSYCHIC_TERRAIN: 2113,
};

export function resolveConditionCommonAnim(vfx: ConditionVfxSpec | undefined, fallback: CommonAnim): CommonAnim {
  if (!vfx || vfx.animSourceKind === "none") {
    return fallback;
  }
  if (vfx.commonAnim && COMMON_ANIM_LOOKUP[vfx.commonAnim] !== undefined) {
    return COMMON_ANIM_LOOKUP[vfx.commonAnim] as CommonAnim;
  }
  return fallback;
}

/**
 * Look up any active custom status HUD badge for a Pokémon (primary custom status
 * first, then any active custom volatile condition). Used by `BattleInfo`.
 */
export function getActiveCustomStatusBadge(pokemon: Pokemon): {
  key: string;
  label: string;
  color: string;
  bgColor?: string | undefined;
  iconUrl?: string | undefined;
  spriteTint?: string | undefined;
  spriteTintAlpha?: number | undefined;
} | null {
  if (customPrimaryStatusesById.size === 0 && customVolatileStatusesByKey.size === 0) {
    return null;
  }
  const primary = pokemon.status?.effect;
  if (primary !== undefined) {
    const entry = customPrimaryStatusesById.get(Number(primary));
    if (entry) {
      const vfx = entry.blueprint.vfx;
      return {
        key: `custom_primary_${entry.blueprint.slug}`,
        label: (vfx.badgeLabel?.trim() || entry.blueprint.name.slice(0, 5)).toUpperCase(),
        color: vfx.badgeColor || "#f4f7f5",
        bgColor: vfx.badgeBgColor,
        iconUrl: vfx.customBadgeUrl,
        spriteTint: vfx.spriteTint,
        spriteTintAlpha: vfx.spriteTintAlpha,
      };
    }
  }
  if (customVolatileStatusesByKey.size > 0 && Array.isArray(pokemon.summonData?.tags)) {
    for (const tag of pokemon.summonData.tags) {
      const entry = customVolatileStatusesByKey.get(String(tag.tagType));
      if (entry) {
        const vfx = entry.blueprint.vfx;
        const stacks = (tag as unknown as { stacks?: number }).stacks ?? 1;
        const baseLabel = (vfx.badgeLabel?.trim() || entry.blueprint.name.slice(0, 5)).toUpperCase();
        return {
          key: `custom_volatile_${entry.blueprint.slug}_${stacks}`,
          label: stacks > 1 ? `${baseLabel}×${stacks}` : baseLabel,
          color: vfx.badgeColor || "#e2d4ff",
          bgColor: vfx.badgeBgColor,
          iconUrl: vfx.customBadgeUrl,
          spriteTint: vfx.spriteTint,
          spriteTintAlpha: vfx.spriteTintAlpha,
        };
      }
    }
  }
  return null;
}

/**
 * Compute aggregate stat multiplier & stage-negation from any active custom primary status,
 * custom volatile conditions, or custom side/field hazards on `pokemon`.
 */
export function getCustomConditionStatMods(
  pokemon: Pokemon,
  stat: Stat,
): { multiplier: number; negateStages: boolean } {
  if (!hasAnyCustomConditions()) {
    return { multiplier: 1, negateStages: false };
  }
  const sk = conditionStatKey(stat);
  let multiplier = 1;
  let negateStages = false;

  const primary = pokemon.status?.effect;
  if (primary !== undefined) {
    const cfg = customPrimaryStatusesById.get(Number(primary))?.blueprint.status;
    if (cfg) {
      if (cfg.negatesStatStages) {
        negateStages = true;
      }
      if (sk && cfg.statMultipliers?.[sk] !== undefined) {
        multiplier *= cfg.statMultipliers[sk]!;
      }
    }
  }

  if (customVolatileStatusesByKey.size > 0 && Array.isArray(pokemon.summonData?.tags)) {
    for (const tag of pokemon.summonData.tags) {
      const cfg = customVolatileStatusesByKey.get(String(tag.tagType))?.blueprint.status;
      if (!cfg) {
        continue;
      }
      if (cfg.negatesStatStages) {
        negateStages = true;
      }
      if (sk && cfg.statMultipliers?.[sk] !== undefined) {
        const stacks = Math.max(1, (tag as unknown as { stacks?: number }).stacks ?? 1);
        const per = cfg.statMultipliers[sk]!;
        // Stack gently: e.g. 0.85^stacks or 1 + (per-1)*stacks clamped
        multiplier *= Math.max(0.15, Math.min(4, stacks > 1 ? per ** stacks : per));
      }
    }
  }

  if (sk === "SPD" && customHazardsByKey.size > 0) {
    const arenaTags = (
      pokemon as unknown as { scene?: { arena?: { tags?: { tagType: string; side: ArenaTagSide }[] } } }
    ).scene?.arena?.tags;
    if (Array.isArray(arenaTags)) {
      const mySide = pokemon.isPlayer() ? 1 : 2; // ArenaTagSide.PLAYER=1, ENEMY=2, BOTH=0
      for (const t of arenaTags) {
        if (t.side !== 0 && t.side !== mySide) {
          continue;
        }
        const hz = customHazardsByKey.get(String(t.tagType))?.blueprint.hazard;
        if (hz?.speedMult !== undefined) {
          multiplier *= hz.speedMult;
        }
      }
    }
  }

  return { multiplier, negateStages };
}

/**
 * Dispatcher wired into `applyAbAttrsInternal` (right beside Custom Held Items
 * and Move Studio Auras). Runs V2 `CompositionRuleV2` attrs from:
 *   1. Active custom Weather (when weather is not suppressed)
 *   2. Active custom Terrain (respecting `groundedOnly`)
 *   3. Active custom Primary Status & Volatile Conditions on `pokemon`
 *   4. Active custom Field/Side Hazards/Screens/Rooms affecting `pokemon`'s side
 */
export type CustomConditionAttrDispatcher = <T extends AbAttrString>(
  attrType: T,
  params: AbAttrParamMap[T],
  attrFilter?: (attr: AbAttrMap[T]) => boolean,
  messages?: string[],
) => void;

let conditionAttrDispatcher: CustomConditionAttrDispatcher | null = null;

export function registerCustomConditionAttrDispatcher(fn: CustomConditionAttrDispatcher): void {
  conditionAttrDispatcher = fn;
}

export function dispatchCustomConditionAttrs<T extends AbAttrString>(
  attrType: T,
  params: AbAttrParamMap[T],
  attrFilter?: (attr: AbAttrMap[T]) => boolean,
  messages?: string[],
): void {
  if (!conditionAttrDispatcher || !hasAnyCustomConditions()) {
    return;
  }
  conditionAttrDispatcher(attrType, params, attrFilter, messages);
}

/** Collect all currently-active custom condition AbAttrs that apply to `pokemon`. */
export function collectActiveCustomConditionAttrs(
  pokemon: Pokemon,
  arena:
    | {
        weather?: { weatherType?: number; isEffectSuppressed?: () => boolean } | null;
        weatherType?: number;
        terrain?: { terrainType?: number } | null;
        terrainType?: number;
        tags?: readonly { tagType: string; side: number }[];
      }
    | null
    | undefined,
): AbAttr[] {
  if (!hasAnyCustomConditions()) {
    return [];
  }
  const out: AbAttr[] = [];

  if (arena) {
    const wType = arena.weather
      ? isWeatherEffectSuppressedSafe(arena.weather)
        ? undefined
        : arena.weather.weatherType
      : arena.weatherType;
    if (typeof wType === "number" && customWeathersById.size > 0) {
      const w = customWeathersById.get(wType);
      if (w && w.attrs.length > 0) {
        out.push(...w.attrs);
      }
    }
    const tType = arena.terrain ? arena.terrain.terrainType : arena.terrainType;
    if (typeof tType === "number" && customTerrainsById.size > 0) {
      const t = customTerrainsById.get(tType);
      if (t && t.attrs.length > 0) {
        const groundedOnly = t.blueprint.terrain?.groundedOnly !== false;
        if (!groundedOnly || pokemon.isGrounded?.()) {
          out.push(...t.attrs);
        }
      }
    }
    if (Array.isArray(arena.tags) && customHazardsByKey.size > 0) {
      const mySide = pokemon.isPlayer?.() ? 1 : 2; // ArenaTagSide.BOTH=0, PLAYER=1, ENEMY=2
      for (const tag of arena.tags) {
        if (tag.side !== 0 && tag.side !== mySide) {
          continue;
        }
        const h = customHazardsByKey.get(String(tag.tagType));
        if (h && h.attrs.length > 0) {
          out.push(...h.attrs);
        }
      }
    }
  }

  const primary = pokemon.status?.effect;
  if (primary !== undefined && customPrimaryStatusesById.size > 0) {
    const s = customPrimaryStatusesById.get(Number(primary));
    if (s && s.attrs.length > 0) {
      out.push(...s.attrs);
    }
  }

  if (customVolatileStatusesByKey.size > 0 && Array.isArray(pokemon.summonData?.tags)) {
    for (const tag of pokemon.summonData.tags) {
      const v = customVolatileStatusesByKey.get(String(tag.tagType));
      if (v && v.attrs.length > 0) {
        out.push(...v.attrs);
      }
    }
  }

  return out;
}

const VANILLA_PRIMARY_STATUS_BY_KEY: Record<string, number> = {
  POISON: 1,
  TOXIC: 2,
  PARALYSIS: 3,
  SLEEP: 4,
  FREEZE: 5,
  BURN: 6,
};

/**
 * Zero-cycle resolver for CustomEntryHazardTag `switchInStatus` (handles vanilla
 * StatusEffect keys, custom primary status enumKeys/names, and custom volatile
 * status enumKeys/names without importing `conditions.ts` or `ab-attrs.ts`).
 */
export function resolveHazardSwitchInStatus(
  raw: string | undefined,
): { kind: "primary"; effect: StatusEffect } | { kind: "volatile"; tagType: BattlerTagType } | null {
  const key = String(raw || "")
    .trim()
    .toUpperCase()
    .replace(/[^A-Z0-9]+/g, "_");
  if (!key) {
    return null;
  }
  if (VANILLA_PRIMARY_STATUS_BY_KEY[key] !== undefined) {
    return { kind: "primary", effect: VANILLA_PRIMARY_STATUS_BY_KEY[key] as StatusEffect };
  }
  for (const [id, entry] of customPrimaryStatusesById.entries()) {
    if (
      entry.blueprint.enumKey === key
      || entry.blueprint.slug.toUpperCase().replace(/-/g, "_") === key
      || entry.blueprint.name.toUpperCase().replace(/[^A-Z0-9]+/g, "_") === key
    ) {
      return { kind: "primary", effect: id as StatusEffect };
    }
  }
  for (const [vKey, entry] of customVolatileStatusesByKey.entries()) {
    if (
      vKey === key
      || entry.blueprint.slug.toUpperCase().replace(/-/g, "_") === key
      || entry.blueprint.name.toUpperCase().replace(/[^A-Z0-9]+/g, "_") === key
    ) {
      return { kind: "volatile", tagType: vKey as BattlerTagType };
    }
  }
  return null;
}
