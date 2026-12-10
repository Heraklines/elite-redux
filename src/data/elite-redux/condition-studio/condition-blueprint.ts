/*
 * SPDX-FileCopyrightText: 2024-2026 Pagefault Games
 *
 * SPDX-License-Identifier: AGPL-3.0-only
 */

/**
 * PURE Condition Studio blueprint schema (worker-safe: zero game imports).
 * Covers four first-class custom battle condition families:
 *   - weather  (WeatherType 100..999)
 *   - terrain  (TerrainType 100..999)
 *   - status   (Primary StatusEffect 100..999 OR Volatile BattlerTagType "ER_CUSTOM_STATUS_<KEY>")
 *   - hazard   (Field/Side ArenaTagType "ER_CUSTOM_ARENA_<KEY>" — entry hazard, side screen, or field room)
 */

import type { CompositionRuleV2 } from "../ability-studio/vocabulary/composition-types";
import type { MoveAnimRecolorSpec } from "../move-studio/move-blueprint";

export type CustomConditionKind = "weather" | "terrain" | "status" | "hazard";

export const CUSTOM_CONDITION_KINDS: readonly CustomConditionKind[] = ["weather", "terrain", "status", "hazard"];

export const CUSTOM_WEATHER_ID_MIN = 100;
export const CUSTOM_WEATHER_ID_MAX = 999;
export const CUSTOM_TERRAIN_ID_MIN = 100;
export const CUSTOM_TERRAIN_ID_MAX = 999;
export const CUSTOM_STATUS_ID_MIN = 100;
export const CUSTOM_STATUS_ID_MAX = 999;

export const CUSTOM_VOLATILE_PREFIX = "ER_CUSTOM_STATUS_";
export const CUSTOM_ARENA_PREFIX = "ER_CUSTOM_ARENA_";

export const CONDITION_POKEMON_TYPES = [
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
] as const;
export type ConditionPokemonType = (typeof CONDITION_POKEMON_TYPES)[number];

export const CONDITION_STAT_KEYS = ["ATK", "DEF", "SPATK", "SPDEF", "SPD"] as const;
export type ConditionStatKey = (typeof CONDITION_STAT_KEYS)[number];

export const CONDITION_AMBIENT_SPRITES = [
  "none",
  "ash",
  "bubble",
  "cloud",
  "fog_diagonal",
  "fog_horizontal",
  "rain",
  "sandstorm",
  "snow0",
  "snow1",
  "custom",
] as const;
export type ConditionAmbientSprite = (typeof CONDITION_AMBIENT_SPRITES)[number];

export const CONDITION_COMMON_ANIMS = [
  "SUNNY",
  "RAIN",
  "SANDSTORM",
  "HAIL",
  "SNOW",
  "WIND",
  "HEAVY_RAIN",
  "HARSH_SUN",
  "STRONG_WINDS",
  "FOG",
  "MISTY_TERRAIN",
  "ELECTRIC_TERRAIN",
  "GRASSY_TERRAIN",
  "PSYCHIC_TERRAIN",
  "POISON",
  "TOXIC",
  "PARALYSIS",
  "SLEEP",
  "FROZEN",
  "BURN",
  "CONFUSION",
  "ATTRACT",
  "CURSE",
  "CURSE_NO_GHOST",
  "LEECH_SEED",
  "SALT_CURE",
  "POWDER",
  "FIRE_SPIN",
  "WHIRLPOOL",
  "SAND_TOMB",
  "MAGMA_STORM",
  "INFESTATION",
  "PROTECT",
  "HEALTH_UP",
] as const;
export type ConditionCommonAnimKey = (typeof CONDITION_COMMON_ANIMS)[number];

export interface ConditionVfxSpec {
  /** Trigger / summon / per-turn animation source. */
  animSourceKind?: "common" | "move" | "none";
  /** CommonAnim enum key (when animSourceKind === "common"). */
  commonAnim?: ConditionCommonAnimKey;
  /** Any of the 1,100+ MoveId animations (when animSourceKind === "move"). */
  animSourceMoveId?: number;
  /** Live recolor & scale transforms (shared with Move Studio!). */
  animRecolor?: MoveAnimRecolorSpec;
  /** Persistent scrolling battlefield overlay sprite (weather / terrain / room). */
  ambientSprite?: ConditionAmbientSprite;
  /** Published er-assets URL for custom ambient particle PNG. */
  customAmbientUrl?: string;
  /** Transient editor data URL (offloaded to er-assets by er-editor-api on save). */
  customAmbientDataUrl?: string;
  /** Hex tint applied to the ambient particle layer (#rrggbb). */
  ambientTint?: string;
  /** Opacity of the ambient particle layer (0..1). */
  ambientAlpha?: number;
  /** Horizontal scroll speed in pixels/frame (-6..6). */
  ambientScrollX?: number;
  /** Vertical scroll speed in pixels/frame (-6..6). */
  ambientScrollY?: number;
  /** Tile sprite scale multiplier (0.25..4). */
  ambientScale?: number;
  /** Additive blend for glowing embers / energy particles. */
  ambientAdditive?: boolean;
  /** Optional full-field atmospheric color wash (#rrggbb). */
  screenWashColor?: string;
  /** Screen wash opacity (0..0.65). */
  screenWashAlpha?: number;
  /** Terrain floor RGB tint hex (#rrggbb) fed into WebGL FieldSpritePipeline. */
  groundColor?: string;
  /** Short HUD badge label (2–6 chars, e.g. "BLIGHT", "HEX", "VOID"). */
  badgeLabel?: string;
  /** Badge foreground text hex color (#rrggbb). */
  badgeColor?: string;
  /** Badge pill background hex color (#rrggbb). */
  badgeBgColor?: string;
  /** Published er-assets URL for optional custom pixel badge icon. */
  customBadgeUrl?: string;
  /** Transient editor data URL (offloaded to er-assets by er-editor-api on save). */
  customBadgeDataUrl?: string;
  /** Optional subtle sprite tint on afflicted Pokémon (#rrggbb). */
  spriteTint?: string;
  /** Afflicted Pokémon sprite tint strength (0..0.6). */
  spriteTintAlpha?: number;
}

export interface CustomWeatherConfig {
  /** Base duration in turns (0 = permanent, 1..15, default 5). */
  defaultTurns: number;
  /** Primal/Extreme weather — cannot be overwritten by ordinary weather. */
  immutable?: boolean;
  /** Type damage multipliers applied during this weather (e.g. { GHOST: 1.3, FIRE: 0.5 }). */
  typeMultipliers?: Partial<Record<ConditionPokemonType, number>>;
  /** Move types that fizzle outright while this weather is active (like Harsh Sun blocking Water). */
  blockedMoveTypes?: ConditionPokemonType[];
  /** End-of-turn max-HP fraction: >0 deals chip damage (e.g. 0.0625 = 1/16), <0 heals. */
  endTurnDamageFraction?: number;
  /** Types immune to end-of-turn chip damage. */
  damageImmuneTypes?: ConditionPokemonType[];
  /** Optional Weather Ball type override while this weather is active. */
  weatherBallType?: ConditionPokemonType;
  messages?: {
    start?: string;
    lapse?: string;
    clear?: string;
    damage?: string;
    block?: string;
  };
}

export interface CustomTerrainConfig {
  /** Base duration in turns (0 = permanent, 1..15, default 5). */
  defaultTurns: number;
  /** Whether terrain effects apply only to grounded Pokémon (default true). */
  groundedOnly?: boolean;
  /** Type damage multipliers for attackers affected by this terrain. */
  typeMultipliers?: Partial<Record<ConditionPokemonType, number>>;
  /** Blocks increased-priority moves targeting grounded foes (like Psychic Terrain). */
  blocksPriorityMoves?: boolean;
  /** Prevents status conditions (use ["ALL"] or specific status keys like ["SLEEP", "BURN"]). */
  immuneStatuses?: string[];
  /** End-of-turn max-HP fraction: >0 deals chip (like Toxic Terrain 0.0625), <0 heals (like Grassy -0.0625). */
  endTurnDamageFraction?: number;
  /** Types immune to end-of-turn terrain chip damage. */
  damageImmuneTypes?: ConditionPokemonType[];
  /** Optional Terrain Pulse / Nature Power type override. */
  terrainPulseType?: ConditionPokemonType;
  messages?: {
    start?: string;
    clear?: string;
    damage?: string;
    heal?: string;
    block?: string;
  };
}

export interface CustomStatusConfig {
  /** "primary" = mutually exclusive non-volatile status (persists on switch); "volatile" = stackable tag (like ER Bleed/Frostbite). */
  mode: "primary" | "volatile";
  /** Types immune to receiving this status. */
  immuneTypes?: ConditionPokemonType[];
  /** Turn duration (0 = until cured; 1..10 auto-cures after N turns). */
  defaultTurns?: number;
  /** Whether a volatile status survives switch-out (primary always persists). */
  persistsOnSwitch?: boolean;
  /** Maximum stack count for volatile statuses (1..5, default 1). */
  maxStacks?: number;
  /** End-of-turn max-HP fraction (>0 chip, <0 heal). */
  endTurnDamageFraction?: number;
  /** Escalates chip damage each turn like Toxic (turn * fraction). */
  escalatingDamage?: boolean;
  /** Chance (%) each turn to fail to move (Paralysis/Freeze style, 0..100). */
  skipTurnChancePct?: number;
  /** Chance (%) each turn to spontaneously cure/thaw before moving (0..100). */
  cureOnRollChancePct?: number;
  /** Incoming move types that cure this status when hit (e.g. ["FIRE"] thaws frost). */
  curedByMoveTypes?: ConditionPokemonType[];
  /** Passive stat multipliers while afflicted (e.g. { ATK: 0.5 } or { SPD: 0.5 }). */
  statMultipliers?: Partial<Record<ConditionStatKey, number>>;
  /** Negates positive & negative stat stages while afflicted (like ER Bleed). */
  negatesStatStages?: boolean;
  /** Catch-rate multiplier for primary statuses (1..3, default 1.5). */
  catchRateMultiplier?: number;
  messages?: {
    obtain?: string;
    tick?: string;
    skip?: string;
    cure?: string;
  };
}

export type CustomHazardScope = "entry-hazard" | "side-screen" | "field-room";

export interface CustomHazardConfig {
  /** "entry-hazard" (Spikes/Stealth Rock), "side-screen" (Reflect/Tailwind), or "field-room" (Trick Room/Gravity). */
  scope: CustomHazardScope;
  /** Max stackable layers for entry hazards (1..3, default 1). */
  maxLayers?: number;
  /** Turn duration (0 = persists until cleared; 1..15 for screens/rooms, default 5 for screens/rooms). */
  defaultTurns?: number;
  /** Entry hazard affects only grounded switch-ins (default true). */
  groundedOnly?: boolean;
  /** Whether Rapid Spin clears this tag (default true for entry-hazard). */
  clearableByRapidSpin?: boolean;
  /** Whether Defog clears this tag (default true for entry-hazard / side-screen). */
  clearableByDefog?: boolean;
  /** Re-using a field-room while active cancels it (like Trick/Magic/Wonder Room). */
  toggleOnReuse?: boolean;
  /** Switch-in max-HP damage fractions by layer (e.g. [0.125, 0.1667, 0.25]). */
  switchInDamageFractions?: number[];
  /** Optional type chart effectiveness scaling on switch-in damage (like Stealth Rock uses ROCK). */
  switchInDamageType?: ConditionPokemonType;
  /** Optional status or volatile tag key inflicted on switch-in (vanilla OR custom!). */
  switchInStatus?: string;
  /** Optional stat stage changes on switch-in (e.g. { SPD: -1 } like Sticky Web). */
  switchInStatChanges?: Partial<Record<ConditionStatKey, number>>;
  /** Grounded types that absorb & clear the hazard on switch-in (like Poison absorbs Toxic Spikes). */
  absorbedByTypes?: ConditionPokemonType[];
  /** Incoming physical damage multiplier for side-screen / field-room (0.25..2.0, e.g. 0.5 = Reflect). */
  incomingPhysicalMult?: number;
  /** Incoming special damage multiplier for side-screen / field-room (0.25..2.0, e.g. 0.5 = Light Screen). */
  incomingSpecialMult?: number;
  /** Speed multiplier for affected battlers (0.25..4.0, e.g. 2.0 = Tailwind). */
  speedMult?: number;
  messages?: {
    start?: string;
    overlap?: string;
    trigger?: string;
    end?: string;
  };
}

export interface CustomConditionBlueprint {
  version: 1;
  /** Stable kebab-case key in er-custom-conditions.json (e.g. "blood-moon"). */
  slug: string;
  /** Stable SCREAMING_SNAKE enum key registered across all studios (e.g. "BLOOD_MOON", "ER_CUSTOM_STATUS_HEXED", "ER_CUSTOM_ARENA_GLASS_SHARDS"). */
  enumKey: string;
  /** Reserved numeric enum ID (100..999) for weather, terrain, and primary status. */
  id?: number;
  kind: CustomConditionKind;
  name: string;
  description: string;
  enabled?: boolean;
  vfx: ConditionVfxSpec;
  weather?: CustomWeatherConfig;
  terrain?: CustomTerrainConfig;
  status?: CustomStatusConfig;
  hazard?: CustomHazardConfig;
  /** Optional V2 Ability/Item/Move composition rules active while this condition is in effect! */
  composition?: CompositionRuleV2[];
}

export type CustomConditionCatalog = Record<string, CustomConditionBlueprint>;

export function canonicalConditionEnumKey(
  kind: CustomConditionKind,
  slug: string,
  statusMode?: "primary" | "volatile",
): string {
  const core = slug
    .trim()
    .toUpperCase()
    .replace(/[^A-Z0-9]+/g, "_")
    .replace(/^_+|_+$/g, "")
    .slice(0, 36);
  if (kind === "status" && statusMode === "volatile") {
    return core.startsWith(CUSTOM_VOLATILE_PREFIX) ? core : `${CUSTOM_VOLATILE_PREFIX}${core}`;
  }
  if (kind === "hazard") {
    return core.startsWith(CUSTOM_ARENA_PREFIX) ? core : `${CUSTOM_ARENA_PREFIX}${core}`;
  }
  return core;
}
