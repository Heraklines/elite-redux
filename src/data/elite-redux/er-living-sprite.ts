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

/** Tempo role controlling whether and how a clip scales with `globalScene.gameSpeed` and move VFX duration. */
export type ErSpriteAnimTempoRole = "ambient" | "attack" | "hurt" | "reaction" | "terminal";

/**
 * Decide whether an incoming situational clip may immediately interrupt the
 * currently playing clip.
 *
 * Rules:
 *   - Terminal clips (`faint`, `switch_out`) stay locked until `resetSprite()` / `playAnim()`.
 *   - Ambient fidgets (`AMBIENT`) NEVER interrupt any active clip; they wait for resting idle.
 *   - All real battle events (`REACTION`, `COMBAT`, `HIGH_COMBAT`, `TERMINAL`) immediately
 *     preempt older non-terminal clips so sequential reactions (`attack` -> `victory`,
 *     `hurt` -> `hurt`, `hurt` -> `berry_munch`, `endure_1hp` -> `stat_up`) never get
 *     swallowed or delayed.
 */
export function canPreemptErSpriteAnim(
  activePriority: number,
  incomingPriority: ErSpriteAnimPriority,
): boolean {
  if (activePriority === ErSpriteAnimPriority.TERMINAL) {
    return incomingPriority === ErSpriteAnimPriority.TERMINAL;
  }
  if (incomingPriority === ErSpriteAnimPriority.AMBIENT) {
    return activePriority < 0;
  }
  return true;
}

/**
 * Compute the authored 1x playback duration (ms) of a Phaser Animation from its
 * per-frame durations (or uniform `msPerFrame` fallback).
 */
export function getErPhaserAnimDurationMs(
  anim: { frames?: Array<{ duration?: number }>; msPerFrame?: number; duration?: number } | null | undefined,
): number {
  if (!anim) {
    return 0;
  }
  const frames = anim.frames;
  if (Array.isArray(frames) && frames.length > 0) {
    const msPerFrame = typeof anim.msPerFrame === "number" && anim.msPerFrame > 0 ? anim.msPerFrame : 100;
    let total = 0;
    for (const f of frames) {
      const d = typeof f?.duration === "number" && f.duration > 0 ? f.duration : msPerFrame;
      total += d;
    }
    return total;
  }
  return typeof anim.duration === "number" && anim.duration > 0 ? anim.duration : 0;
}

/**
 * Compute Phaser `sprite.anims.timeScale` for a situational clip so:
 *   - Resting/ambient idles stay at natural `1.0x` tempo even at 5x battle speed.
 *   - Attacks scale with `gameSpeed` AND sync cleanly to the move's PRAS `MoveAnim`
 *     duration so sprite choreography executes *during* the move VFX rather than trailing after it.
 *   - Hurts & reactions snap cleanly with `gameSpeed` so multi-hits and sequential phases feel crisp.
 */
export function computeErSpriteTimeScale(
  role: ErSpriteAnimTempoRole,
  gameSpeed: number | undefined,
  clipDurationMs?: number,
  targetDurationMs?: number,
): number {
  if (role === "ambient") {
    return 1;
  }
  const clampedSpeed = Math.max(1, Math.min(5, Number.isFinite(gameSpeed) && (gameSpeed ?? 0) > 0 ? (gameSpeed as number) : 1));
  const clipMs = typeof clipDurationMs === "number" && Number.isFinite(clipDurationMs) && clipDurationMs > 0 ? clipDurationMs : 0;

  // Three-tier tempo contract:
  //   - Tier 1 (`ambient`): always 1.0x real-time (handled above).
  //   - Tier 2 (`attack` / `hurt` / `terminal`): linearly scaled with `gameSpeed` so
  //     high-speed gameplay stays razor-snappy and synced to MoveAnim / DamageAnimPhase.
  //   - Tier 3 (`reaction`): sub-linear `sqrt(gameSpeed)` scaling so celebrations,
  //     berry munches, and stat reactions stay readable alongside message boxes / EXP
  //     bars even at 4x-5x speed while remaining instantly interruptible by combat.
  let speedFactor = clampedSpeed;
  let desired1xMs: number;
  let maxBaseTempo: number;
  let maxFinalScale: number;
  switch (role) {
    case "attack": {
      const hasTarget = typeof targetDurationMs === "number" && Number.isFinite(targetDurationMs) && targetDurationMs > 0;
      desired1xMs = hasTarget ? Math.max(420, Math.min(1050, (targetDurationMs as number) * 0.96)) : 680;
      maxBaseTempo = 2.6;
      maxFinalScale = 6.5;
      break;
    }
    case "hurt":
      desired1xMs = 560;
      maxBaseTempo = 2.5;
      maxFinalScale = 6.5;
      break;
    case "terminal":
      desired1xMs = 680;
      maxBaseTempo = 2.4;
      maxFinalScale = 6.0;
      break;
    default:
      speedFactor = Math.sqrt(clampedSpeed);
      desired1xMs = 820;
      maxBaseTempo = 2.0;
      maxFinalScale = 2.8;
      break;
  }

  const baseTempo = clipMs > 0 ? Math.max(1, Math.min(maxBaseTempo, clipMs / desired1xMs)) : 1;
  return Math.max(1, Math.min(maxFinalScale, Math.round(baseTempo * speedFactor * 100) / 100));
}

/**
 * Compute remaining 1x duration (ms) from `startFrameIndex` (0-based) to the end
 * of a Phaser Animation so an active lead-in attack clip can seamlessly accelerate
 * to finish right in sync with `MoveAnim`.
 */
export function getErPhaserAnimRemainingMs(
  anim: { frames?: Array<{ duration?: number }>; msPerFrame?: number } | null | undefined,
  startFrameIndex: number,
): number {
  const frames = anim?.frames;
  if (!Array.isArray(frames) || frames.length === 0) {
    return 0;
  }
  const msPerFrame = typeof anim?.msPerFrame === "number" && anim.msPerFrame > 0 ? anim.msPerFrame : 100;
  const lo = Math.max(0, Math.min(frames.length - 1, Math.floor(startFrameIndex)));
  let total = 0;
  for (let i = lo; i < frames.length; i++) {
    const d = typeof frames[i]?.duration === "number" && (frames[i].duration ?? 0) > 0 ? (frames[i].duration as number) : msPerFrame;
    total += d;
  }
  return total;
}

/** Strict single-clip capability check (`${baseKey}__${clipName}` exists in registered anims). */
export function hasErClip(baseKey: string, clipName: string, hasAnim: (key: string) => boolean): boolean {
  return hasAnim(getErActionAnimKey(baseKey, clipName));
}

/** Strict hurt capability check: true only when the atlas defines `hurt`, `hurt_physical`, `hurt_special`, or `hurt_status`. */
export function hasErHurtClip(baseKey: string, hasAnim: (key: string) => boolean): boolean {
  return (
    hasErClip(baseKey, "hurt", hasAnim)
    || hasErClip(baseKey, "hurt_physical", hasAnim)
    || hasErClip(baseKey, "hurt_special", hasAnim)
    || hasErClip(baseKey, "hurt_status", hasAnim)
  );
}

/** Pick a celebration clip (`victory` -> `intro` -> `ally_cheer`) for pick/hatch/evolution beats, or `null`. */
export function pickErCelebrationClipKey(
  baseKey: string,
  hasAnim: (key: string) => boolean,
): string | null {
  for (const clip of ["victory", "intro", "ally_cheer"]) {
    const key = getErActionAnimKey(baseKey, clip);
    if (hasAnim(key)) {
      return key;
    }
  }
  return null;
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
    "physical_8",
    "physical_9",
  ],
  [MoveCategory.SPECIAL]: [
    "special",
    "special_2",
    "special_3",
    "special_4",
    "special_5",
    "special_6",
    "special_7",
    "special_8",
    "special_9",
  ],
  [MoveCategory.STATUS]: [
    "status",
    "status_2",
    "status_3",
    "status_4",
    "status_5",
    "status_6",
    "status_7",
    "status_8",
    "status_9",
  ],
};

export const ER_AMBIENT_IDLE_CLIPS: readonly string[] = [
  "idle_fidget",
  "idle_fidget_2",
  "idle_look_trainer",
  "idle_sit",
  "idle_sit_2",
  "idle_prance",
  "idle_prance_2",
  "idle_groom",
  "idle_groom_2",
  "idle_ear_scratch",
  "idle_sniff",
  "idle_sneeze",
  "idle_tail_hug",
  "idle_ear_flop",
  "idle_roll_over",
  "idle_sparkle_chase",
  "idle_sparkle_chase_2",
  "idle_play_spar",
  "idle_play_spar_2",
  "idle_quirk_1",
  "idle_quirk_2",
  "idle_quirk_3",
  "idle_quirk_4",
  "idle_quirk_5",
  "idle_quirk_6",
  "idle_quirk_7",
  "idle_quirk_8",
  "idle_quirk_9",
  "idle_quirk_10",
  "idle_quirk_11",
  "idle_quirk_12",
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
  recentClips: string | readonly string[] | null,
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
    add(weatherClip, 1.5);
  }

  if (ctx.facingBoss && ctx.isPlayer) {
    add("boss_tense", 1.2);
  }

  if (ctx.isPlayer && ctx.inCommandMenu && ctx.menuIdleMs >= 9000) {
    add("idle_bored", 1.5);
    add("idle_look_trainer", 1.2);
  }

  if (ctx.isPlayer && ctx.highFriendship) {
    add("idle_look_trainer", 0.5);
    add("idle_prance", 0.5);
  }

  if (weighted.length === 0) {
    return null;
  }

  // True shuffle-bag exclusion: cycle through almost the entire idle repertoire
  // before repeating any recently played idle clip!
  const recentList =
    recentClips == null ? [] : typeof recentClips === "string" ? [recentClips] : recentClips;
  const maxExclude = Math.max(0, Math.min(weighted.length - 1, 10));
  const recentSet = new Set(recentList.slice(-maxExclude));
  const fresh = recentSet.size > 0 ? weighted.filter(e => !recentSet.has(e.key)) : weighted;
  const pool =
    fresh.length > 0
      ? fresh
      : weighted.length > 1 && recentList.length > 0
        ? weighted.filter(e => e.key !== recentList[recentList.length - 1])
        : weighted;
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
 * vs `hurt_status` vs fallback `hurt`).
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
  } else if (incomingCategory === MoveCategory.STATUS) {
    const statusKey = getErActionAnimKey(baseKey, "hurt_status");
    if (hasAnim(statusKey)) {
      return statusKey;
    }
  }
  return hasGeneric ? genericKey : null;
}

/** Playful idle showcase pool used in Starter Select for Living Pokémon previews. */
export const ER_STARTER_PREVIEW_IDLE_CLIPS: readonly string[] = [...ER_AMBIENT_IDLE_CLIPS, "pet"];

/**
 * Pick a non-repeating living idle animation for Starter Select / UI preview
 * screens when the highlighted starter has ambient living-idle clips.
 */
export function pickErStarterPreviewIdleKey(
  baseKey: string,
  recentClips: string | readonly string[] | null,
  hasAnim: (key: string) => boolean,
  rng: () => number = Math.random,
): string | null {
  const available: string[] = [];
  for (const clip of ER_STARTER_PREVIEW_IDLE_CLIPS) {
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
  const recentList =
    recentClips == null ? [] : typeof recentClips === "string" ? [recentClips] : recentClips;
  const maxExclude = Math.max(0, Math.min(available.length - 1, 11));
  const recentSet = new Set(recentList.slice(-maxExclude));
  const fresh = recentSet.size > 0 ? available.filter(k => !recentSet.has(k)) : available;
  const pool =
    fresh.length > 0
      ? fresh
      : recentList.length > 0
        ? available.filter(k => k !== recentList[recentList.length - 1])
        : available;
  const idx = Math.min(pool.length - 1, Math.floor(rng() * pool.length));
  return pool[idx];
}

/**
 * Decide whether a completed ambient living-idle clip should immediately chain
 * into another fresh shuffle-bag living idle before taking a brief neutral
 * breath in base `idle`.
 *
 * Returning to base `idle` after every clip lets base `idle` monopolize ~50-65%
 * of screen time. Chaining ~3-5 varied living idles in a row (~3.5 clips avg)
 * before one brief base `idle` breath flips the balance cleanly to ~85-89%
 * varied living idles and ~11-15% neutral base `idle`.
 */
export function shouldChainErAmbientIdle(
  consecutiveAmbientCount: number,
  rng: () => number = Math.random,
): boolean {
  if (consecutiveAmbientCount <= 0) {
    return true;
  }
  const chainChances = [0.92, 0.85, 0.7, 0.45];
  const idx = consecutiveAmbientCount - 1;
  if (idx >= chainChances.length) {
    return false;
  }
  return rng() < chainChances[idx];
}

/**
 * Compute the brief neutral base-`idle` breath (wall-clock ms) before a Living
 * Pokémon starts its next ambient living-idle streak.
 */
export function getErAmbientIdleDelayMs(
  mode: "battle" | "ui",
  initial: boolean,
  rng: () => number = Math.random,
): number {
  const r = Math.max(0, Math.min(0.999999, rng()));
  if (mode === "ui") {
    return initial ? 300 + Math.floor(r * 250) : 500 + Math.floor(r * 350);
  }
  return initial ? 550 + Math.floor(r * 400) : 650 + Math.floor(r * 400);
}
