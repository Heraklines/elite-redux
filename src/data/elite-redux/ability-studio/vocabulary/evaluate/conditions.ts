/*
 * SPDX-FileCopyrightText: 2024-2026 Pagefault Games
 *
 * SPDX-License-Identifier: AGPL-3.0-only
 */

// EVALUATE (game) side of the condition library. Every atom calls the SAME engine predicate the
// original lambda used (isFullHp(), doesFlagEffectApply(), hpCrossedBelow(), ...). Conditions are
// compiled ONCE into closures; they are never interpreted per call on a hot path.

import { getWeatherCondition, hpCrossedBelow, isComatoseLike } from "#abilities/ab-attrs";
import { globalScene } from "#app/global-scene";
import { pokemonEvolutions } from "#balance/pokemon-evolutions";
import { TrappedTag } from "#data/battler-tags";
import { allAbilities, allMoves } from "#data/data-lists";
import { getCharge } from "#data/elite-redux/abilities/charge-stack";
import { pokemonActedBefore } from "#data/elite-redux/abilities/relativity";
import { abilityQuery, ENGINE_QUERY } from "#data/elite-redux/ability-studio/runtime-capabilities";
import { DAMAGING_HIT_RESULTS } from "#data/elite-redux/archetypes/chance-status-on-hit";
import { ConditionalDamageAbAttr } from "#data/elite-redux/archetypes/conditional-damage";
import { erRecordBattleEntrant } from "#data/elite-redux/er-battle-entrants";
import { erSideFaintFreeThisBiome } from "#data/elite-redux/er-relics";
import { getChargeCount, getMaxChargeCount } from "#data/elite-redux/item-studio/custom-item-hook";
import { Gender } from "#data/gender";
import { noAbilityTypeOverrideMoves } from "#data/moves/invalid-moves";
import { pokemonFormChanges } from "#data/pokemon-forms";
import { SpeciesFormChangeManualTrigger } from "#data/pokemon-forms/form-change-triggers";
import { TerrainType } from "#data/terrain";
import { isFogWeather } from "#data/weather";
import { AbilityId } from "#enums/ability-id";
import { ArenaTagSide } from "#enums/arena-tag-side";
import { ArenaTagType } from "#enums/arena-tag-type";
import { BattlerTagType } from "#enums/battler-tag-type";
import { Command } from "#enums/command";
import { ErAbilityId } from "#enums/er-ability-id";
import { ErMoveId } from "#enums/er-move-id";
import { ErSpeciesId } from "#enums/er-species-id";
import { MoveCategory } from "#enums/move-category";
import { MoveFlags } from "#enums/move-flags";
import { MoveId } from "#enums/move-id";
import { MoveResult } from "#enums/move-result";
import { MoveTarget } from "#enums/move-target";
import { MoveUseMode } from "#enums/move-use-mode";
import { PokemonType } from "#enums/pokemon-type";
import { SpeciesId } from "#enums/species-id";
import { Stat } from "#enums/stat";
import { StatusEffect } from "#enums/status-effect";
import { WeatherType } from "#enums/weather-type";
import type { Pokemon } from "#field/pokemon";
import { BerryModifier } from "#modifiers/modifier";
import { randSeedFloat } from "#utils/common";
import { matchesAbilityStudioMoveFilter } from "../../rule-ab-attrs";
import { type BlockRef, type ConditionNode, isGroupAll, isGroupAny, isGroupNot } from "../composition-types";
import { type ConditionDef, getCondition } from "../conditions";
import type { CompareOp, HpRounding } from "../enums";
import { getGuard } from "../guards";
import { compareNumbers as compare, hpAtLeast, hpAtMost, hpCrossedBelowRounded } from "../hp-math";
import { type ParamValues, withParamDefaults } from "../params";
import { constantName } from "../player-names";
import { type Condition, type Frame, frameFromAttrParams, holderLikeOf } from "./frame";
import { evaluateGuard } from "./guards";

type Resolved = Readonly<Record<string, string | number | boolean>>;
type Factory = (p: Resolved, def: ConditionDef) => Condition;

/**
 * hp.crossed-below. `exact` calls the shared free function the original class now uses (Wimp Out,
 * Emergency Exit), Shell Bell term included. `floor-half` is the Berserk-style integer form. Do not
 * unify the two: the spec forbids it.
 */
export function crossedBelow(pokemon: Pokemon, damage: number, ratio: number, rounding: HpRounding): boolean {
  if (rounding === "exact") {
    return hpCrossedBelow(pokemon, damage, ratio);
  }
  return hpCrossedBelowRounded(pokemon.hp, pokemon.getMaxHp(), damage, ratio, rounding, 0);
}

/**
 * Looks `name` up as written, then as the constant a player name stands for ("Heavy rain" -> HEAVY_RAIN). A digit string
 * is rejected: on a numeric enum it would hit the reverse mapping and return a name instead of a value.
 */
/** Player-friendly aliases per engine enum, so natural human wording always resolves cleanly. */
const BATTLER_TAG_ALIASES: Readonly<Record<string, BattlerTagType>> = {
  BLEEDING: BattlerTagType.ER_BLEED,
  FLINCH: BattlerTagType.FLINCHED,
  FLINCHING: BattlerTagType.FLINCHED,
  CONFUSE: BattlerTagType.CONFUSED,
  CONFUSION: BattlerTagType.CONFUSED,
  INFATUATE: BattlerTagType.INFATUATED,
  INFATUATION: BattlerTagType.INFATUATED,
  ATTRACT: BattlerTagType.INFATUATED,
  ATTRACTED: BattlerTagType.INFATUATED,
  DISABLE: BattlerTagType.DISABLED,
  LEECH_SEED: BattlerTagType.SEEDED,
  LEECH_SEEDED: BattlerTagType.SEEDED,
  CURSE: BattlerTagType.CURSED,
  TRAP: BattlerTagType.TRAPPED,
  BOUND: BattlerTagType.TRAPPED,
  BIND: BattlerTagType.TRAPPED,
  TAUNTED: BattlerTagType.TAUNT,
  ENCORED: BattlerTagType.ENCORE,
  TORMENTED: BattlerTagType.TORMENT,
  YAWN: BattlerTagType.DROWSY,
  YAWNED: BattlerTagType.DROWSY,
  SPORED: BattlerTagType.ER_PARASITIC_SPORES,
  SPORES: BattlerTagType.ER_PARASITIC_SPORES,
  ENRAGED: BattlerTagType.ER_ENRAGE,
  FEARED: BattlerTagType.ER_FEAR,
  TERRIFIED: BattlerTagType.ER_FEAR,
  FROSTBITTEN: BattlerTagType.ER_FROSTBITE,
};

const ARENA_TAG_ALIASES: Readonly<Record<string, ArenaTagType>> = {
  STEALTH_ROCKS: ArenaTagType.STEALTH_ROCK,
  ROCKS: ArenaTagType.STEALTH_ROCK,
  SR: ArenaTagType.STEALTH_ROCK,
  SPIKE: ArenaTagType.SPIKES,
  TOXIC_SPIKE: ArenaTagType.TOXIC_SPIKES,
  T_SPIKES: ArenaTagType.TOXIC_SPIKES,
  TSPIKES: ArenaTagType.TOXIC_SPIKES,
  STICKY_WEBS: ArenaTagType.STICKY_WEB,
  WEBS: ArenaTagType.STICKY_WEB,
  WEB: ArenaTagType.STICKY_WEB,
  SCREEN: ArenaTagType.LIGHT_SCREEN,
  VEIL: ArenaTagType.AURORA_VEIL,
  SMOKE_SCREEN: ArenaTagType.ER_SMOKESCREEN,
};

const WEATHER_ALIASES: Readonly<Record<string, WeatherType>> = {
  SUN: WeatherType.SUNNY,
  SUNLIGHT: WeatherType.SUNNY,
  SUNNY_DAY: WeatherType.SUNNY,
  HARSH_SUNLIGHT: WeatherType.HARSH_SUN,
  DESOLATE_LAND: WeatherType.HARSH_SUN,
  RAIN_DANCE: WeatherType.RAIN,
  PRIMORDIAL_SEA: WeatherType.HEAVY_RAIN,
  SAND: WeatherType.SANDSTORM,
  DELTA_STREAM: WeatherType.STRONG_WINDS,
  WIND: WeatherType.STRONG_WINDS,
  WINDS: WeatherType.STRONG_WINDS,
  TEMPEST: WeatherType.TEMPEST_STORM,
};

const TERRAIN_ALIASES: Readonly<Record<string, TerrainType>> = {
  ELECTRIC_TERRAIN: TerrainType.ELECTRIC,
  GRASSY_TERRAIN: TerrainType.GRASSY,
  GRASS: TerrainType.GRASSY,
  MISTY_TERRAIN: TerrainType.MISTY,
  MIST: TerrainType.MISTY,
  PSYCHIC_TERRAIN: TerrainType.PSYCHIC,
  TOXIC_TERRAIN: TerrainType.TOXIC,
  POISON_TERRAIN: TerrainType.TOXIC,
};

const STATUS_ALIASES: Readonly<Record<string, StatusEffect>> = {
  BURNED: StatusEffect.BURN,
  BRN: StatusEffect.BURN,
  FROZEN: StatusEffect.FREEZE,
  FRZ: StatusEffect.FREEZE,
  PARALYZED: StatusEffect.PARALYSIS,
  PARALYSED: StatusEffect.PARALYSIS,
  PARA: StatusEffect.PARALYSIS,
  PAR: StatusEffect.PARALYSIS,
  POISONED: StatusEffect.POISON,
  PSN: StatusEffect.POISON,
  BADLY_POISONED: StatusEffect.TOXIC,
  BAD_POISON: StatusEffect.TOXIC,
  TOX: StatusEffect.TOXIC,
  ASLEEP: StatusEffect.SLEEP,
  SLEEPING: StatusEffect.SLEEP,
  SLP: StatusEffect.SLEEP,
  FAINTED: StatusEffect.FAINT,
};

const MOVE_FLAG_ALIASES: Readonly<Record<string, MoveFlags>> = {
  CONTACT: MoveFlags.MAKES_CONTACT,
  CONTACT_MOVE: MoveFlags.MAKES_CONTACT,
  SOUND: MoveFlags.SOUND_BASED,
  SOUND_MOVE: MoveFlags.SOUND_BASED,
  BITE: MoveFlags.BITING_MOVE,
  BITING: MoveFlags.BITING_MOVE,
  PULSE: MoveFlags.PULSE_MOVE,
  AURA: MoveFlags.PULSE_MOVE,
  PUNCH: MoveFlags.PUNCHING_MOVE,
  PUNCHING: MoveFlags.PUNCHING_MOVE,
  SLICE: MoveFlags.SLICING_MOVE,
  SLICING: MoveFlags.SLICING_MOVE,
  RECKLESS: MoveFlags.RECKLESS_MOVE,
  RECOIL: MoveFlags.RECKLESS_MOVE,
  BALL: MoveFlags.BALLBOMB_MOVE,
  BOMB: MoveFlags.BALLBOMB_MOVE,
  BULLET: MoveFlags.BALLBOMB_MOVE,
  BALL_BOMB: MoveFlags.BALLBOMB_MOVE,
  POWDER: MoveFlags.POWDER_MOVE,
  DANCE: MoveFlags.DANCE_MOVE,
  WIND: MoveFlags.WIND_MOVE,
  TRIAGE: MoveFlags.TRIAGE_MOVE,
  HEAL: MoveFlags.TRIAGE_MOVE,
  HEALING: MoveFlags.TRIAGE_MOVE,
  AIR: MoveFlags.AIR_BASED,
  WING: MoveFlags.AIR_BASED,
  ARROW: MoveFlags.ARROW_BASED,
  BONE: MoveFlags.BONE_BASED,
  DRILL: MoveFlags.DRILL_BASED,
  FIELD: MoveFlags.FIELD_BASED,
  HAMMER: MoveFlags.HAMMER_BASED,
  HORN: MoveFlags.HORN_BASED,
  KICK: MoveFlags.KICKING_MOVE,
  KICKING: MoveFlags.KICKING_MOVE,
  LUNAR: MoveFlags.LUNAR_MOVE,
  THROW: MoveFlags.THROW_BASED,
  WEATHER: MoveFlags.WEATHER_BASED,
};

const STAT_ALIASES: Readonly<Record<string, Stat>> = {
  ATTACK: Stat.ATK,
  DEFENSE: Stat.DEF,
  DEFENCE: Stat.DEF,
  SPECIAL_ATTACK: Stat.SPATK,
  SP_ATK: Stat.SPATK,
  SP_ATTACK: Stat.SPATK,
  SPA: Stat.SPATK,
  SPECIAL_DEFENSE: Stat.SPDEF,
  SPECIAL_DEFENCE: Stat.SPDEF,
  SP_DEF: Stat.SPDEF,
  SP_DEFENSE: Stat.SPDEF,
  SPD_DEF: Stat.SPDEF,
  SPEED: Stat.SPD,
  SPE: Stat.SPD,
  ACCURACY: Stat.ACC,
  EVASION: Stat.EVA,
  EVASIVENESS: Stat.EVA,
};

const MOVE_CATEGORY_ALIASES: Readonly<Record<string, MoveCategory>> = {
  PHYS: MoveCategory.PHYSICAL,
  SPEC: MoveCategory.SPECIAL,
  STAT: MoveCategory.STATUS,
};

const ENUM_ALIAS_MAP = new Map<unknown, Readonly<Record<string, string | number>>>([
  [BattlerTagType, BATTLER_TAG_ALIASES],
  [ArenaTagType, ARENA_TAG_ALIASES],
  [WeatherType, WEATHER_ALIASES],
  [TerrainType, TERRAIN_ALIASES],
  [StatusEffect, STATUS_ALIASES],
  [MoveFlags, MOVE_FLAG_ALIASES],
  [Stat, STAT_ALIASES],
  [MoveCategory, MOVE_CATEGORY_ALIASES],
]);

/** Dynamic aliases registered at boot by Condition Studio (custom weathers, terrains, statuses, hazards). */
const CUSTOM_ENUM_ALIASES = new Map<unknown, Map<string, string | number>>();

export function registerCustomConditionAlias(table: unknown, alias: string, value: string | number): void {
  const key = constantName(alias.trim());
  if (!key) {
    return;
  }
  let bucket = CUSTOM_ENUM_ALIASES.get(table);
  if (!bucket) {
    bucket = new Map();
    CUSTOM_ENUM_ALIASES.set(table, bucket);
  }
  bucket.set(key, value);
}

export function clearCustomConditionAliases(): void {
  CUSTOM_ENUM_ALIASES.clear();
}

/**
 * Resolves `name` against an engine enum table, trying exact key, constant spelling ("Heavy rain" -> HEAVY_RAIN),
 * automatic Elite Redux `ER_` prefix ("Bleed" -> ER_BLEED, "Smokescreen" -> ER_SMOKESCREEN), and friendly aliases.
 * Digit strings are rejected so numeric enum reverse-mappings can never leak back as values.
 */
export function resolveEnumValue<T extends Record<string, string | number>>(
  table: T,
  name: string,
): T[keyof T] | undefined {
  const trimmed = name.trim();
  if (!trimmed || /^\d+$/.test(trimmed)) {
    return;
  }
  if (Object.hasOwn(table, trimmed)) {
    return table[trimmed] as T[keyof T];
  }
  const constant = constantName(trimmed);
  if (Object.hasOwn(table, constant)) {
    return table[constant] as T[keyof T];
  }
  const erKey = `ER_${constant}`;
  if (Object.hasOwn(table, erKey)) {
    return table[erKey] as T[keyof T];
  }
  const aliases = ENUM_ALIAS_MAP.get(table);
  if (aliases && Object.hasOwn(aliases, constant)) {
    return aliases[constant] as T[keyof T];
  }
  const customBucket = CUSTOM_ENUM_ALIASES.get(table);
  if (customBucket?.has(constant)) {
    return customBucket.get(constant) as T[keyof T];
  }
  return;
}

function enumValue<T extends Record<string, string | number>>(table: T, name: string, what: string): T[keyof T] {
  const resolved = resolveEnumValue(table, name);
  if (resolved === undefined) {
    throw new Error(`"${name}" is not a known ${what}`);
  }
  return resolved;
}

export function resolveBattlerTagType(name: string): BattlerTagType | undefined {
  return resolveEnumValue(BattlerTagType, name) as BattlerTagType | undefined;
}

export function battlerTagOf(name: string): BattlerTagType {
  return enumValue(BattlerTagType, name, "battle effect") as BattlerTagType;
}

export function resolveArenaTagType(name: string): ArenaTagType | undefined {
  return resolveEnumValue(ArenaTagType, name) as ArenaTagType | undefined;
}

export function resolveWeatherType(name: string): WeatherType | undefined {
  return resolveEnumValue(WeatherType, name) as WeatherType | undefined;
}

export function resolveTerrainType(name: string): TerrainType | undefined {
  return resolveEnumValue(TerrainType, name) as TerrainType | undefined;
}

export function resolveStatusEffect(name: string): StatusEffect | undefined {
  return resolveEnumValue(StatusEffect, name) as StatusEffect | undefined;
}

export function resolvePokemonType(name: string): PokemonType | undefined {
  return resolveEnumValue(PokemonType, name) as PokemonType | undefined;
}

export function resolveStat(name: string): Stat | undefined {
  return resolveEnumValue(Stat, name) as Stat | undefined;
}

export function resolveMoveCategory(name: string): MoveCategory | undefined {
  return resolveEnumValue(MoveCategory, name) as MoveCategory | undefined;
}

export function moveIdOf(name: string): number {
  const norm = constantName(name);
  const erNorm = erAbilityKey(name);
  for (const candidate of [name, norm, erNorm]) {
    if (!candidate) {
      continue;
    }
    for (const table of [MoveId, ErMoveId] as unknown as Record<string, unknown>[]) {
      const value = Object.hasOwn(table, candidate) ? table[candidate] : undefined;
      if (typeof value === "number") {
        return value;
      }
    }
  }
  // Fallback: match Move Studio custom moves registered in allMoves by display name or slug
  for (let id = 7000; id < allMoves.length; id++) {
    const mv = allMoves[id];
    if (!mv?.name) {
      continue;
    }
    if (constantName(mv.name) === norm || erAbilityKey(mv.name) === erNorm) {
      return id;
    }
  }
  throw new Error(`"${name}" is not a known move`);
}

/** abilityNameToEnumKey's spelling: upper case, every run of other characters becomes one underscore. */
function erAbilityKey(name: string): string {
  return name
    .toUpperCase()
    .replace(/[^A-Z0-9]+/g, "_")
    .replace(/^_+|_+$/g, "");
}

/** The " (N)" / " (P)" marker the game adds to the name of an unimplemented or partial ability. */
const ABILITY_STATUS_MARKER = / \([NP]\)$/;

/**
 * An ability name from a setting. The vanilla table is asked first and returns at once, exactly as before (so every
 * name that resolved already resolves to the same id). Otherwise every match is collected: the Elite Redux table
 * (ErAbilityId) and the registered abilities, by the constant installed on AbilityId at runtime (ids missing from both
 * tables, such as Electrodynamics 6062) or by the name shown in game (an ability renamed after its key was made, such
 * as Ninja's Blade, key KUNOICHI_S_BLADE). Each is tried as written, as its player-name constant and in the Elite
 * Redux key spelling, so "Jungle's Guard" finds JUNGLE_S_GUARD; a typed " (N)" / " (P)" marker is ignored, and a
 * spelling with no letters or digits is never tried. One match is the answer; a name that matches several abilities
 * (As One, Embody Aspect, Keen Edge 5009 and its partner composite 5952) is refused instead of picking one.
 */
export function abilityIdOf(name: string): AbilityId {
  try {
    return enumValue(AbilityId, name, "ability") as AbilityId;
  } catch (error) {
    if (/^\s*\d+\s*$/.test(name)) {
      throw error;
    }
    const typed = name.trim().replace(ABILITY_STATUS_MARKER, "");
    const candidates = [typed, constantName(typed), erAbilityKey(typed)].filter(candidate =>
      /[A-Za-z0-9]/.test(candidate),
    );
    if (candidates.length === 0) {
      throw error;
    }
    const ids = abilityIdsSpelled(candidates);
    if (ids.size > 1) {
      throw new Error(`"${name}" names ${ids.size} different abilities (${[...ids].join(", ")}); type the exact one`);
    }
    const [only] = ids;
    if (only !== undefined) {
      return only as AbilityId;
    }
    throw error;
  }
}

/** Every ability id one of the spellings names: an ErAbilityId key, a runtime AbilityId constant or an in-game name. */
function abilityIdsSpelled(candidates: readonly string[]): Set<number> {
  const ids = new Set<number>();
  const erTable = ErAbilityId as unknown as Record<string, unknown>;
  for (const candidate of candidates) {
    const value = Object.hasOwn(erTable, candidate) ? erTable[candidate] : undefined;
    if (typeof value === "number") {
      ids.add(value);
    }
  }
  const reverse = AbilityId as unknown as Record<number, string | undefined>;
  for (const ability of allAbilities) {
    if (
      ability !== undefined
      && (candidates.includes(reverse[ability.id] ?? "")
        || candidates.includes(erAbilityKey(ability.name.replace(ABILITY_STATUS_MARKER, ""))))
    ) {
      ids.add(ability.id);
    }
  }
  return ids;
}

/**
 * A species name from a setting: the vanilla table first, exactly as before (every name that resolved keeps its id),
 * then the Elite Redux species (ErSpeciesId, ids from 10000 up) as written, as its player-name constant and in the key
 * spelling ("Abra Redux" is ABRA_REDUX). Unknown names and digit strings are refused.
 */
export function speciesIdOf(name: string): SpeciesId {
  try {
    return enumValue(SpeciesId, name, "Pokemon species") as SpeciesId;
  } catch (error) {
    if (/^\s*\d+\s*$/.test(name)) {
      throw error;
    }
    const erTable = ErSpeciesId as unknown as Record<string, unknown>;
    for (const candidate of [name, constantName(name), erAbilityKey(name)]) {
      const value = Object.hasOwn(erTable, candidate) ? erTable[candidate] : undefined;
      if (typeof value === "number") {
        return value as SpeciesId;
      }
    }
    throw error;
  }
}

/**
 * Re-entrancy latch for an atom whose engine read can dispatch abilities again (getEffectiveStat runs the stat
 * multipliers, getMoveType runs the type changers). While the holder is inside the read, the same atom asked again for
 * that holder answers no, so a rule on a stat or move-type trigger cannot call itself without end. The outer answer
 * is the one the engine read gives.
 */
function latched(latch: WeakSet<Pokemon>, holder: Pokemon, read: () => boolean): boolean {
  if (latch.has(holder)) {
    return false;
  }
  latch.add(holder);
  try {
    return read();
  } finally {
    latch.delete(holder);
  }
}

const TYPE_IS_MINE_LATCH = new WeakSet<Pokemon>();
const AVERAGE_DEFENSE_LATCH = new WeakSet<Pokemon>();

/** The first stat listed wins a tie: a strict `>` scan over the raw stats, as the classes write it. */
function highestStat(pokemon: Pokemon, stats: readonly number[]): number | undefined {
  let highest = stats[0];
  for (const stat of stats.slice(1)) {
    if (pokemon.getStat(stat as never, false) > pokemon.getStat(highest as never, false)) {
      highest = stat;
    }
  }
  return highest;
}

const STAT_BY_NAME = Stat as unknown as Record<string, number>;
const STATS_ALL = ["ATK", "DEF", "SPATK", "SPDEF", "SPD", "ACC", "EVA"];
const MENTAL_TAGS: readonly BattlerTagType[] = [
  BattlerTagType.INFATUATED,
  BattlerTagType.TAUNT,
  BattlerTagType.ENCORE,
  BattlerTagType.TORMENT,
  BattlerTagType.DISABLED,
  BattlerTagType.HEAL_BLOCK,
];

function sideOf(pokemon: Pokemon, side: string): ArenaTagSide {
  if (side === "both") {
    return ArenaTagSide.BOTH;
  }
  const own = pokemon.isPlayer() ? ArenaTagSide.PLAYER : ArenaTagSide.ENEMY;
  const opposing = pokemon.isPlayer() ? ArenaTagSide.ENEMY : ArenaTagSide.PLAYER;
  return side === "holder-side" ? own : opposing;
}

function partyOf(pokemon: Pokemon): Pokemon[] {
  return pokemon.isPlayer() ? globalScene.getPlayerParty() : globalScene.getEnemyParty();
}

const TARGET_KINDS: Readonly<Record<string, readonly MoveTarget[]>> = {
  single: [MoveTarget.OTHER, MoveTarget.NEAR_OTHER, MoveTarget.NEAR_ENEMY, MoveTarget.RANDOM_NEAR_ENEMY],
  "all-foes": [MoveTarget.ALL_NEAR_ENEMIES, MoveTarget.ALL_ENEMIES, MoveTarget.ENEMY_SIDE],
  "all-others": [MoveTarget.ALL_OTHERS, MoveTarget.ALL_NEAR_OTHERS],
  "user-or-ally": [
    MoveTarget.USER,
    MoveTarget.NEAR_ALLY,
    MoveTarget.ALLY,
    MoveTarget.USER_OR_NEAR_ALLY,
    MoveTarget.USER_AND_ALLIES,
  ],
  field: [MoveTarget.BOTH_SIDES, MoveTarget.USER_SIDE, MoveTarget.ALL, MoveTarget.PARTY],
};

/** The player word of an exact aim (MOVE_AIM_OPTIONS) and the MoveTarget it stands for. */
const EXACT_TARGETS: Readonly<Record<string, MoveTarget>> = {
  "one other Pokemon, any distance": MoveTarget.OTHER,
  "one adjacent Pokemon": MoveTarget.NEAR_OTHER,
  "one adjacent foe": MoveTarget.NEAR_ENEMY,
  "one random adjacent foe": MoveTarget.RANDOM_NEAR_ENEMY,
  "all adjacent Pokemon": MoveTarget.ALL_NEAR_OTHERS,
  "all adjacent foes": MoveTarget.ALL_NEAR_ENEMIES,
  "all foes": MoveTarget.ALL_ENEMIES,
  "all other Pokemon": MoveTarget.ALL_OTHERS,
  "the foe's side of the field": MoveTarget.ENEMY_SIDE,
  "my side of the field": MoveTarget.USER_SIDE,
  "both sides of the field": MoveTarget.BOTH_SIDES,
  "only the user": MoveTarget.USER,
  "an adjacent ally": MoveTarget.NEAR_ALLY,
  "an ally, any distance": MoveTarget.ALLY,
  "the user or an adjacent ally": MoveTarget.USER_OR_NEAR_ALLY,
  "the user and its allies": MoveTarget.USER_AND_ALLIES,
  "every Pokemon": MoveTarget.ALL,
  "the whole party": MoveTarget.PARTY,
  "the Pokemon that last hit the user": MoveTarget.ATTACKER,
  "the Curse aim": MoveTarget.CURSE,
};

// ---- once-per / nth-use memory -----------------------------------------------------------
// State is keyed by (pokemon.battleData, key) through a WeakMap, never in static fields.
const onceMemory = new WeakMap<object, Map<string, unknown>>();

function memoryOf(pokemon: Pokemon): Map<string, unknown> {
  let map = onceMemory.get(pokemon.battleData);
  if (map === undefined) {
    map = new Map();
    onceMemory.set(pokemon.battleData, map);
  }
  return map;
}

/** Writes now when no rule is collecting commits, otherwise when the rule actually applies. */
function deferMemoryWrite(frame: Frame, write: () => void): void {
  if (frame.simulated) {
    return;
  }
  if (frame.commits === undefined) {
    write();
  } else {
    frame.commits.push(write);
  }
}

/** Like deferMemoryWrite, but the carrier runs it right after the IF list, whatever its outcome. */
function deferCount(frame: Frame, write: () => void): void {
  if (frame.simulated) {
    return;
  }
  if (frame.counts === undefined) {
    write();
  } else {
    frame.counts.push(write);
  }
}

function scopeMarker(pokemon: Pokemon, scope: string): unknown {
  switch (scope) {
    case "battle":
      return "battle";
    case "wave":
      return globalScene.currentBattle?.waveIndex ?? -1;
    case "turn":
      return `${globalScene.currentBattle?.waveIndex ?? -1}:${globalScene.currentBattle?.turn ?? -1}`;
    case "entry":
    case "switch":
      return pokemon.tempSummonData;
    default:
      return scope;
  }
}

/** The Pokemon an HP atom reads: one Pokemon, or every opponent for "any foe" (the atom is then true when any matches). */
function hpTargets(frame: Frame, who: string): Pokemon[] {
  if (who === "any-foe") {
    // The original Opportunist closure wrapped the whole read in try/catch and answered false on any error.
    try {
      return frame.holder.getOpponents();
    } catch {
      return [];
    }
  }
  const target = holderLikeOf(frame, who);
  return target === undefined ? [] : [target];
}

/** "RAIN, HEAVY_RAIN" -> ["RAIN", "HEAVY_RAIN"]; an empty text is an empty list. */
function listOf(text: string): string[] {
  return text
    .split(",")
    .map(part => part.trim())
    .filter(part => part.length > 0);
}

function enumList<T extends Record<string, string | number>>(table: T, text: string, what: string): T[keyof T][] {
  return listOf(text).map(name => enumValue(table, name, what));
}

const FACTORIES: Readonly<Record<string, Factory>> = {
  // HP
  "hp.full": p => frame => holderLikeOf(frame, String(p.who))?.isFullHp() ?? false,
  "hp.at-most": p => frame =>
    hpTargets(frame, String(p.who)).some(target =>
      hpAtMost(target.hp, target.getMaxHp(), Number(p.pct), p.rounding as HpRounding),
    ),
  "hp.at-least": p => frame =>
    hpTargets(frame, String(p.who)).some(target =>
      hpAtLeast(target.hp, target.getMaxHp(), Number(p.pct), p.rounding as HpRounding),
    ),
  "hp.between": p => frame => {
    const rounding = p.rounding as HpRounding;
    return hpTargets(frame, String(p.who)).some(
      target =>
        hpAtLeast(target.hp, target.getMaxHp(), Number(p.minPct), rounding)
        && hpAtMost(target.hp, target.getMaxHp(), Number(p.maxPct), rounding),
    );
  },
  "hp.crossed-below": p => frame => {
    const target = holderLikeOf(frame, String(p.who));
    return (
      target !== undefined
      && frame.damage !== undefined
      && crossedBelow(target, frame.damage, Number(p.ratio), p.rounding as HpRounding)
    );
  },

  // Move
  "move.type": p => {
    // The canonical constant, so a typed player name ("Fire") matches like FIRE does.
    const type = PokemonType[enumValue(PokemonType, String(p.type), "type")] as keyof typeof PokemonType;
    return frame => {
      if (frame.move === undefined || frame.moveUser === undefined) {
        return false;
      }
      return p.effective === false
        ? frame.move.type === PokemonType[type]
        : matchesAbilityStudioMoveFilter(frame.moveUser, frame.move, { type: type as never });
    };
  },
  "move.category": p => frame =>
    frame.move !== undefined
    && frame.moveUser !== undefined
    && matchesAbilityStudioMoveFilter(frame.moveUser, frame.move, { category: String(p.category) as never }),
  "move.flag": p => {
    const flag = enumValue(MoveFlags, String(p.flag), "move property") as MoveFlags;
    return frame =>
      frame.move !== undefined
      && frame.moveUser !== undefined
      && frame.move.doesFlagEffectApply({
        flag,
        user: frame.moveUser,
        target: frame.moveUser === frame.holder ? frame.other : frame.holder,
      });
  },
  "move.power": p => frame => frame.move !== undefined && compare(frame.move.power, p.cmp as CompareOp, Number(p.n)),
  "move.damaging": () => frame =>
    frame.move !== undefined
    && frame.moveUser !== undefined
    && matchesAbilityStudioMoveFilter(frame.moveUser, frame.move, { damaging: true }),
  "move.target-kind": p => {
    const targets = TARGET_KINDS[String(p.kind)];
    return frame => frame.move !== undefined && (targets ?? []).includes(frame.move.moveTarget);
  },
  "move.aimed-at": p => {
    const target = EXACT_TARGETS[String(p.target)];
    if (target === undefined) {
      throw new Error(`"${String(p.target)}" is not a way a move can be aimed`);
    }
    return frame => frame.move !== undefined && frame.move.moveTarget === target;
  },
  "move.priority": p => frame =>
    frame.move !== undefined && compare(frame.move.priority, p.cmp as CompareOp, Number(p.n)),
  "move.multi-hit": () => frame => frame.hits !== undefined && frame.hits.count > 1,
  "move.hit-index": p => frame =>
    frame.hits !== undefined && compare(frame.hits.index, p.cmp as CompareOp, Number(p.n)),
  "move.last-hit": () => frame => frame.hits !== undefined && frame.hits.index >= frame.hits.count,
  "move.effectiveness": p => frame => {
    if (frame.move === undefined || frame.moveUser === undefined) {
      return false;
    }
    const defender = frame.moveUser === frame.holder ? frame.other : frame.holder;
    return (
      defender !== undefined
      && compare(defender.getMoveEffectiveness(frame.moveUser, frame.move), p.cmp as CompareOp, Number(p.n))
    );
  },
  "move.inherent-flag": p => {
    const flag = enumValue(MoveFlags, String(p.flag), "move property") as MoveFlags;
    return frame => frame.move?.hasFlag(flag) ?? false;
  },
  "move.drains": () => frame => frame.move?.hasAttr("HitHealAttr") ?? false,
  "hit.landed-damage": () => frame => frame.hitResult !== undefined && DAMAGING_HIT_RESULTS.has(frame.hitResult),
  "hit.critical": p => frame => !!holderLikeOf(frame, String(p.who))?.turnData?.attacksReceived?.[0]?.critical,
  "move.has-effect-chance": () => frame => frame.move !== undefined && frame.move.chance >= 0,
  "move.is-move": p => {
    const id = moveIdOf(String(p.moveId));
    return frame => frame.move !== undefined && frame.move.id === id;
  },

  // Field
  "field.weather": p => {
    const weather = enumValue(WeatherType, String(p.weather), "weather");
    return () => globalScene.arena.weatherType === weather;
  },
  "field.terrain": p => {
    const terrain = enumValue(TerrainType, String(p.terrain), "terrain");
    return () => globalScene.arena.terrainType === terrain;
  },
  "field.arena-tag": p => {
    const tag = enumValue(ArenaTagType, String(p.tag), "field effect") as ArenaTagType;
    return frame => globalScene.arena.getTagOnSide(tag, sideOf(frame.holder, String(p.side))) !== undefined;
  },
  "field.anyone-asleep": () => frame =>
    globalScene
      .getField(true)
      .some(p => p.status?.effect === StatusEffect.SLEEP || (p === frame.holder && isComatoseLike(p))),
  "field.gravity": () => () => globalScene.arena.hasActiveGravity(),
  "field.trick-room": () => () => globalScene.arena.getTag(ArenaTagType.TRICK_ROOM) !== undefined,

  // Status and tags
  "status.has": p => {
    const status = String(p.status);
    return frame => {
      const target = holderLikeOf(frame, String(p.who));
      if (target === undefined) {
        return false;
      }
      if (status === "ANY") {
        return target.status != null;
      }
      if (status === "NONE") {
        return target.status == null;
      }
      return target.status?.effect === resolveStatusEffect(status);
    };
  },
  "status.confused": p => frame => {
    const target = holderLikeOf(frame, String(p.who));
    return target !== undefined && target.getTag(BattlerTagType.CONFUSED) !== undefined;
  },
  "tag.has": p => {
    const tag = battlerTagOf(String(p.tag));
    return frame => {
      const target = holderLikeOf(frame, String(p.who));
      return target !== undefined && target.getTag(tag) !== undefined;
    };
  },

  "tag.trapped": p => frame => {
    const target = holderLikeOf(frame, String(p.who));
    return target !== undefined && !!target.getTag(TrappedTag);
  },

  // Stat stages
  "stage.compare": p => {
    const stats = p.stat === "ANY" ? STATS_ALL : [String(p.stat)];
    return frame => {
      const target = holderLikeOf(frame, String(p.who));
      return (
        target !== undefined
        && stats.some(name =>
          compare(target.getStatStage(STAT_BY_NAME[name] as never), p.cmp as CompareOp, Number(p.n)),
        )
      );
    };
  },
  "stage.just-changed": p => frame => {
    if (frame.stat === undefined || frame.stages === undefined) {
      return false;
    }
    switch (p.direction) {
      case "raised":
        return frame.stages > 0;
      case "lowered":
        return frame.stages < 0;
      default:
        return frame.stages !== 0;
    }
  },

  // Time and memory
  "time.first-turn": () => frame => frame.holder.tempSummonData.waveTurnCount === 1,
  "time.turn-count": p => frame => compare(frame.holder.tempSummonData.turnCount, p.cmp as CompareOp, Number(p.n)),
  "time.last-move": p => {
    const id = moveIdOf(String(p.moveId));
    return frame => holderLikeOf(frame, String(p.who))?.getLastXMoves()[0]?.move === id;
  },
  "time.last-move-flag": p => {
    const flag = enumValue(MoveFlags, String(p.flag), "move property") as MoveFlags;
    return frame => {
      const last = holderLikeOf(frame, String(p.who))?.getLastXMoves(1)[0];
      return last !== undefined && allMoves[last.move]?.hasFlag(flag) === true;
    };
  },
  "time.once-per": p => {
    const scope = String(p.scope);
    // The wave scope is the per-wave memory the ER archetypes already use (pokemon.waveData.entryEffectsFired, a
    // plain Set of keys that is reset every wave), so a class that keeps its own once-per-wave flag there and its
    // library form read and write the same memory. Every other scope lives in the (battleData, key) WeakMap.
    if (scope === "wave") {
      const waveKey = String(p.key);
      return frame => {
        const fired = frame.holder.waveData.entryEffectsFired;
        if (fired.has(waveKey)) {
          return false;
        }
        deferMemoryWrite(frame, () => fired.add(waveKey));
        return true;
      };
    }
    const key = `once:${scope}:${String(p.key)}`;
    return frame => {
      const memory = memoryOf(frame.holder);
      const marker = scopeMarker(frame.holder, scope);
      if (memory.get(key) === marker) {
        return false;
      }
      deferMemoryWrite(frame, () => memory.set(key, marker));
      return true;
    };
  },
  "time.once-per-unused": p => {
    const scope = String(p.scope);
    // Read only: the same memory as time.once-per, without ever spending it.
    if (scope === "wave") {
      const waveKey = String(p.key);
      return frame => !frame.holder.waveData.entryEffectsFired.has(waveKey);
    }
    const key = `once:${scope}:${String(p.key)}`;
    return frame => memoryOf(frame.holder).get(key) !== scopeMarker(frame.holder, scope);
  },
  "time.acted": p => frame => holderLikeOf(frame, String(p.who))?.turnData?.acted ?? false,
  "time.nth-use": p => {
    const key = `nth:${String(p.key)}`;
    return frame => {
      const memory = memoryOf(frame.holder);
      const next = ((memory.get(key) as number | undefined) ?? 0) + 1;
      // The count advances on every occasion evaluation reaches this atom (the carrier runs counts after the list); simulated calls never write.
      deferCount(frame, () => memory.set(key, next));
      return next === Number(p.n);
    };
  },

  // Items
  "item.holds": p => frame => {
    const target = holderLikeOf(frame, String(p.who));
    if (target === undefined) {
      return false;
    }
    const items = target.getHeldItems();
    return p.kind === "berry" ? items.some(item => item instanceof BerryModifier) : items.length > 0;
  },
  "item.none": p => frame => holderLikeOf(frame, String(p.who))?.getHeldItems().length === 0,
  "item.lost": p => frame => {
    const data = holderLikeOf(frame, String(p.who))?.battleData;
    return data !== undefined && (data.lostItems.length > 0 || data.berriesEaten.length > 0);
  },

  // Party and side
  "side.is": p => frame => {
    const other = frame.other;
    if (other === undefined) {
      return false;
    }
    switch (p.kind) {
      case "self":
        return other === frame.holder;
      case "ally":
        return other !== frame.holder && other.isPlayer() === frame.holder.isPlayer();
      default:
        return other.isPlayer() !== frame.holder.isPlayer();
    }
  },
  "side.is-player": p => frame => holderLikeOf(frame, String(p.who))?.isPlayer() ?? false,
  "party.ally-exists": () => frame => frame.holder.getAlly() !== undefined,
  "party.ally-ability": p => {
    const ability = abilityIdOf(String(p.ability));
    if (p.current === true) {
      return frame => frame.holder.getAlly()?.getAbility().id === ability;
    }
    return frame => frame.holder.getAlly()?.hasAbility(ability) ?? false;
  },
  "party.count": p => frame =>
    compare(partyOf(frame.holder).filter(member => !member.isFainted()).length, p.cmp as CompareOp, Number(p.n)),
  "party.fainted-count": p => frame =>
    compare(partyOf(frame.holder).filter(member => member.isFainted()).length, p.cmp as CompareOp, Number(p.n)),
  "party.last-pokemon": () => frame => partyOf(frame.holder).filter(member => !member.isFainted()).length === 1,
  "party.doubles": () => () => globalScene.currentBattle?.double === true,

  // Type and ability
  "mon.has-type": p => {
    const type = enumValue(PokemonType, String(p.type), "type") as PokemonType;
    if (p.originalIfStellar === true) {
      return frame => holderLikeOf(frame, String(p.who))?.isOfType(type, true, true) ?? false;
    }
    return frame => holderLikeOf(frame, String(p.who))?.isOfType(type) ?? false;
  },
  "mon.opposite-gender": () => frame => {
    const { holder, other } = frame;
    return (
      other !== undefined
      && holder.gender !== Gender.GENDERLESS
      && other.gender !== Gender.GENDERLESS
      && holder.gender !== other.gender
    );
  },
  "mon.grounded": p => frame => holderLikeOf(frame, String(p.who))?.isGrounded() ?? false,
  "mon.has-ability": p => {
    const ability = abilityIdOf(String(p.ability));
    if (p.current === true) {
      return frame => holderLikeOf(frame, String(p.who))?.getAbility().id === ability;
    }
    return frame => holderLikeOf(frame, String(p.who))?.hasAbility(ability) ?? false;
  },
  "mon.protected-from-effects": p => frame =>
    holderLikeOf(frame, String(p.who))?.hasAbilityWithAttr("IgnoreMoveEffectsAbAttr") ?? false,
  "mon.switching-out": p => frame => {
    const target = holderLikeOf(frame, String(p.who));
    return target !== undefined && ConditionalDamageAbAttr.isTargetMidVoluntarySwitch(target);
  },
  "mon.ability-ignorable": () => frame => frame.holder.getAbility().ignorable,
  "mon.in-form": p => frame => holderLikeOf(frame, String(p.who))?.getFormKey() === String(p.key),
  "mon.in-form-number": p => frame => holderLikeOf(frame, String(p.who))?.formIndex === Number(p.formIndex),
  "mon.can-change-form": p => frame => {
    const target = holderLikeOf(frame, String(p.who));
    if (target === undefined) {
      return false;
    }
    // Both edges must be registered, otherwise the form change is a silent no-op (spec 3.4).
    const edges =
      (pokemonFormChanges as Record<number, readonly { preFormKey: string; formKey: string; trigger: unknown }[]>)[
        target.species.speciesId
      ] ?? [];
    const manual = edges.filter(edge => edge.trigger instanceof SpeciesFormChangeManualTrigger);
    return (
      manual.some(edge => edge.formKey === String(p.key)) && manual.some(edge => edge.preFormKey === String(p.key))
    );
  },

  // ---- Librarian pass (B19): atoms requested by the batch agents -------------------------------

  // Hits and damage
  "hit.dealt-damage": () => frame => frame.damage !== undefined && frame.damage > 0,
  "hit.would-knock-out": p => frame => {
    const target = holderLikeOf(frame, String(p.who));
    if (target === undefined || frame.damage === undefined) {
      return false;
    }
    // Written the way the classes write it, so a NaN damage answers the same (the 1 max HP form is the negated or).
    return p.ignoreOneHpMax === true
      ? !(target.getMaxHp() <= 1 || frame.damage < target.hp)
      : frame.damage >= target.hp;
  },
  "hit.first-strike": p => frame => {
    const mover = holderLikeOf(frame, String(p.who));
    return mover !== undefined && mover.turnData.hitCount === mover.turnData.hitsLeft;
  },

  // Moves
  "move.is-attack-move": () => frame => frame.move?.is("AttackMove") ?? false,
  "move.targets-whole-side": () => frame =>
    frame.move !== undefined
    && [MoveTarget.BOTH_SIDES, MoveTarget.ENEMY_SIDE, MoveTarget.USER_SIDE].includes(frame.move.moveTarget),
  // The attacker is the move user where the moment names one, else the other Pokemon (calc.move-immunity, where
  // FieldPriorityMoveImmunityAbAttr.gate asks `move.getPriority(attacker)`). The atom requires `other`, so it can never sit
  // on calc.priority, where getPriority would dispatch the same rule again.
  "move.effective-priority": p => frame => {
    const attacker = frame.moveUser ?? frame.other;
    return (
      frame.move !== undefined
      && attacker !== undefined
      && compare(frame.move.getPriority(attacker), p.cmp as CompareOp, Number(p.n))
    );
  },
  "move.has-flinch-effect": () => frame => frame.move?.hasAttr("FlinchAttr") ?? false,
  "move.hits-substitute": () => frame => {
    if (frame.move === undefined || frame.moveUser === undefined) {
      return false;
    }
    const defender = frame.moveUser === frame.holder ? frame.other : frame.holder;
    return defender !== undefined && frame.move.hitsSubstitute(frame.moveUser, defender);
  },
  "move.type-chart-effectiveness": p => frame => {
    if (frame.move === undefined || frame.moveUser === undefined) {
      return false;
    }
    const defender = frame.moveUser === frame.holder ? frame.other : frame.holder;
    return (
      defender !== undefined
      && compare(
        defender.getAttackTypeEffectiveness(frame.moveUser.getMoveType(frame.move), {
          source: frame.moveUser,
          move: frame.move,
        }),
        p.cmp as CompareOp,
        Number(p.n),
      )
    );
  },
  "move.type-multiplier": p => frame =>
    frame.typeMultiplier !== undefined && compare(frame.typeMultiplier, p.cmp as CompareOp, Number(p.n)),
  "move.inflicts-status": p => {
    const effect = enumValue(StatusEffect, String(p.status), "status");
    return frame =>
      frame.move !== undefined
      && (frame.move.getAttrs("StatusEffectAttr").some(attr => attr.effect === effect)
        || (effect === StatusEffect.FREEZE
          && frame.move.getAttrs("AddBattlerTagAttr").some(attr => attr.tagType === BattlerTagType.ER_FROSTBITE)));
  },
  "move.ability-can-change-type": () => frame =>
    frame.move !== undefined && !noAbilityTypeOverrideMoves.has(frame.move.id),
  "mon.is-first-ally": () => frame => frame.other !== undefined && frame.holder.getAlly() === frame.other,

  // Field
  "field.weather-in-effect": p => {
    const weathers = enumList(WeatherType, String(p.weathers), "weather") as WeatherType[];
    if (p.reapAndSow === true) {
      // Exactly the game's own helper, Reap and Sow rule included.
      const condition = getWeatherCondition(...weathers);
      return frame => condition(frame.holder);
    }
    return () => {
      const weather = globalScene.arena.weather;
      return !!weather && !weather.isEffectSuppressed() && weathers.includes(weather.weatherType);
    };
  },
  "field.weather-lasting": () => () => globalScene.arena.weather?.isImmutable() ?? false,
  "field.weather-fog": () => () => isFogWeather(globalScene.arena.weather?.weatherType),
  "field.terrain-unhidden": p => {
    const terrains = enumList(TerrainType, String(p.terrains), "terrain") as TerrainType[];
    return () => {
      const terrain = globalScene.arena.terrain?.terrainType;
      return !!terrain && terrains.includes(terrain);
    };
  },
  "field.terrain-just-set": p => {
    const terrains = enumList(TerrainType, String(p.terrains), "terrain") as TerrainType[];
    // `find` then `!!`, as the class writes it: a listed NONE (0) is found but falsy, so it never counts.
    return frame => !!terrains.find(terrain => terrain === frame.terrain);
  },

  // Status and battle effects
  "status.has-any": p => {
    const statuses = enumList(StatusEffect, String(p.statuses), "status") as StatusEffect[];
    return frame => {
      const status = holderLikeOf(frame, String(p.who))?.status;
      return status != null && (statuses.length === 0 || statuses.includes(status.effect));
    };
  },
  "tag.has-any": p => {
    const tags = listOf(String(p.tags)).map(battlerTagOf);
    return frame => {
      const target = holderLikeOf(frame, String(p.who));
      return target !== undefined && tags.some(tag => !!target.getTag(tag));
    };
  },
  "status.just-set": p => {
    const statuses = enumList(StatusEffect, String(p.statuses), "status") as StatusEffect[];
    return frame => frame.status !== undefined && statuses.includes(frame.status);
  },

  // Pokemon and party
  "mon.fainted": p => frame => holderLikeOf(frame, String(p.who))?.isFainted() ?? false,
  "mon.level": p => frame => {
    const target = holderLikeOf(frame, String(p.who));
    return target !== undefined && compare(target.level, p.cmp as CompareOp, Number(p.n));
  },
  "mon.form-number": p => frame => {
    const target = holderLikeOf(frame, String(p.who));
    return target !== undefined && compare(target.formIndex, p.cmp as CompareOp, Number(p.n));
  },
  "mon.terastallized": p => frame => !!holderLikeOf(frame, String(p.who))?.isTerastallized,
  "party.ally-active": () => frame => !!frame.holder.getAlly()?.isActive(true),
  "party.multi-battle": () => () => (globalScene.currentBattle?.getBattlerCount() ?? 1) > 1,
  "party.bench-count": p => frame =>
    compare(
      partyOf(frame.holder).filter(member => !member.isFainted() && !member.isOnField()).length,
      p.cmp as CompareOp,
      Number(p.n),
    ),

  // Time and memory (read only; the writes belong to the class or to time.once-per)
  "time.turn-count-multiple": p => frame => {
    const turn = frame.holder.tempSummonData?.turnCount ?? 0;
    return turn > 0 && turn % Number(p.n) === 0;
  },
  "time.switched-in-this-turn": p => frame => !!holderLikeOf(frame, String(p.who))?.turnData?.switchedInThisTurn,
  "time.failed-run-away": p => frame => !!holderLikeOf(frame, String(p.who))?.turnData?.failedRunAway,
  "time.last-move-result": p => {
    const want = enumValue(MoveResult, String(p.result), "move result");
    return frame => {
      const result = holderLikeOf(frame, String(p.who))?.getLastXMoves(1)[0]?.result;
      return p.negate === true ? result !== want : result === want;
    };
  },
  "time.last-move-was-follow-up": p => frame =>
    holderLikeOf(frame, String(p.who))?.getLastXMoves(1)[0]?.useMode === MoveUseMode.INDIRECT,
  "time.marker-set": p => {
    const scope = String(p.scope);
    const key = String(p.key);
    const prefix = p.match === "prefix";
    return frame => {
      const target = holderLikeOf(frame, String(p.who));
      const data =
        scope === "battle" ? target?.battleData : scope === "switch-in" ? target?.summonData : target?.turnData;
      const markers = data?.erAbilityProvenance ?? [];
      return prefix ? markers.some(marker => marker.startsWith(key)) : markers.includes(key);
    };
  },

  // ---- Library completion pass, wave A ------------------------------------------------------------
  // getMoveType runs the holder's type-changing abilities, which on calc.move-type is this very rule: latched.
  "move.type-is-mine": p => frame => {
    const move = frame.move;
    if (move === undefined) {
      return false;
    }
    return latched(TYPE_IS_MINE_LATCH, frame.holder, () => {
      const moveType = frame.holder.getMoveType(move);
      return frame.holder.getTypes(p.includeTera === true, false).includes(moveType);
    });
  },
  "stat.is": p => {
    const stats = enumList(Stat, String(p.stats), "stat") as number[];
    return frame => frame.stat !== undefined && stats.includes(frame.stat);
  },
  "stat.is-highest": p => {
    const stats = enumList(Stat, String(p.stats), "stat") as number[];
    if (stats.length === 0) {
      throw new Error("name at least one stat to compare");
    }
    const who = String(p.who);
    return frame => {
      const pokemon = holderLikeOf(frame, who);
      return pokemon !== undefined && frame.stat !== undefined && frame.stat === highestStat(pokemon, stats);
    };
  },
  "mon.tera-type": p => {
    const type = enumValue(PokemonType, String(p.type), "type") as PokemonType;
    return frame => holderLikeOf(frame, String(p.who))?.getTeraType() === type;
  },
  "mon.species": p => {
    const species = speciesIdOf(String(p.species));
    return frame => holderLikeOf(frame, String(p.who))?.hasSpecies(species) ?? false;
  },
  "move.type-counts-as": p => {
    const type = enumValue(PokemonType, String(p.type), "type") as PokemonType;
    return frame => {
      const move = frame.move;
      if (move === undefined) {
        return false;
      }
      // The whole set first, then the lookup, as the class builds it (every active ability attr is asked).
      const triggeredTypes = new Set<PokemonType>([move.type]);
      for (const attr of frame.holder.getAllActiveAbilityAttrs()) {
        if ("getTriggeredMoveTypes" in attr && typeof attr.getTriggeredMoveTypes === "function") {
          for (const triggered of attr.getTriggeredMoveTypes(move)) {
            triggeredTypes.add(triggered);
          }
        }
      }
      return triggeredTypes.has(type);
    };
  },
  "status.asleep-or-comatose": p => frame => {
    const target = holderLikeOf(frame, String(p.who));
    return target !== undefined && (target.status?.effect === StatusEffect.SLEEP || isComatoseLike(target));
  },
  "move.accuracy": p => frame =>
    frame.move !== undefined
    && frame.move.accuracy >= 0
    && compare(frame.move.accuracy, p.cmp as CompareOp, Number(p.n)),
  "time.hits-taken": p => frame => {
    const target = holderLikeOf(frame, String(p.who));
    return target !== undefined && compare(target.battleData.hitCount, p.cmp as CompareOp, Number(p.n));
  },
  "time.last-move-type": p => {
    const type = enumValue(PokemonType, String(p.type), "type") as PokemonType;
    return frame => {
      const last = holderLikeOf(frame, String(p.who))?.getLastXMoves(1)[0];
      return last !== undefined && allMoves[last.move]?.type === type;
    };
  },
  "move.sets-weather": () => frame => frame.move?.hasAttr("WeatherChangeAttr") ?? false,
  "move.spread": () => frame => frame.move?.isMultiTarget() ?? false,
  // The source asks for the attacker (`pokemon` of AddSecondStrikeAbAttr, the move user of calc.hit-count) and its
  // opponent; read from the move user's side so a defender-side trigger answers for the attacker, not the holder.
  "move.can-be-multi-strike-enhanced": () => frame => {
    if (frame.move === undefined || frame.moveUser === undefined) {
      return false;
    }
    const target = frame.moveUser === frame.holder ? frame.other : frame.holder;
    return frame.move.canBeMultiStrikeEnhanced(frame.moveUser, true, target ?? null);
  },
  "time.acted-before": p => frame => {
    const { holder, other } = frame;
    if (other === undefined) {
      return false;
    }
    return p.order === "other-first" ? pokemonActedBefore(other, holder) : pokemonActedBefore(holder, other);
  },
  // getEffectiveStat runs the stat abilities of the foes and of the field, which on a stat trigger can be this very
  // rule (or the same rule on the foe, which reads my stats back): latched per holder.
  "foe.average-defense-not-higher": () => frame =>
    latched(AVERAGE_DEFENSE_LATCH, frame.holder, () => {
      let def = 0;
      let spDef = 0;
      let count = 0;
      for (const opponent of frame.holder.getAdjacentOpponents()) {
        if (!opponent) {
          continue;
        }
        count++;
        def += opponent.getEffectiveStat(Stat.DEF);
        spDef += opponent.getEffectiveStat(Stat.SPDEF);
      }
      if (count === 0) {
        return false;
      }
      def = Math.round(def / count);
      spDef = Math.round(spDef / count);
      return def > 0 && spDef > 0 && def <= spDef;
    }),
  "field.aura-on-field": p => {
    const aura = String(p.aura);
    const dark = aura !== "fairy";
    const fairy = aura !== "dark";
    return () =>
      globalScene
        .getField(true)
        .some(
          pokemon =>
            (dark && abilityQuery(pokemon, ENGINE_QUERY.DARK_AURA_FIELD))
            || (fairy && abilityQuery(pokemon, ENGINE_QUERY.FAIRY_AURA_FIELD)),
        );
  },
  "move.chosen-is-damaging": () => frame => {
    const turnCommand = globalScene.currentBattle.turnCommands[frame.holder.getBattlerIndex()];
    const move = turnCommand?.move?.move ? allMoves[turnCommand.move.move] : null;
    return move?.category === MoveCategory.PHYSICAL || move?.category === MoveCategory.SPECIAL;
  },
  "party.any-ally-active": () => frame => frame.holder.getAllies().find(ally => ally?.isActive(true)) !== undefined,
  "party.active-ally-chose-damaging-move": () => frame => {
    const ally = frame.holder.getAllies().find(member => member?.isActive(true));
    if (ally === undefined) {
      return false;
    }
    const cmd = globalScene.currentBattle?.turnCommands?.[ally.getBattlerIndex()];
    if (!cmd || cmd.command !== Command.FIGHT || cmd.move?.move === undefined) {
      return false;
    }
    const category = allMoves[cmd.move.move]?.category;
    return category !== undefined && category !== MoveCategory.STATUS;
  },
  "time.attacked-this-turn": p => frame => {
    const target = holderLikeOf(frame, String(p.who));
    if (target === undefined || !target.turnData.acted) {
      return false;
    }
    const last = target.getLastXMoves(1)[0];
    return last !== undefined && last.move !== MoveId.NONE && allMoves[last.move]?.category !== MoveCategory.STATUS;
  },
  "mon.charge-stacks": p => frame => {
    const target = holderLikeOf(frame, String(p.who));
    return target !== undefined && compare(getCharge(target), p.cmp as CompareOp, Number(p.n));
  },
  "mon.mega-evolved": p => frame => {
    const target = holderLikeOf(frame, String(p.who));
    return !!target && target.isMega();
  },
  "mon.gigantamax-form": p => frame => {
    const target = holderLikeOf(frame, String(p.who));
    return !!target && /gmax|gigantamax/i.test(target.getFormKey());
  },
  // Completion pass S3
  "hit.credited-knock-out": () => frame => {
    const lastAttack = frame.other?.turnData?.attacksReceived?.[0];
    return !!lastAttack && lastAttack.sourceId === frame.holder.id;
  },
  "time.previewing": () => frame => frame.simulated,
  "time.max-uses-per-wave": p => {
    const prefix = `${String(p.key)}#`;
    const max = Number(p.max);
    return frame => {
      let used = 0;
      for (const k of frame.holder.waveData.entryEffectsFired) {
        if (k.startsWith(prefix)) {
          used++;
        }
      }
      return used < max;
    };
  },

  // RNG: evaluated at its own position in the IF list, the only impure atom.
  "rng.chance": p => frame => {
    const pct = Number(p.pct);
    return frame.simulated || (p.alwaysRoll !== true && pct >= 100) || frame.holder.randBattleSeedInt(100) < pct;
  },
  // One draw from the global stream, always (even at 100), compared the way PostTurnRestoreBerryAbAttr compares it.
  "rng.chance-float": p => () => Number(p.pct) / 100 >= randSeedFloat(),

  // Escape hatches
  "escape.engine-guard": p => {
    const name = String(p.name);
    if (getGuard(name) === undefined) {
      throw new Error(`"${name}" is not a known safety rule`);
    }
    return frame => evaluateGuard(name, frame);
  },

  // Item & shared battle conditions
  "mon.not-fully-evolved": p => {
    const who = String(p.who);
    return frame => {
      const mon = holderLikeOf(frame, who);
      if (mon === undefined) {
        return false;
      }
      const speciesId = mon.getSpeciesForm?.(true)?.speciesId ?? mon.species.speciesId;
      return pokemonEvolutions[speciesId]?.length > 0;
    };
  },
  "stage.has-negative": p => {
    const who = String(p.who);
    return frame => {
      const mon = holderLikeOf(frame, who);
      if (mon === undefined) {
        return false;
      }
      return STATS_ALL.some(name => mon.getStatStage(STAT_BY_NAME[name] as never) < 0);
    };
  },
  "tag.has-mental": p => {
    const who = String(p.who);
    return frame => {
      const mon = holderLikeOf(frame, who);
      if (mon === undefined) {
        return false;
      }
      return MENTAL_TAGS.some(tag => mon.getTag(tag) !== undefined);
    };
  },
  "charge.compare": p => {
    const who = String(p.who);
    const cmp = p.cmp as CompareOp;
    const compareTo = String(p.compareTo ?? "number");
    const n = Number(p.n ?? 1);
    const slot = String(p.slot ?? "default").trim() || "default";
    return frame => {
      const mon = holderLikeOf(frame, who);
      if (mon === undefined) {
        return false;
      }
      const cur = getChargeCount(mon, slot);
      const rhs = compareTo === "max" ? getMaxChargeCount(mon, slot) : n;
      return compare(cur, cmp, rhs);
    };
  },
  "status.incoming": p => {
    const target = String(p.status ?? "ANY").toUpperCase();
    return frame => {
      const inc = frame.status;
      if (inc === undefined || inc === StatusEffect.NONE || inc === StatusEffect.FAINT) {
        return false;
      }
      if (target === "ANY") {
        return true;
      }
      const want = (StatusEffect as unknown as Record<string, StatusEffect | undefined>)[target];
      return want !== undefined && inc === want;
    };
  },
  "tag.incoming": p => {
    const raw = String(p.tags ?? "ANY_CC").trim();
    // Player words ("Any crowd control") read the same as the preset constants older items saved ("ANY_CC").
    const PRESET_WORDS: Readonly<Record<string, string>> = {
      ANY_CROWD_CONTROL: "ANY_CC",
      CROWD_CONTROL: "ANY_CC",
      ANY_MENTAL_EFFECT: "ANY_MENTAL",
      MENTAL_EFFECT: "ANY_MENTAL",
      ANY_AILMENT: "ANY_ER_AILMENT",
      AILMENT: "ANY_ER_AILMENT",
      ANY_EFFECT: "ANY",
    };
    const tokens = raw
      .split(",")
      .map(t =>
        t
          .trim()
          .toUpperCase()
          .replace(/[\s-]+/g, "_"),
      )
      .map(t => PRESET_WORDS[t] ?? t)
      .filter(Boolean);
    const CC_TAGS = new Set<BattlerTagType>([
      BattlerTagType.FLINCHED,
      BattlerTagType.CONFUSED,
      BattlerTagType.INFATUATED,
      BattlerTagType.ENCORE,
      BattlerTagType.TAUNT,
      BattlerTagType.DISABLED,
      BattlerTagType.TORMENT,
      BattlerTagType.ER_FROSTBITE,
      BattlerTagType.ER_BLEED,
      BattlerTagType.ER_FEAR,
    ]);
    const ER_AILMENT_TAGS = new Set<BattlerTagType>([
      BattlerTagType.ER_FROSTBITE,
      BattlerTagType.ER_BLEED,
      BattlerTagType.ER_FEAR,
    ]);
    const MENTAL_SET = new Set<BattlerTagType>(MENTAL_TAGS);
    return frame => {
      const tag = frame.tag;
      if (!tag) {
        return false;
      }
      const tt = tag.tagType;
      for (const tok of tokens) {
        if (tok === "ANY") {
          return true;
        }
        if (tok === "ANY_CC" || tok === "CC" || tok === "WARD_STONE") {
          if (CC_TAGS.has(tt)) {
            return true;
          }
          continue;
        }
        if (tok === "ANY_MENTAL" || tok === "MENTAL") {
          if (MENTAL_SET.has(tt)) {
            return true;
          }
          continue;
        }
        if (tok === "ANY_ER_AILMENT" || tok === "ER_AILMENT") {
          if (ER_AILMENT_TAGS.has(tt)) {
            return true;
          }
          continue;
        }
        const direct = resolveBattlerTagType(tok);
        if (direct !== undefined && tt === direct) {
          return true;
        }
      }
      return false;
    };
  },

  // Item Studio relic forge
  "move.not-last-used": () => frame => {
    if (frame.move === undefined) {
      return false;
    }
    const last = frame.holder.getLastNonVirtualMove(true);
    return last !== undefined && last.move !== frame.move.id;
  },
  "move.is-last-used": () => frame =>
    frame.move !== undefined && frame.holder.getLastNonVirtualMove(true)?.move === frame.move.id,
  "hazard.is": p => {
    if (p.hazard === "ANY") {
      return frame => frame.hazard !== undefined;
    }
    const hazard = enumValue(ArenaTagType, String(p.hazard), "entry hazard") as ArenaTagType;
    return frame => frame.hazard === hazard;
  },
  "battle.entrant-ordinal": p => frame => compare(erRecordBattleEntrant(frame.holder), p.cmp as CompareOp, Number(p.n)),
  "battle.turn-multiple": p => {
    const every = Number(p.everyNTurns);
    return () => {
      const turn = globalScene.currentBattle?.turn ?? 0;
      return turn >= 1 && turn % every === 0;
    };
  },
  "run.no-faint-this-biome": () => frame => erSideFaintFreeThisBiome(frame.holder.isPlayer()),
  "party.slots-share-type": p => frame => sharedPartyType(frame.holder, Number(p.slotA), Number(p.slotB)) !== undefined,
  "move.matches-shared-type": p => frame => {
    if (frame.move === undefined || frame.moveUser === undefined) {
      return false;
    }
    const shared = sharedPartyType(frame.holder, Number(p.slotA), Number(p.slotB));
    return (
      shared !== undefined
      && matchesAbilityStudioMoveFilter(frame.moveUser, frame.move, {
        type: PokemonType[shared] as keyof typeof PokemonType as never,
      })
    );
  },
  "mon.party-slot": p => frame => partyOf(frame.holder).indexOf(frame.holder) + 1 === Number(p.slot),
};

/** The first type of the Pokemon in 1-based party slot `slotA` that the one in `slotB` also has (Twin Link's rule). */
function sharedPartyType(holder: Pokemon, slotA: number, slotB: number): PokemonType | undefined {
  const party = partyOf(holder);
  const first = party[slotA - 1];
  const second = party[slotB - 1];
  if (first === undefined || second === undefined) {
    return;
  }
  const secondTypes = second.getTypes(false, false, true);
  return first.getTypes(false, false, true).find(type => secondTypes.includes(type));
}

function resolveParams(def: ConditionDef, params: ParamValues | undefined): Resolved {
  return withParamDefaults(def.params, params) as Resolved;
}

export function compileConditionBlock(ref: BlockRef): Condition {
  const def = getCondition(ref.block);
  if (def === undefined) {
    throw new Error(`there is no condition called "${ref.block}"`);
  }
  const factory = FACTORIES[def.id];
  if (factory === undefined) {
    throw new Error(
      `the condition "${def.id}" cannot be built from settings; it only exists on already-bound abilities`,
    );
  }
  return factory(resolveParams(def, ref.params), def);
}

/** Compiles an IF tree once. The returned closure is what runs on every hit. */
export function compileCondition(node: ConditionNode): Condition {
  if (isGroupNot(node)) {
    const inner = compileCondition(node.not);
    return frame => !inner(frame);
  }
  if (isGroupAll(node)) {
    const all = node.all.map(compileCondition);
    return frame => all.every(condition => condition(frame));
  }
  if (isGroupAny(node)) {
    const any = node.any.map(compileCondition);
    return frame => any.some(condition => condition(frame));
  }
  return compileConditionBlock(node);
}

/** Compiles an implicit-AND list in order (order matters for the one RNG atom). */
export function compileConditionList(nodes: readonly ConditionNode[]): Condition {
  const compiled = nodes.map(compileCondition);
  return frame => {
    for (const condition of compiled) {
      if (!condition(frame)) {
        return false;
      }
    }
    return true;
  };
}

/** The ids that have a game-side implementation (a test keeps this equal to the pure registry). */
export function implementedConditionIds(): string[] {
  return Object.keys(FACTORIES).sort();
}

// ---- Adapters from engine signatures to the frame -----------------------------------------

/** AbAttrCondition: (pokemon) => boolean. */
export function asHolderCondition(condition: Condition): (pokemon: Pokemon) => boolean {
  return pokemon => condition({ holder: pokemon, simulated: true });
}

/** PokemonAttackCondition: (user, target, move) => boolean. */
export function asAttackCondition(
  condition: Condition,
): (user: Pokemon, target: Pokemon | null, move: Frame["move"]) => boolean {
  return (user, target, move) =>
    condition({ holder: user, other: target ?? undefined, move, moveUser: user, simulated: true });
}

/** PokemonDefendCondition: (target, user, move) => boolean. */
export function asDefendCondition(
  condition: Condition,
): (target: Pokemon, user: Pokemon, move: Frame["move"]) => boolean {
  return (target, user, move) => condition({ holder: target, other: user, move, moveUser: user, simulated: true });
}

/**
 * A form function `(pokemon) => formIndex` whose only consumers test `formFunc(p) !== p.formIndex`
 * (PostBattleInitFormChange, PostSummonFormChange, PostVictoryFormChange; apply never reads the number).
 * The condition answers "the form changes now": true yields -1 (never a real form index), false yields
 * the current form index, so the consumers' inequality is exactly the condition.
 */
export function asFormGate(condition: Condition): (pokemon: Pokemon) => number {
  return pokemon => (condition({ holder: pokemon, simulated: true }) ? -1 : pokemon.formIndex);
}

/** PokemonStatStageChangeCondition: (target, stats, stages) => boolean; the frame reads the first stat. */
export function asStatChangeCondition(
  condition: Condition,
): (target: Pokemon, stats: readonly number[], stages: number) => boolean {
  return (target, stats, stages) => condition({ holder: target, stat: stats[0], stages, simulated: true });
}

/** `(pokemon, move) => boolean` of the move-bypass classes: the holder is the move's user. */
export function asHolderMoveCondition(condition: Condition): (pokemon: Pokemon, move: Frame["move"]) => boolean {
  return (pokemon, move) => condition({ holder: pokemon, move, moveUser: pokemon, simulated: true });
}

/**
 * A library IF tree installed as the Tier B `gate` slot (decl condition ctx "params"). The gate receives
 * the engine parameter object of the WHEN, exactly like `canApply`, and builds the frame the way the
 * composition carrier does (so the effective-damage rewrite of after-taking-damage applies here too).
 *
 * It follows the carrier's evaluation protocol: atoms answer their real value in order, nth-use counts
 * are written right after the list, and once-per memory writes WAIT in `commit`, which `buildAttr`
 * runs when `apply` runs. The pending writes are keyed by the holder, so a `prepare` step that hands the
 * gate a different parameter object than the engine's does not lose them.
 */
export interface ParamsGate {
  readonly gate: (params: object) => boolean;
  readonly commit: (params: object) => void;
}

export function asParamsGate(whenId: string, condition: Condition): ParamsGate {
  const pending = new WeakMap<object, (() => void)[]>();
  const holderOf = (params: object): object => (params as { pokemon: object }).pokemon;
  return {
    gate: params => {
      const frame = frameFromAttrParams(whenId, params);
      frame.commits = [];
      frame.counts = [];
      const passed = condition(frame);
      const { commits, counts } = frame;
      frame.commits = undefined;
      frame.counts = undefined;
      for (const count of counts ?? []) {
        count();
      }
      if (passed) {
        pending.set(holderOf(params), commits ?? []);
      } else {
        pending.delete(holderOf(params));
      }
      return passed;
    },
    commit: params => {
      const key = holderOf(params);
      for (const write of pending.get(key) ?? []) {
        write();
      }
      pending.delete(key);
    },
  };
}
