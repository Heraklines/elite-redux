/*
 * SPDX-FileCopyrightText: 2024-2026 Pagefault Games
 *
 * SPDX-License-Identifier: AGPL-3.0-only
 */

// =============================================================================
// Elite Redux — Living Sprite situational choreography helpers.
//
// Pure, deterministic-free (presentation-only) clip selection & priority rules
// for multi-clip "Living" Pokémon atlases (e.g. 64-clip Classic/Partner Eevee
// and future Eeveelutions).
//
// Strict guarantees:
//   - Zero gameplay/phase blocking: all clips play purely in parallel on the
//     sprite and never delay turn resolution, damage numbers, or menus.
//   - Strict backwards compatibility: every helper checks `hasAnim(key)` first
//     and is a complete no-op for vanilla or standard 4-clip atlases.
//   - Priority gating: ambient fidgets/weather quirks NEVER preempt combat,
//     reactions, or terminal clips (`faint`/`switch_out`), while higher-priority
//     combat events cleanly preempt an ambient fidget immediately.
// =============================================================================

import { getErActionAnimKey, moveCategoryToErSpriteClip } from "#data/elite-redux/er-sprite-anim";
import { MoveCategory } from "#enums/move-category";
import { StatusEffect } from "#enums/status-effect";
import { WeatherType } from "#enums/weather-type";

/** Priority tiers controlling whether a new situational clip may preempt an active one. */
export const enum ErSpriteAnimPriority {
  /** Ambient idle quirks, fidgets, weather reactions, menu-wait bored, UI pet. */
  AMBIENT = 0,
  /** Non-combat battle reactions (intro, berry munch, stat up/down, dodge, miss, victory, ally cheer, catch watch, revert, thaw). */
  REACTION = 1,
  /** Core combat actions (move attacks, physical/special hurt). */
  COMBAT = 2,
  /** High-drama survival beats (`endure_1hp` Focus Sash / Endure / Sturdy miracle). */
  HIGH_COMBAT = 3,
  /** Terminal clips (`faint`, `switch_out`) — never preempted until reset/revive. */
  TERMINAL = 4,
}

export interface ErLivingIdleContext {
  hpRatio: number;
  status: StatusEffect | null | undefined;
  confused: boolean;
  weather: WeatherType | null | undefined;
  facingBoss: boolean;
  inCommandMenu: boolean;
  menuIdleMs: number;
  highFriendship: boolean;
  isPlayer: boolean;
}

export const ER_ATTACK_CLIP_POOLS: Readonly<Record<MoveCategory, readonly string[]>> = {
  [MoveCategory.PHYSICAL]: [
    "physical",
    "physical_2",
    "physical_3",
    "physical_4",
    "physical_5",
    "physical_6",
    "physical_7",
  ],
  [MoveCategory.SPECIAL]: [
    "special",
    "special_2",
    "special_3",
    "special_4",
    "special_5",
  ],
  [MoveCategory.STATUS]: [
    "status",
    "status_2",
    "status_3",
    "status_4",
    "status_5",
  ],
};

export const ER_AMBIENT_IDLE_CLIPS: readonly string[] = [
  "idle_fidget",
  "idle_look_trainer",
  "idle_sit",
  "idle_prance",
  "idle_groom",
  "idle_ear_scratch",
  "idle_sniff",
  "idle_sneeze",
  "idle_tail_hug",
  "idle_ear_flop",
  "idle_roll_over",
  "idle_sparkle_chase",
  "idle_play_spar",
];

const ER_EXTRA_AMBIENT_CHECK_CLIPS: readonly string[] = [
  ...ER_AMBIENT_IDLE_CLIPS,
  "idle_bored",
  "boss_tense",
  "weather_rain",
  "weather_sun",
  "weather_snow",
  "weather_sand",
];

/** Map active arena weather to its ambient quirk clip name (if any). */
export function weatherTypeToErClip(weather: WeatherType | null | undefined): string | null {
  switch (weather) {
    case WeatherType.RAIN:
    case WeatherType.HEAVY_RAIN:
    case WeatherType.TEMPEST_STORM:
      return "weather_rain";
    case WeatherType.SUNNY:
    case WeatherType.HARSH_SUN:
      return "weather_sun";
    case WeatherType.SNOW:
    case WeatherType.HAIL:
    case WeatherType.SNOWY_WRATH:
      return "weather_snow";
    case WeatherType.SANDSTORM:
      return "weather_sand";
    default:
      return null;
  }
}

/**
 * Resolve the resting looping animation key for a Pokémon given its live status
 * and HP ratio. Falls back cleanly to `baseKey` (`idle`) when no matching
 * situational idle clip exists in the atlas.
 */
export function resolveErRestingIdleKey(
  ctx: Pick<ErLivingIdleContext, "hpRatio" | "status" | "confused">,
  baseKey: string,
  hasAnim: (key: string) => boolean,
): string {
  const candidates: string[] = [];
  switch (ctx.status) {
    case StatusEffect.SLEEP:
      candidates.push("sleep");
      break;
    case StatusEffect.FREEZE:
      candidates.push("frozen");
      break;
    case StatusEffect.PARALYSIS:
      candidates.push("paralyzed");
      break;
    case StatusEffect.BURN:
      candidates.push("burned");
      break;
    case StatusEffect.POISON:
    case StatusEffect.TOXIC:
      candidates.push("poisoned");
      break;
    default:
      break;
  }
  if (ctx.confused) {
    candidates.push("confused");
  }
  if (ctx.hpRatio > 0 && ctx.hpRatio <= 0.25) {
    candidates.push("low_hp");
  }
  for (const clip of candidates) {
    const key = getErActionAnimKey(baseKey, clip);
    if (hasAnim(key)) {
      return key;
    }
  }
  return baseKey;
}

/** Fast check: does `baseKey`'s atlas define any ambient living-idle clips? */
export function hasErAmbientIdleClips(baseKey: string, hasAnim: (key: string) => boolean): boolean {
  for (const clip of ER_EXTRA_AMBIENT_CHECK_CLIPS) {
    if (hasAnim(getErActionAnimKey(baseKey, clip))) {
      return true;
    }
  }
  return false;
}

/**
 * Pick a weighted contextual ambient idle/fidget clip when a Pokémon is healthy
 * and waiting peacefully on the field. Returns `null` if unhealthy or if the
 * atlas has no ambient clips.
 */
export function pickErAmbientIdleKey(
  ctx: ErLivingIdleContext,
  baseKey: string,
  lastClipKey: string | null,
  hasAnim: (key: string) => boolean,
  rng: () => number = Math.random,
): string | null {
  // Never play playful fidgets when afflicted by a status, confused, or at low HP
  if (
    ctx.hpRatio <= 0.25
    || ctx.confused
    || (ctx.status != null && ctx.status !== StatusEffect.NONE)
  ) {
    return null;
  }

  const weighted: Array<{ key: string; weight: number }> = [];
  const add = (clip: string, weight: number): void => {
    const key = getErActionAnimKey(baseKey, clip);
    if (!hasAnim(key)) {
      return;
    }
    const existing = weighted.find(e => e.key === key);
    if (existing) {
      existing.weight += weight;
    } else {
      weighted.push({ key, weight });
    }
  };

  for (const clip of ER_AMBIENT_IDLE_CLIPS) {
    // Only player Pokémon look back at their trainer!
    if (clip === "idle_look_trainer" && !ctx.isPlayer) {
      continue;
    }
    add(clip, 1);
  }

  const weatherClip = weatherTypeToErClip(ctx.weather);
  if (weatherClip) {
    add(weatherClip, 4);
  }

  if (ctx.facingBoss && ctx.isPlayer) {
    add("boss_tense", 3);
  }

  if (ctx.isPlayer && ctx.inCommandMenu && ctx.menuIdleMs >= 9000) {
    add("idle_bored", 3);
    add("idle_look_trainer", 4);
  }

  if (ctx.isPlayer && ctx.highFriendship) {
    add("idle_look_trainer", 2);
    add("idle_prance", 2);
  }

  if (weighted.length === 0) {
    return null;
  }

  // Avoid immediate back-to-back repeats when multiple clips are available
  const pool = weighted.length > 1 && lastClipKey ? weighted.filter(e => e.key !== lastClipKey) : weighted;
  const total = pool.reduce((acc, e) => acc + e.weight, 0);
  let roll = rng() * total;
  for (const entry of pool) {
    roll -= entry.weight;
    if (roll <= 0) {
      return entry.key;
    }
  }
  return pool[pool.length - 1].key;
}

/**
 * Pick an attack animation key for `playActionAnim`:
 *   1. Exact `move:<moveId>` override when present.
 *   2. Randomized non-repeating selection across all registered variants in
 *      `ER_ATTACK_CLIP_POOLS[category]` (`physical`, `physical_2`, ...).
 *   3. Exact fallback to the standard single category clip (`physical`/`special`/`status`).
 */
export function pickErAttackClipKey(
  baseKey: string,
  category: MoveCategory,
  moveId: number | undefined,
  lastClipKey: string | null,
  hasAnim: (key: string) => boolean,
  rng: () => number = Math.random,
): string | null {
  if (moveId != null) {
    const moveKey = getErActionAnimKey(baseKey, `move:${moveId}`);
    if (hasAnim(moveKey)) {
      return moveKey;
    }
  }

  const poolNames = ER_ATTACK_CLIP_POOLS[category] ?? [moveCategoryToErSpriteClip(category)];
  const available: string[] = [];
  for (const clip of poolNames) {
    const key = getErActionAnimKey(baseKey, clip);
    if (hasAnim(key)) {
      available.push(key);
    }
  }
  if (available.length === 0) {
    return null;
  }
  if (available.length === 1) {
    return available[0];
  }
  const filtered = lastClipKey ? available.filter(k => k !== lastClipKey) : available;
  const pickFrom = filtered.length > 0 ? filtered : available;
  const idx = Math.min(pickFrom.length - 1, Math.floor(rng() * pickFrom.length));
  return pickFrom[idx];
}

/**
 * Pick a category-appropriate hurt animation key (`hurt_physical` vs `hurt_special`
 * vs fallback `hurt`).
 */
export function pickErHurtClipKey(
  baseKey: string,
  incomingCategory: MoveCategory | null | undefined,
  hasAnim: (key: string) => boolean,
  rng: () => number = Math.random,
): string | null {
  const genericKey = getErActionAnimKey(baseKey, "hurt");
  const hasGeneric = hasAnim(genericKey);

  if (incomingCategory === MoveCategory.PHYSICAL) {
    const physKey = getErActionAnimKey(baseKey, "hurt_physical");
    if (hasAnim(physKey)) {
      return hasGeneric && rng() < 0.25 ? genericKey : physKey;
    }
  } else if (incomingCategory === MoveCategory.SPECIAL) {
    const specKey = getErActionAnimKey(baseKey, "hurt_special");
    if (hasAnim(specKey)) {
      return hasGeneric && rng() < 0.25 ? genericKey : specKey;
    }
  }
  return hasGeneric ? genericKey : null;
}
