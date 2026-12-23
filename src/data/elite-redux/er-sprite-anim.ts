/*
 * SPDX-FileCopyrightText: 2024-2026 Pagefault Games
 *
 * SPDX-License-Identifier: AGPL-3.0-only
 */

// =============================================================================
// Elite Redux — authored frame-rate, per-frame timing, and situational clips
// (`idle`, `physical`, `special`, `status`, `intro`, `move:<id>`) for
// MULTI-FRAME custom sprite atlases.
//
// A multi-frame ER custom atlas packs all frames into ONE 2D texture sheet
// (`0001.png`..`9999.png`) and optionally carries a top-level `animation` block
// in its atlas JSON (Phaser copies every non-`frames` top-level JSON key onto
// `Texture.customData` for both `JSONHash` and `JSONArray` `{ "textures": [...] }`).
//
// Contract — the atlas JSON MAY carry:
//   {
//     "textures": [ ... ],
//     "animation": {
//       "frameRate": 8,
//       "durations_ms": [220, 200, ...],
//       "loop": true,
//       "clips": {
//         "idle":     { "start": 0,  "end": 17, "repeat": -1 },
//         "status":   { "start": 18, "end": 35, "repeat": 0  },
//         "special":  { "start": 36, "end": 59, "repeat": 0, "impactFrame": 46 },
//         "physical": { "start": 60, "end": 75, "repeat": 0, "impactFrame": 66 }
//       }
//     }
//   }
//
// Strict backwards compatibility:
//   - Atlases WITHOUT `animation` render byte-for-byte identically (10 fps loop).
//   - Atlases WITH `frameRate`/`durations_ms` but WITHOUT `clips` loop all frames
//     at the authored cadence under `spriteKey`.
//   - Atlases WITH `clips` register ONLY `clips.idle` under `spriteKey` (so
//     Pokédex, Summary, Starter Select, and resting battle sprites stay on idle),
//     and register each action clip as `${spriteKey}__${clipName}` (one-shot
//     `repeat: 0` by default) to be triggered situationally during battle moves.
// =============================================================================

import { MoveCategory } from "#enums/move-category";

export type ErSpriteStandardClipName = "idle" | "physical" | "special" | "status" | "intro";
export type ErSpriteClipName = ErSpriteStandardClipName | `move:${string}`;

export const ER_SPRITE_ACTION_CLIP_NAMES: readonly Exclude<ErSpriteStandardClipName, "idle">[] = [
  "physical",
  "special",
  "status",
  "intro",
];

export interface ErSpriteClipSpec {
  /** Inclusive 0-based start frame index into the atlas's sorted numeric frames. */
  start: number;
  /** Inclusive 0-based end frame index into the atlas's sorted numeric frames. */
  end: number;
  /** Repeat count (-1 = loop forever, 0 = play once). Defaults to -1 for idle, 0 for action clips. */
  repeat: number;
  /** Optional clip-specific frameRate (fps). */
  frameRate?: number;
  /** Optional clip-specific per-frame durations (ms). */
  durations_ms?: number[];
  /** Optional 0-based frame index relative to clip start for wind-up/impact synchronization. */
  impactFrame?: number;
}

/** Coerce to a finite, strictly-positive number, else undefined. */
function positiveNumber(value: unknown): number | undefined {
  const n = typeof value === "number" ? value : Number(value);
  return Number.isFinite(n) && n > 0 ? n : undefined;
}

/** Coerce to a non-negative integer, else undefined. */
function nonNegativeInt(value: unknown): number | undefined {
  const n = typeof value === "number" ? value : Number(value);
  return Number.isInteger(n) && n >= 0 ? n : undefined;
}

function parseDurationsArray(raw: unknown): number[] | undefined {
  if (!Array.isArray(raw) || raw.length === 0) {
    return undefined;
  }
  const parsed: number[] = [];
  for (const d of raw) {
    const ms = positiveNumber(d);
    if (ms == null) {
      return undefined;
    }
    parsed.push(ms);
  }
  return parsed;
}

function extractAnimationRoot(customData: unknown): {
  root: Record<string, unknown>;
  animation: Record<string, unknown> | undefined;
} | null {
  if (customData == null || typeof customData !== "object") {
    return null;
  }
  const root = customData as Record<string, unknown>;
  const animationValue = root.animation;
  const animation =
    animationValue != null && typeof animationValue === "object"
      ? (animationValue as Record<string, unknown>)
      : undefined;
  return { root, animation };
}

/** Build the Phaser animation key for a situational action clip belonging to `spriteKey`. */
export function getErActionAnimKey(spriteKey: string, clipName: string): string {
  return `${spriteKey}__${clipName}`;
}

/** Map a battle move category to its standard situational sprite clip name. */
export function moveCategoryToErSpriteClip(category: MoveCategory): Exclude<ErSpriteStandardClipName, "idle" | "intro"> {
  switch (category) {
    case MoveCategory.PHYSICAL:
      return "physical";
    case MoveCategory.SPECIAL:
      return "special";
    default:
      return "status";
  }
}

/**
 * Derive per-frame durations (in milliseconds) from a pokemon atlas's Phaser
 * `Texture.customData`, or `undefined` when the atlas carries no `durations_ms` array.
 */
export function erAtlasFrameDurations(customData: unknown): number[] | undefined {
  const extracted = extractAnimationRoot(customData);
  if (!extracted) {
    return undefined;
  }
  return parseDurationsArray(extracted.animation?.durations_ms ?? extracted.root.durations_ms);
}

/**
 * Derive the authored animation frame rate (fps) from a pokemon atlas's Phaser
 * `Texture.customData`, or `undefined` when the atlas carries no cadence (the
 * default — the caller then keeps the engine's uniform 10 fps).
 */
export function erAtlasFrameRate(customData: unknown): number | undefined {
  const extracted = extractAnimationRoot(customData);
  if (!extracted) {
    return undefined;
  }
  const explicit = positiveNumber(extracted.animation?.frameRate) ?? positiveNumber(extracted.root.frameRate);
  if (explicit != null) {
    return explicit;
  }

  const durations = erAtlasFrameDurations(customData);
  if (durations && durations.length > 0) {
    const sum = durations.reduce((acc, ms) => acc + ms, 0);
    return positiveNumber(1000 / (sum / durations.length));
  }
  return undefined;
}

/**
 * Parse validated situational clips (`idle`, `physical`, `special`, `status`,
 * `intro`, `move:<id|slug>`) from a pokemon atlas's `Texture.customData`, or
 * `undefined` when the atlas defines no valid clips.
 */
export function erAtlasClips(customData: unknown): Record<string, ErSpriteClipSpec> | undefined {
  const extracted = extractAnimationRoot(customData);
  if (!extracted) {
    return undefined;
  }
  const rawClips = extracted.animation?.clips ?? extracted.root.clips;
  if (rawClips == null || typeof rawClips !== "object" || Array.isArray(rawClips)) {
    return undefined;
  }
  const parsed: Record<string, ErSpriteClipSpec> = {};
  for (const [name, rawSpec] of Object.entries(rawClips as Record<string, unknown>)) {
    if (!name || rawSpec == null || typeof rawSpec !== "object") {
      continue;
    }
    const spec = rawSpec as Record<string, unknown>;
    const start = nonNegativeInt(spec.start);
    const end = nonNegativeInt(spec.end);
    if (start == null || end == null || end < start) {
      continue;
    }
    const rawRepeat = spec.repeat;
    const repeat =
      typeof rawRepeat === "number" && Number.isInteger(rawRepeat) && rawRepeat >= -1
        ? rawRepeat
        : name === "idle"
          ? -1
          : 0;
    const clipSpec: ErSpriteClipSpec = { start, end, repeat };
    const fr = positiveNumber(spec.frameRate);
    if (fr != null) {
      clipSpec.frameRate = fr;
    }
    const durs = parseDurationsArray(spec.durations_ms);
    if (durs != null) {
      clipSpec.durations_ms = durs;
    }
    const impact = nonNegativeInt(spec.impactFrame);
    if (impact != null) {
      clipSpec.impactFrame = impact;
    }
    parsed[name] = clipSpec;
  }
  return Object.keys(parsed).length > 0 ? parsed : undefined;
}

/** Resolve the effective durations array and nominal fps for a specific clip (or whole atlas). */
function resolveClipTiming(
  customData: unknown,
  clipSpec?: ErSpriteClipSpec,
): { fps: number | undefined; durations: number[] | undefined } {
  const rootDurations = erAtlasFrameDurations(customData);
  const clipDurations =
    clipSpec?.durations_ms
    ?? (clipSpec && rootDurations
      ? rootDurations.slice(clipSpec.start, clipSpec.end + 1)
      : rootDurations);
  const validDurations = clipDurations && clipDurations.length > 0 ? clipDurations : undefined;

  let fps = clipSpec?.frameRate ?? erAtlasFrameRate(customData);
  if (fps == null && validDurations) {
    const sum = validDurations.reduce((acc, ms) => acc + ms, 0);
    fps = positiveNumber(1000 / (sum / validDurations.length));
  }
  return { fps, durations: validDurations };
}

/**
 * Apply or proportionally scale per-frame durations on a Phaser animation
 * according to `targetFrameRate` relative to the atlas's nominal authored
 * cadence. When `targetFrameRate <= 0` (e.g. Freeze), clears per-frame
 * durations so Phaser pauses cleanly.
 */
export function syncErAtlasFrameDurations(
  anim: Phaser.Animations.Animation | null | undefined,
  customData: unknown,
  targetFrameRate?: number,
  clipName?: string,
): void {
  if (!anim?.frames?.length) {
    return;
  }
  const clips = erAtlasClips(customData);
  const clipSpec = clipName ? clips?.[clipName] : clips?.idle;
  const { fps: baseFpsMaybe, durations } = resolveClipTiming(customData, clipSpec);
  if (!durations || durations.length === 0) {
    return;
  }
  const baseFps = baseFpsMaybe ?? 10;
  const effectiveFps = targetFrameRate ?? baseFps;
  if (!Number.isFinite(effectiveFps) || effectiveFps <= 0) {
    for (const f of anim.frames) {
      f.duration = 0;
    }
    return;
  }
  const scale = baseFps / effectiveFps;
  for (let i = 0; i < anim.frames.length; i++) {
    const baseMs = durations[i] ?? durations[durations.length - 1];
    anim.frames[i].duration = Math.max(16, Math.round(baseMs * scale));
  }
}

/**
 * Retune a freshly-built pokemon battle animation to its atlas's AUTHORED frame
 * rate and optional per-frame `durations_ms`, if any. A strict no-op when the
 * animation is missing or the atlas carries no cadence, so single-frame /
 * vanilla atlases are unchanged.
 */
export function applyErAtlasFrameRate(
  anims: Phaser.Animations.AnimationManager,
  spriteKey: string,
  customData: unknown,
  clipName?: string,
): void {
  const clips = erAtlasClips(customData);
  const clipSpec = clipName ? clips?.[clipName] : clips?.idle;
  const { fps } = resolveClipTiming(customData, clipSpec);
  if (fps == null) {
    return;
  }
  const anim = anims.get(spriteKey);
  if (!anim) {
    return;
  }
  anim.frameRate = fps;
  syncErAtlasFrameDurations(anim, customData, fps, clipName);
}

/**
 * True when an atlas carries a bespoke Living Sprite suite (Eevee, Eeveelutions,
 * Venusaur, Kyurem, Alolan Exeggutor, Mega Dragalge, etc.) rather than a
 * batch-generated 4-clip (`idle` / `physical` / `special` / `status`) sheet.
 *
 * Batch 4-clip sheets suffer from choppy ~6.3 fps idles, Frame-0 snap-backs, and
 * Mega/form reversion while resting, so their idle animation is locked to crisp
 * Frame 0 while keeping their `physical`, `special`, and `status` action clips.
 * Bespoke Living Sprite suites keep their full multi-frame idle and quirk clips.
 */
export function isErLivingSpriteAtlas(clips: Record<string, ErSpriteClipSpec> | undefined): boolean {
  if (!clips) {
    return false;
  }
  const names = Object.keys(clips);
  if (names.length > 5) {
    return true;
  }
  return names.some(
    name =>
      name.startsWith("idle_")
      || name === "low_hp"
      || name === "sleep_fall"
      || name === "victory"
      || name === "hit_light",
  );
}

/**
 * Register a pokemon atlas's base looping animation (`spriteKey`) plus any
 * situational one-shot action clips (`${spriteKey}__physical`, `__special`,
 * `__status`, `__intro`, `__move:*`) declared in `customData.animation.clips`.
 *
 * Strictly backwards-compatible: atlases without `clips` register all frames
 * under `spriteKey` at 10 fps (or authored `frameRate`/`durations_ms`).
 * Batch 4-clip atlases lock `idle` to static Frame 0 while still registering
 * all action clips; bespoke Living Sprite suites keep their full idle clip.
 */
export function registerErSpriteAnims(
  anims: Phaser.Animations.AnimationManager,
  spriteKey: string,
  allFrames: Phaser.Types.Animations.AnimationFrame[],
  customData: unknown,
  defaultFrameRate = 10,
): void {
  if (!allFrames || allFrames.length === 0) {
    return;
  }
  const clips = erAtlasClips(customData);
  const idleSpec = clips?.idle;

  const ensureOne = (
    animKey: string,
    frames: Phaser.Types.Animations.AnimationFrame[],
    repeat: number,
    clipName?: string,
  ): void => {
    if (frames.length === 0) {
      return;
    }
    const existing = anims.exists(animKey) ? anims.get(animKey) : null;
    if (existing && existing.frames && existing.frames.length > 0) {
      if (clipName === undefined || clipName === "idle") {
        const { fps } = resolveClipTiming(customData, idleSpec);
        existing.frameRate = fps ?? defaultFrameRate;
        syncErAtlasFrameDurations(existing, customData, existing.frameRate, clipName);
      }
      return;
    }
    if (existing) {
      anims.remove(animKey);
    }
    anims.create({
      key: animKey,
      frames,
      frameRate: defaultFrameRate,
      repeat,
    });
    applyErAtlasFrameRate(anims, animKey, customData, clipName);
  };

  // Base looping idle animation under `spriteKey`:
  // - No `clips`: native/legacy loop (keep all frames untouched).
  // - Bespoke Living Sprite suite: keep full multi-frame `idle` clip.
  // - Batch 4-clip sheet (`idle`/`physical`/`special`/`status`): lock idle to
  //   crisp Frame 0 so resting sprites stay faithful and jitter-free while
  //   still playing their `physical`/`special`/`status` action clips on moves.
  const keepMultiFrameIdle = idleSpec != null && isErLivingSpriteAtlas(clips);
  const idleFrames =
    idleSpec != null
      ? keepMultiFrameIdle
        ? allFrames.slice(idleSpec.start, idleSpec.end + 1)
        : [allFrames[idleSpec.start] ?? allFrames[0]]
      : allFrames;
  ensureOne(
    spriteKey,
    idleFrames.length > 0 ? idleFrames : allFrames,
    idleSpec?.repeat ?? -1,
    keepMultiFrameIdle ? "idle" : undefined,
  );

  // Situational action clips (`__physical`, `__special`, `__status`, `__intro`, `__move:*`)
  if (!clips) {
    return;
  }
  for (const [clipName, spec] of Object.entries(clips)) {
    if (clipName === "idle") {
      continue;
    }
    const slice = allFrames.slice(spec.start, spec.end + 1);
    if (slice.length === 0) {
      continue;
    }
    ensureOne(getErActionAnimKey(spriteKey, clipName), slice, spec.repeat, clipName);
  }
}

/**
 * Remove `spriteKey` and any situational action clips registered for it
 * (used when evicting a poisoned/rebound texture atlas).
 */
export function removeErSpriteAnims(
  anims: Phaser.Animations.AnimationManager,
  spriteKey: string,
  customData?: unknown,
): void {
  if (anims.exists(spriteKey)) {
    anims.remove(spriteKey);
  }
  const clipNames = new Set<string>(ER_SPRITE_ACTION_CLIP_NAMES);
  const clips = erAtlasClips(customData);
  if (clips) {
    for (const name of Object.keys(clips)) {
      if (name !== "idle") {
        clipNames.add(name);
      }
    }
  }
  for (const clipName of clipNames) {
    const actionKey = getErActionAnimKey(spriteKey, clipName);
    if (anims.exists(actionKey)) {
      anims.remove(actionKey);
    }
  }
}
