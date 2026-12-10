/*
 * SPDX-FileCopyrightText: 2024-2026 Pagefault Games
 *
 * SPDX-License-Identifier: AGPL-3.0-only
 */

/**
 * PURE Condition Studio validator & cross-studio VocabularyJson augmenter
 * (worker-safe: zero game imports).
 */

import { validateCompositionWith } from "../ability-studio/vocabulary/validate-core";
import type { VocabularyJson } from "../ability-studio/vocabulary/vocabulary-json";
import {
  CONDITION_AMBIENT_SPRITES,
  CONDITION_COMMON_ANIMS,
  CONDITION_POKEMON_TYPES,
  CONDITION_STAT_KEYS,
  CUSTOM_ARENA_PREFIX,
  CUSTOM_CONDITION_KINDS,
  CUSTOM_STATUS_ID_MAX,
  CUSTOM_STATUS_ID_MIN,
  CUSTOM_TERRAIN_ID_MAX,
  CUSTOM_TERRAIN_ID_MIN,
  CUSTOM_VOLATILE_PREFIX,
  CUSTOM_WEATHER_ID_MAX,
  CUSTOM_WEATHER_ID_MIN,
  type CustomConditionBlueprint,
  type CustomConditionCatalog,
  type CustomConditionKind,
} from "./condition-blueprint";

const SLUG_RE = /^[a-z0-9][a-z0-9-]{1,47}$/;
const ENUM_KEY_RE = /^[A-Z][A-Z0-9_]{1,55}$/;
const HEX_COLOR_RE = /^#[0-9a-fA-F]{6}$/;

const VALID_KINDS = new Set<string>(CUSTOM_CONDITION_KINDS);
const VALID_TYPES = new Set<string>(CONDITION_POKEMON_TYPES);
const VALID_STATS = new Set<string>(CONDITION_STAT_KEYS);
const VALID_AMBIENT = new Set<string>(CONDITION_AMBIENT_SPRITES);
const VALID_COMMON_ANIMS = new Set<string>(CONDITION_COMMON_ANIMS);

const BUILTIN_WEATHER_KEYS = new Set([
  "NONE",
  "SUNNY",
  "RAIN",
  "SANDSTORM",
  "HAIL",
  "SNOW",
  "FOG",
  "HEAVY_RAIN",
  "HARSH_SUN",
  "STRONG_WINDS",
  "TEMPEST_STORM",
  "SNOWY_WRATH",
  "EERIE_FOG",
]);
const BUILTIN_TERRAIN_KEYS = new Set(["NONE", "MISTY", "ELECTRIC", "GRASSY", "PSYCHIC", "TOXIC"]);
const BUILTIN_STATUS_KEYS = new Set([
  "NONE",
  "ANY",
  "POISON",
  "TOXIC",
  "PARALYSIS",
  "SLEEP",
  "FREEZE",
  "BURN",
  "FAINT",
]);

function isPlainObject(v: unknown): v is Record<string, unknown> {
  return typeof v === "object" && v !== null && !Array.isArray(v);
}

/**
 * Returns a shallow-cloned VocabularyJson whose weather, terrain, primary status,
 * battler tag, and arena tag option lists include every enabled custom condition.
 * Used identically by the Editor UI, `er-editor-api` save validation, and AI Forgers!
 */
export function augmentVocabularyWithCustomConditions(
  vocab: VocabularyJson,
  catalog: CustomConditionCatalog | null | undefined,
): VocabularyJson {
  if (!catalog || !isPlainObject(catalog)) {
    return vocab;
  }
  const weatherKeys: string[] = [];
  const terrainKeys: string[] = [];
  const primaryStatusKeys: string[] = [];
  const volatileStatusKeys: string[] = [];
  const arenaTagKeys: string[] = [];

  for (const bp of Object.values(catalog)) {
    if (!bp || typeof bp !== "object" || bp.enabled === false || !bp.enumKey) {
      continue;
    }
    if (bp.kind === "weather") {
      weatherKeys.push(bp.enumKey);
    } else if (bp.kind === "terrain") {
      terrainKeys.push(bp.enumKey);
    } else if (bp.kind === "status") {
      if (bp.status?.mode === "volatile") {
        volatileStatusKeys.push(bp.enumKey);
      } else {
        primaryStatusKeys.push(bp.enumKey);
      }
    } else if (bp.kind === "hazard") {
      arenaTagKeys.push(bp.enumKey);
    }
  }

  if (
    weatherKeys.length === 0
    && terrainKeys.length === 0
    && primaryStatusKeys.length === 0
    && volatileStatusKeys.length === 0
    && arenaTagKeys.length === 0
  ) {
    return vocab;
  }

  const extendParam = <T extends { id: string; options?: readonly string[] }>(p: T): T => {
    const opts = p.options;
    if (!Array.isArray(opts) || opts.length === 0) {
      return p;
    }
    let extra: string[] | null = null;
    if (opts.includes("SUNNY") && opts.includes("RAIN") && weatherKeys.length > 0) {
      extra = weatherKeys;
    } else if (opts.includes("MISTY") && opts.includes("ELECTRIC") && terrainKeys.length > 0) {
      extra = terrainKeys;
    } else if (opts.includes("BURN") && opts.includes("PARALYSIS") && primaryStatusKeys.length > 0) {
      extra = primaryStatusKeys;
    } else if (opts.includes("CONFUSED") && volatileStatusKeys.length > 0) {
      extra = volatileStatusKeys;
    } else if (opts.includes("STEALTH_ROCK") && arenaTagKeys.length > 0) {
      extra = arenaTagKeys;
    }
    if (!extra) {
      return p;
    }
    const existing = new Set(opts);
    const additions = extra.filter(k => !existing.has(k));
    if (additions.length === 0) {
      return p;
    }
    return { ...p, options: [...opts, ...additions] };
  };

  return {
    ...vocab,
    conditions: vocab.conditions.map(c => ({
      ...c,
      params: (c.params ?? []).map(extendParam),
    })),
    effects: vocab.effects.map(e => ({
      ...e,
      params: (e.params ?? []).map(extendParam),
    })),
  };
}

export interface ConditionValidationResult {
  ok: boolean;
  errors: string[];
}

function validateTypeMultipliers(map: unknown, path: string, errors: string[]): void {
  if (map === undefined) {
    return;
  }
  if (!isPlainObject(map)) {
    errors.push(`${path} must be an object of type -> multiplier`);
    return;
  }
  for (const [t, m] of Object.entries(map)) {
    if (!VALID_TYPES.has(t)) {
      errors.push(`${path}.${t}: unknown Pokemon type`);
    }
    if (typeof m !== "number" || !Number.isFinite(m) || m < 0.1 || m > 4) {
      errors.push(`${path}.${t}: multiplier must be between 0.1 and 4.0`);
    }
  }
}

function validateTypeList(list: unknown, path: string, errors: string[]): void {
  if (list === undefined) {
    return;
  }
  if (!Array.isArray(list) || list.length > 19) {
    errors.push(`${path} must be an array of Pokemon types`);
    return;
  }
  for (const t of list) {
    if (typeof t !== "string" || !VALID_TYPES.has(t)) {
      errors.push(`${path}: unknown Pokemon type "${String(t)}"`);
    }
  }
}

function validateVfx(vfx: unknown, errors: string[]): void {
  if (!isPlainObject(vfx)) {
    errors.push("vfx must be an object");
    return;
  }
  if (vfx.animSourceKind !== undefined && !["common", "move", "none"].includes(String(vfx.animSourceKind))) {
    errors.push("vfx.animSourceKind must be common, move, or none");
  }
  if (vfx.commonAnim !== undefined && !VALID_COMMON_ANIMS.has(String(vfx.commonAnim))) {
    errors.push(`vfx.commonAnim "${String(vfx.commonAnim)}" is not a supported CommonAnim`);
  }
  if (vfx.animSourceMoveId !== undefined) {
    const mid = Number(vfx.animSourceMoveId);
    if (!Number.isInteger(mid) || mid < 1 || mid > 99999) {
      errors.push("vfx.animSourceMoveId must be a positive integer");
    }
  }
  if (vfx.ambientSprite !== undefined && !VALID_AMBIENT.has(String(vfx.ambientSprite))) {
    errors.push(`vfx.ambientSprite "${String(vfx.ambientSprite)}" is invalid`);
  }
  for (const hexKey of ["ambientTint", "screenWashColor", "groundColor", "badgeColor", "badgeBgColor", "spriteTint"]) {
    const v = vfx[hexKey];
    if (v !== undefined && v !== "" && (typeof v !== "string" || !HEX_COLOR_RE.test(v))) {
      errors.push(`vfx.${hexKey} must be #rrggbb hex`);
    }
  }
  if (
    vfx.ambientAlpha !== undefined
    && (typeof vfx.ambientAlpha !== "number" || vfx.ambientAlpha < 0 || vfx.ambientAlpha > 1)
  ) {
    errors.push("vfx.ambientAlpha must be 0..1");
  }
  if (
    vfx.screenWashAlpha !== undefined
    && (typeof vfx.screenWashAlpha !== "number" || vfx.screenWashAlpha < 0 || vfx.screenWashAlpha > 0.65)
  ) {
    errors.push("vfx.screenWashAlpha must be 0..0.65");
  }
  if (
    vfx.ambientScrollX !== undefined
    && (typeof vfx.ambientScrollX !== "number" || vfx.ambientScrollX < -6 || vfx.ambientScrollX > 6)
  ) {
    errors.push("vfx.ambientScrollX must be -6..6");
  }
  if (
    vfx.ambientScrollY !== undefined
    && (typeof vfx.ambientScrollY !== "number" || vfx.ambientScrollY < -6 || vfx.ambientScrollY > 6)
  ) {
    errors.push("vfx.ambientScrollY must be -6..6");
  }
  if (
    vfx.ambientScale !== undefined
    && (typeof vfx.ambientScale !== "number" || vfx.ambientScale < 0.25 || vfx.ambientScale > 4)
  ) {
    errors.push("vfx.ambientScale must be 0.25..4");
  }
  if (vfx.badgeLabel !== undefined && (typeof vfx.badgeLabel !== "string" || vfx.badgeLabel.trim().length > 8)) {
    errors.push("vfx.badgeLabel must be at most 8 characters");
  }
  if (isPlainObject(vfx.animRecolor)) {
    const r = vfx.animRecolor;
    if (r.tint !== undefined && r.tint !== "" && (typeof r.tint !== "string" || !HEX_COLOR_RE.test(r.tint))) {
      errors.push("vfx.animRecolor.tint must be #rrggbb");
    }
    if (r.hue !== undefined && (typeof r.hue !== "number" || r.hue < -180 || r.hue > 180)) {
      errors.push("vfx.animRecolor.hue must be -180..180");
    }
    if (r.scale !== undefined && (typeof r.scale !== "number" || r.scale < 0.4 || r.scale > 2.5)) {
      errors.push("vfx.animRecolor.scale must be 0.4..2.5");
    }
    if (r.speed !== undefined && (typeof r.speed !== "number" || r.speed < 0.4 || r.speed > 2.5)) {
      errors.push("vfx.animRecolor.speed must be 0.4..2.5");
    }
  }
}

export function validateCustomConditionBlueprint(
  raw: unknown,
  expectedSlug?: string,
  vocab?: VocabularyJson,
  catalog?: CustomConditionCatalog,
): ConditionValidationResult {
  const errors: string[] = [];
  if (!isPlainObject(raw)) {
    return { ok: false, errors: ["Condition entry must be an object"] };
  }
  const slug = typeof raw.slug === "string" ? raw.slug.trim() : "";
  if (!SLUG_RE.test(slug)) {
    errors.push(`slug "${slug}" must be lowercase kebab-case (2–48 chars)`);
  }
  if (expectedSlug && slug !== expectedSlug) {
    errors.push(`slug "${slug}" must match map key "${expectedSlug}"`);
  }
  const kind = raw.kind as CustomConditionKind;
  if (typeof kind !== "string" || !VALID_KINDS.has(kind)) {
    errors.push(`kind must be one of: ${CUSTOM_CONDITION_KINDS.join(", ")}`);
    return { ok: false, errors };
  }
  const name = typeof raw.name === "string" ? raw.name.trim() : "";
  if (name.length === 0 || name.length > 40) {
    errors.push("name must be 1–40 characters");
  }
  const desc = typeof raw.description === "string" ? raw.description.trim() : "";
  if (desc.length === 0 || desc.length > 260) {
    errors.push("description must be 1–260 characters");
  }
  const enumKey = typeof raw.enumKey === "string" ? raw.enumKey.trim() : "";
  if (!ENUM_KEY_RE.test(enumKey)) {
    errors.push(`enumKey "${enumKey}" must be SCREAMING_SNAKE_CASE`);
  }

  // Kind-specific checks
  if (kind === "weather") {
    if (BUILTIN_WEATHER_KEYS.has(enumKey)) {
      errors.push(`enumKey "${enumKey}" collides with a built-in WeatherType`);
    }
    const id = Number(raw.id);
    if (!Number.isInteger(id) || id < CUSTOM_WEATHER_ID_MIN || id > CUSTOM_WEATHER_ID_MAX) {
      errors.push(`weather id must be an integer in ${CUSTOM_WEATHER_ID_MIN}..${CUSTOM_WEATHER_ID_MAX}`);
    }
    const w = raw.weather;
    if (isPlainObject(w)) {
      const turns = Number(w.defaultTurns ?? 5);
      if (!Number.isInteger(turns) || turns < 0 || turns > 15) {
        errors.push("weather.defaultTurns must be an integer 0..15");
      }
      validateTypeMultipliers(w.typeMultipliers, "weather.typeMultipliers", errors);
      validateTypeList(w.blockedMoveTypes, "weather.blockedMoveTypes", errors);
      validateTypeList(w.damageImmuneTypes, "weather.damageImmuneTypes", errors);
      if (
        w.endTurnDamageFraction !== undefined
        && (typeof w.endTurnDamageFraction !== "number"
          || w.endTurnDamageFraction < -0.5
          || w.endTurnDamageFraction > 0.5)
      ) {
        errors.push("weather.endTurnDamageFraction must be between -0.5 and 0.5");
      }
      if (w.weatherBallType !== undefined && w.weatherBallType !== "" && !VALID_TYPES.has(String(w.weatherBallType))) {
        errors.push(`weather.weatherBallType "${String(w.weatherBallType)}" is invalid`);
      }
    } else {
      errors.push("weather config is required");
    }
  } else if (kind === "terrain") {
    if (BUILTIN_TERRAIN_KEYS.has(enumKey)) {
      errors.push(`enumKey "${enumKey}" collides with a built-in TerrainType`);
    }
    const id = Number(raw.id);
    if (!Number.isInteger(id) || id < CUSTOM_TERRAIN_ID_MIN || id > CUSTOM_TERRAIN_ID_MAX) {
      errors.push(`terrain id must be an integer in ${CUSTOM_TERRAIN_ID_MIN}..${CUSTOM_TERRAIN_ID_MAX}`);
    }
    const t = raw.terrain;
    if (isPlainObject(t)) {
      const turns = Number(t.defaultTurns ?? 5);
      if (!Number.isInteger(turns) || turns < 0 || turns > 15) {
        errors.push("terrain.defaultTurns must be an integer 0..15");
      }
      validateTypeMultipliers(t.typeMultipliers, "terrain.typeMultipliers", errors);
      validateTypeList(t.damageImmuneTypes, "terrain.damageImmuneTypes", errors);
      if (
        t.endTurnDamageFraction !== undefined
        && (typeof t.endTurnDamageFraction !== "number"
          || t.endTurnDamageFraction < -0.5
          || t.endTurnDamageFraction > 0.5)
      ) {
        errors.push("terrain.endTurnDamageFraction must be between -0.5 and 0.5");
      }
      if (
        t.terrainPulseType !== undefined
        && t.terrainPulseType !== ""
        && !VALID_TYPES.has(String(t.terrainPulseType))
      ) {
        errors.push(`terrain.terrainPulseType "${String(t.terrainPulseType)}" is invalid`);
      }
    } else {
      errors.push("terrain config is required");
    }
  } else if (kind === "status") {
    const s = raw.status;
    if (!isPlainObject(s) || (s.mode !== "primary" && s.mode !== "volatile")) {
      errors.push('status.mode must be "primary" or "volatile"');
    } else {
      if (s.mode === "primary") {
        if (BUILTIN_STATUS_KEYS.has(enumKey)) {
          errors.push(`enumKey "${enumKey}" collides with a built-in StatusEffect`);
        }
        const id = Number(raw.id);
        if (!Number.isInteger(id) || id < CUSTOM_STATUS_ID_MIN || id > CUSTOM_STATUS_ID_MAX) {
          errors.push(`primary status id must be an integer in ${CUSTOM_STATUS_ID_MIN}..${CUSTOM_STATUS_ID_MAX}`);
        }
      } else if (!enumKey.startsWith(CUSTOM_VOLATILE_PREFIX)) {
        errors.push(`volatile status enumKey must start with "${CUSTOM_VOLATILE_PREFIX}"`);
      }
      validateTypeList(s.immuneTypes, "status.immuneTypes", errors);
      validateTypeList(s.curedByMoveTypes, "status.curedByMoveTypes", errors);
      if (
        s.defaultTurns !== undefined
        && (!Number.isInteger(Number(s.defaultTurns)) || Number(s.defaultTurns) < 0 || Number(s.defaultTurns) > 15)
      ) {
        errors.push("status.defaultTurns must be 0..15");
      }
      if (
        s.maxStacks !== undefined
        && (!Number.isInteger(Number(s.maxStacks)) || Number(s.maxStacks) < 1 || Number(s.maxStacks) > 5)
      ) {
        errors.push("status.maxStacks must be 1..5");
      }
      if (
        s.endTurnDamageFraction !== undefined
        && (typeof s.endTurnDamageFraction !== "number"
          || s.endTurnDamageFraction < -0.5
          || s.endTurnDamageFraction > 0.5)
      ) {
        errors.push("status.endTurnDamageFraction must be between -0.5 and 0.5");
      }
      if (
        s.skipTurnChancePct !== undefined
        && (typeof s.skipTurnChancePct !== "number" || s.skipTurnChancePct < 0 || s.skipTurnChancePct > 100)
      ) {
        errors.push("status.skipTurnChancePct must be 0..100");
      }
      if (
        s.cureOnRollChancePct !== undefined
        && (typeof s.cureOnRollChancePct !== "number" || s.cureOnRollChancePct < 0 || s.cureOnRollChancePct > 100)
      ) {
        errors.push("status.cureOnRollChancePct must be 0..100");
      }
      if (
        s.catchRateMultiplier !== undefined
        && (typeof s.catchRateMultiplier !== "number" || s.catchRateMultiplier < 0.5 || s.catchRateMultiplier > 4)
      ) {
        errors.push("status.catchRateMultiplier must be 0.5..4");
      }
      if (s.statMultipliers !== undefined) {
        if (isPlainObject(s.statMultipliers)) {
          for (const [sk, sv] of Object.entries(s.statMultipliers)) {
            if (!VALID_STATS.has(sk)) {
              errors.push(`status.statMultipliers.${sk}: invalid stat`);
            }
            if (typeof sv !== "number" || !Number.isFinite(sv) || sv < 0.1 || sv > 4) {
              errors.push(`status.statMultipliers.${sk}: multiplier must be 0.1..4`);
            }
          }
        } else {
          errors.push("status.statMultipliers must be an object");
        }
      }
    }
  } else if (kind === "hazard") {
    if (!enumKey.startsWith(CUSTOM_ARENA_PREFIX)) {
      errors.push(`hazard enumKey must start with "${CUSTOM_ARENA_PREFIX}"`);
    }
    const h = raw.hazard;
    if (!isPlainObject(h) || !["entry-hazard", "side-screen", "field-room"].includes(String(h.scope))) {
      errors.push('hazard.scope must be "entry-hazard", "side-screen", or "field-room"');
    } else {
      if (
        h.maxLayers !== undefined
        && (!Number.isInteger(Number(h.maxLayers)) || Number(h.maxLayers) < 1 || Number(h.maxLayers) > 3)
      ) {
        errors.push("hazard.maxLayers must be 1..3");
      }
      if (
        h.defaultTurns !== undefined
        && (!Number.isInteger(Number(h.defaultTurns)) || Number(h.defaultTurns) < 0 || Number(h.defaultTurns) > 15)
      ) {
        errors.push("hazard.defaultTurns must be 0..15");
      }
      if (h.switchInDamageFractions !== undefined) {
        if (!Array.isArray(h.switchInDamageFractions) || h.switchInDamageFractions.length > 3) {
          errors.push("hazard.switchInDamageFractions must be an array of up to 3 fractions");
        } else {
          for (const f of h.switchInDamageFractions) {
            if (typeof f !== "number" || !Number.isFinite(f) || f < 0 || f > 0.5) {
              errors.push("hazard.switchInDamageFractions values must be 0..0.5");
            }
          }
        }
      }
      if (
        h.switchInDamageType !== undefined
        && h.switchInDamageType !== ""
        && !VALID_TYPES.has(String(h.switchInDamageType))
      ) {
        errors.push(`hazard.switchInDamageType "${String(h.switchInDamageType)}" is invalid`);
      }
      validateTypeList(h.absorbedByTypes, "hazard.absorbedByTypes", errors);
      if (h.switchInStatChanges !== undefined) {
        if (isPlainObject(h.switchInStatChanges)) {
          for (const [sk, sv] of Object.entries(h.switchInStatChanges)) {
            if (!VALID_STATS.has(sk)) {
              errors.push(`hazard.switchInStatChanges.${sk}: invalid stat`);
            }
            if (typeof sv !== "number" || !Number.isInteger(sv) || sv < -6 || sv > 6) {
              errors.push(`hazard.switchInStatChanges.${sk}: stage delta must be integer -6..6`);
            }
          }
        } else {
          errors.push("hazard.switchInStatChanges must be an object");
        }
      }
      for (const mk of ["incomingPhysicalMult", "incomingSpecialMult", "speedMult"]) {
        const mv = h[mk];
        if (mv !== undefined && (typeof mv !== "number" || !Number.isFinite(mv) || mv < 0.25 || mv > 4)) {
          errors.push(`hazard.${mk} must be 0.25..4`);
        }
      }
    }
  }

  validateVfx(raw.vfx, errors);

  if (raw.composition !== undefined) {
    if (!Array.isArray(raw.composition)) {
      errors.push("composition must be an array");
    } else if (vocab && raw.composition.length > 0) {
      const aug = catalog ? augmentVocabularyWithCustomConditions(vocab, catalog) : vocab;
      errors.push(...validateCompositionWith(raw.composition, aug, "composition"));
    }
  }

  return { ok: errors.length === 0, errors };
}

export function validateCustomConditionsMap(raw: unknown, vocab?: VocabularyJson): { ok: boolean; errors: string[] } {
  if (!isPlainObject(raw)) {
    return { ok: false, errors: ["Custom conditions catalog must be a JSON object"] };
  }
  const catalog = raw as CustomConditionCatalog;
  const errors: string[] = [];
  const seenIds = new Map<string, string>(); // `${kind}:${id}` -> slug
  const seenKeys = new Map<string, string>(); // `${kind}:${enumKey}` -> slug

  for (const [slug, bp] of Object.entries(catalog)) {
    const check = validateCustomConditionBlueprint(bp, slug, vocab, catalog);
    if (!check.ok) {
      errors.push(...check.errors.map(e => `${slug}: ${e}`));
      continue;
    }
    const typed = bp as CustomConditionBlueprint;
    const keySlot = `${typed.kind}:${typed.enumKey}`;
    if (seenKeys.has(keySlot)) {
      errors.push(`${slug}: duplicate enumKey "${typed.enumKey}" (already used by "${seenKeys.get(keySlot)}")`);
    } else {
      seenKeys.set(keySlot, slug);
    }
    if (typeof typed.id === "number") {
      const idSlot = `${typed.kind}:${typed.id}`;
      if (seenIds.has(idSlot)) {
        errors.push(`${slug}: duplicate ${typed.kind} id #${typed.id} (already used by "${seenIds.get(idSlot)}")`);
      } else {
        seenIds.set(idSlot, slug);
      }
    }
  }
  return { ok: errors.length === 0, errors };
}

export function validateCustomConditionsDelta(
  delta: unknown,
  existing: CustomConditionCatalog = {},
  vocab?: VocabularyJson,
): { ok: true } | { ok: false; error: string } {
  if (!isPlainObject(delta)) {
    return { ok: false, error: "delta must be an object" };
  }
  const merged: Record<string, unknown> = { ...existing };
  for (const [slug, val] of Object.entries(delta)) {
    if (val === null) {
      delete merged[slug];
    } else {
      merged[slug] = val;
    }
  }
  const res = validateCustomConditionsMap(merged, vocab);
  if (!res.ok) {
    return { ok: false, error: res.errors[0] || "invalid custom conditions" };
  }
  return { ok: true };
}
