/*
 * SPDX-FileCopyrightText: 2024-2026 Pagefault Games
 *
 * SPDX-License-Identifier: AGPL-3.0-only
 */

import { ErMoveId } from "../../../enums/er-move-id";
import { MoveId } from "../../../enums/move-id";
import { validateParamValues } from "../ability-studio/vocabulary/params";
import { constantName } from "../ability-studio/vocabulary/player-names";
import { validateCompositionWith } from "../ability-studio/vocabulary/validate-core";
import type { VocabularyJson } from "../ability-studio/vocabulary/vocabulary-json";
import shippedMoves from "../er-custom-moves.json";
import {
  ALL_BATTLE_SAFE_ITEM_EFFECT_IDS,
  CUSTOM_MOVE_ID_MAX,
  CUSTOM_MOVE_ID_MIN,
  type CustomMoveBlueprintV1,
  MOVE_ABILITY_MOMENTS,
  MOVE_AURA_DURATIONS,
  MOVE_AURA_TARGETS,
  MOVE_CATEGORY_NAMES,
  MOVE_CLASS_NAMES,
  MOVE_FLAG_NAMES,
  MOVE_ITEM_TARGETS,
  MOVE_ITEM_TRIGGERS,
  MOVE_TARGET_NAMES,
  MOVE_TYPE_NAMES,
} from "./move-blueprint";
import { MOVE_BLOCK_BY_ID, type MoveParamSchema } from "./move-vocabulary";

export interface MoveValidationResult {
  ok: boolean;
  errors: string[];
  warnings: string[];
}

export type WorkerValidationResult = { ok: true } | { ok: false; error: string };

const SLUG_RE = /^[a-z0-9][a-z0-9_-]{1,47}$/;
const TYPE_SET = new Set<string>(MOVE_TYPE_NAMES);
const CATEGORY_SET = new Set<string>(MOVE_CATEGORY_NAMES);
const CLASS_SET = new Set<string>(MOVE_CLASS_NAMES);
const TARGET_SET = new Set<string>(MOVE_TARGET_NAMES);
const FLAG_SET = new Set<string>(MOVE_FLAG_NAMES);
const MOMENT_SET = new Set<string>(MOVE_ABILITY_MOMENTS);
const AURA_TARGET_SET = new Set<string>(MOVE_AURA_TARGETS);
const AURA_DURATION_SET = new Set<string>(MOVE_AURA_DURATIONS);
const ITEM_TRIGGER_SET = new Set<string>(MOVE_ITEM_TRIGGERS);
const ITEM_TARGET_SET = new Set<string>(MOVE_ITEM_TARGETS);
const SAFE_ITEM_EFFECT_SET = new Set<string>(ALL_BATTLE_SAFE_ITEM_EFFECT_IDS);

function isPlainObject(v: unknown): v is Record<string, unknown> {
  return typeof v === "object" && v !== null && !Array.isArray(v);
}

const HEX_COLOR_RE = /^#[0-9a-fA-F]{6}$/;

/** Compares setting names loosely ("Inverse Room", "inverse_room"). */
function looseName(value: unknown): string {
  return String(value)
    .toUpperCase()
    .replace(/[^A-Z0-9]/g, "")
    .replace(/^ER/, "");
}

const MOVE_IDS = new Set<number>([...Object.values(MoveId), ...Object.values(ErMoveId)] as number[]);

/** "Inverse Room" -> "INVERSE_ROOM", the spelling enum keys and custom move slugs are matched by. */
export function snakeName(name: string): string {
  return name
    .toUpperCase()
    .replace(/[^A-Z0-9]+/g, "_")
    .replace(/^_+|_+$/g, "");
}

/** The id of the built-in (or already registered) move a typed name means. Digit strings are not names. */
export function moveEnumId(name: string): number | undefined {
  const snake = snakeName(name);
  for (const candidate of [name, constantName(name), snake, `ER_${snake}`]) {
    for (const table of [MoveId, ErMoveId] as unknown as Record<string, unknown>[]) {
      if (Object.hasOwn(table, candidate) && typeof table[candidate] === "number") {
        return table[candidate];
      }
    }
  }
}

/** The names and slugs a follow-up can use for the custom moves in `catalog`. */
function customMoveNames(catalog: unknown): string[] {
  return Object.entries(isPlainObject(catalog) ? catalog : {}).flatMap(([slug, bp]) =>
    isPlainObject(bp) && bp.mode === "custom" ? [slug, String(bp.name)].map(snakeName) : [],
  );
}

/** A move setting holds an id (the editor stores a typed one as text), a move name, or a custom move's name or slug. */
function isExistingMove(value: unknown, customNames: readonly string[]): boolean {
  if (typeof value === "number" || (typeof value === "string" && /^\d+$/.test(value.trim()))) {
    const id = Number(value);
    return (id > 0 && MOVE_IDS.has(id)) || (id >= CUSTOM_MOVE_ID_MIN && id <= CUSTOM_MOVE_ID_MAX);
  }
  return typeof value === "string" && ((moveEnumId(value) ?? 0) > 0 || customNames.includes(snakeName(value)));
}

/** Why `value` does not fit the block setting, or `null` when it does. */
function paramProblem(def: MoveParamSchema, value: unknown, customNames: readonly string[]): string | null {
  const options = def.options ?? (def.type === "type" ? MOVE_TYPE_NAMES.map(t => ({ value: t, label: t })) : []);
  const isOption = (v: unknown) =>
    options.some(o => looseName(o.value) === looseName(v) || looseName(o.label) === looseName(v));
  switch (def.type) {
    case "number":
    case "percent":
      return typeof value === "number"
        && Number.isFinite(value)
        && value >= (def.min ?? Number.NEGATIVE_INFINITY)
        && value <= (def.max ?? Number.POSITIVE_INFINITY)
        ? null
        : `must be a number ${def.min ?? ""}..${def.max ?? ""}`;
    case "boolean":
      return typeof value === "boolean" ? null : "must be true or false";
    case "select":
    case "type":
      return isOption(value) ? null : `"${String(value)}" is not one of its options`;
    case "multi-select":
      return Array.isArray(value) && value.every(isOption) ? null : "must be a list of its options";
    case "string":
      // The only text setting is the follow-up's move.
      return isExistingMove(value, customNames) ? null : `there is no move "${String(value)}"`;
  }
}

/** Every condition in a hook's `if` tree must be one the game implements, with settings it accepts. */
function validateHookCondition(node: unknown, path: string, vocabulary: VocabularyJson, errors: string[]): void {
  if (!isPlainObject(node)) {
    errors.push(`${path} must be an object`);
    return;
  }
  if ("not" in node) {
    validateHookCondition(node.not, `${path}.not`, vocabulary, errors);
    return;
  }
  const group = node.all ?? node.any;
  if (group !== undefined) {
    if (!Array.isArray(group)) {
      errors.push(`${path} group must be a list`);
      return;
    }
    group.forEach((child, i) => validateHookCondition(child, `${path}[${i}]`, vocabulary, errors));
    return;
  }
  const def = vocabulary.conditions.find(c => c.id === node.block);
  if (!def) {
    errors.push(`${path}: condition "${String(node.block)}" is not a known condition that can run`);
    return;
  }
  const params = isPlainObject(node.params) ? node.params : undefined;
  errors.push(...validateParamValues(def.id, def.params, params as never).map(message => `${path}: ${message}`));
}

function validateAnimRecolor(raw: unknown, fieldName: string, errors: string[]): void {
  if (raw === undefined || raw === null) {
    return;
  }
  if (!isPlainObject(raw)) {
    errors.push(`${fieldName} must be an object`);
    return;
  }
  if (
    raw.hue !== undefined
    && (typeof raw.hue !== "number" || !Number.isFinite(raw.hue) || raw.hue < -180 || raw.hue > 180)
  ) {
    errors.push(`${fieldName}.hue must be -180..180`);
  }
  if (
    raw.saturate !== undefined
    && (typeof raw.saturate !== "number" || !Number.isFinite(raw.saturate) || raw.saturate < 0 || raw.saturate > 2.5)
  ) {
    errors.push(`${fieldName}.saturate must be 0..2.5`);
  }
  if (
    raw.brightness !== undefined
    && (typeof raw.brightness !== "number"
      || !Number.isFinite(raw.brightness)
      || raw.brightness < 0.3
      || raw.brightness > 2.0)
  ) {
    errors.push(`${fieldName}.brightness must be 0.3..2.0`);
  }
  if (raw.tint !== undefined && raw.tint !== "" && (typeof raw.tint !== "string" || !HEX_COLOR_RE.test(raw.tint))) {
    errors.push(`${fieldName}.tint must be a #rrggbb hex color`);
  }
  if (
    raw.tintStrength !== undefined
    && (typeof raw.tintStrength !== "number"
      || !Number.isFinite(raw.tintStrength)
      || raw.tintStrength < 0
      || raw.tintStrength > 1)
  ) {
    errors.push(`${fieldName}.tintStrength must be 0..1`);
  }
  if (raw.invert !== undefined && typeof raw.invert !== "boolean") {
    errors.push(`${fieldName}.invert must be a boolean`);
  }
  if (
    raw.speed !== undefined
    && (typeof raw.speed !== "number" || !Number.isFinite(raw.speed) || raw.speed < 0.5 || raw.speed > 2.0)
  ) {
    errors.push(`${fieldName}.speed must be 0.5..2.0`);
  }
  if (
    raw.scale !== undefined
    && (typeof raw.scale !== "number" || !Number.isFinite(raw.scale) || raw.scale < 0.5 || raw.scale > 2.0)
  ) {
    errors.push(`${fieldName}.scale must be 0.5..2.0`);
  }
  if (
    raw.angleOffset !== undefined
    && (typeof raw.angleOffset !== "number"
      || !Number.isFinite(raw.angleOffset)
      || raw.angleOffset < -180
      || raw.angleOffset > 180)
  ) {
    errors.push(`${fieldName}.angleOffset must be -180..180`);
  }
  if (
    raw.opacity !== undefined
    && (typeof raw.opacity !== "number" || !Number.isFinite(raw.opacity) || raw.opacity < 0.2 || raw.opacity > 1.0)
  ) {
    errors.push(`${fieldName}.opacity must be 0.2..1.0`);
  }
  if (raw.flipX !== undefined && typeof raw.flipX !== "boolean") {
    errors.push(`${fieldName}.flipX must be a boolean`);
  }
  if (raw.flipY !== undefined && typeof raw.flipY !== "boolean") {
    errors.push(`${fieldName}.flipY must be a boolean`);
  }
  if (raw.additive !== undefined && typeof raw.additive !== "boolean") {
    errors.push(`${fieldName}.additive must be a boolean`);
  }
  if (
    raw.colors !== undefined
    && (!Array.isArray(raw.colors)
      || raw.colors.length < 2
      || raw.colors.length > 6
      || !raw.colors.every(c => typeof c === "string" && HEX_COLOR_RE.test(c)))
  ) {
    errors.push(`${fieldName}.colors must be 2-6 #rrggbb hex colors`);
  }
  if (raw.colorMode !== undefined && raw.colorMode !== "gradient" && raw.colorMode !== "cycle") {
    errors.push(`${fieldName}.colorMode must be "gradient" or "cycle"`);
  }
}

function validateAnimLayers(raw: unknown, fieldName: string, errors: string[]): void {
  if (raw === undefined || raw === null) {
    return;
  }
  if (!Array.isArray(raw) || raw.length === 0 || raw.length > 6) {
    errors.push(`${fieldName} must be an array of 1-6 animation layers`);
    return;
  }
  for (let i = 0; i < raw.length; i++) {
    const layer = raw[i];
    const lp = `${fieldName}[${i}]`;
    if (!isPlainObject(layer)) {
      errors.push(`${lp} must be an object`);
      continue;
    }
    if (
      !Number.isInteger(layer.animSourceMoveId)
      || (layer.animSourceMoveId as number) < 1
      || (layer.animSourceMoveId as number) >= CUSTOM_MOVE_ID_MIN
    ) {
      errors.push(`${lp}.animSourceMoveId must reference an existing built-in move id`);
    }
    if (layer.label !== undefined && (typeof layer.label !== "string" || layer.label.length > 40)) {
      errors.push(`${lp}.label must be a string up to 40 chars`);
    }
    if (
      layer.delayMs !== undefined
      && (typeof layer.delayMs !== "number"
        || !Number.isFinite(layer.delayMs)
        || layer.delayMs < 0
        || layer.delayMs > 3000)
    ) {
      errors.push(`${lp}.delayMs must be 0..3000`);
    }
    if (
      layer.offsetX !== undefined
      && (typeof layer.offsetX !== "number"
        || !Number.isFinite(layer.offsetX)
        || layer.offsetX < -120
        || layer.offsetX > 120)
    ) {
      errors.push(`${lp}.offsetX must be -120..120`);
    }
    if (
      layer.offsetY !== undefined
      && (typeof layer.offsetY !== "number"
        || !Number.isFinite(layer.offsetY)
        || layer.offsetY < -120
        || layer.offsetY > 120)
    ) {
      errors.push(`${lp}.offsetY must be -120..120`);
    }
    validateAnimRecolor(layer.recolor, `${lp}.recolor`, errors);
  }
}

/**
 * `vocabulary` is the Ability Studio vocabulary the hook effect ids and aura rules are checked against. The game
 * passes its live one and the editor worker its bundled copy; without it those ids are not checked. `catalog` holds
 * the other custom moves being checked with this one, so a follow-up can name one that is not shipped yet.
 */
export function validateCustomMoveBlueprint(
  bp: unknown,
  slugKey?: string,
  vocabulary?: VocabularyJson,
  catalog?: unknown,
): MoveValidationResult {
  const errors: string[] = [];
  const warnings: string[] = [];
  if (!isPlainObject(bp)) {
    return { ok: false, errors: ["Move blueprint must be an object"], warnings };
  }
  const m = bp as Partial<CustomMoveBlueprintV1>;

  if (m.version !== 1) {
    errors.push("version must be 1");
  }
  const slug = typeof m.slug === "string" ? m.slug : (slugKey ?? "");
  if (!SLUG_RE.test(slug)) {
    errors.push(`invalid slug "${slug}" (use 2-48 lowercase letters, digits, underscores, or hyphens)`);
  }
  if (slugKey && m.slug && slugKey !== m.slug) {
    errors.push(`slug "${m.slug}" must match map key "${slugKey}"`);
  }
  if (m.mode !== "custom" && m.mode !== "override") {
    errors.push('mode must be "custom" or "override"');
  }
  if (!Number.isInteger(m.id)) {
    errors.push("id must be an integer");
  } else if (m.mode === "custom" && ((m.id as number) < CUSTOM_MOVE_ID_MIN || (m.id as number) > CUSTOM_MOVE_ID_MAX)) {
    errors.push(`custom move id must be ${CUSTOM_MOVE_ID_MIN}-${CUSTOM_MOVE_ID_MAX}`);
  } else if (m.mode === "override" && ((m.id as number) < 1 || (m.id as number) >= CUSTOM_MOVE_ID_MIN)) {
    errors.push(`override move id must be 1-${CUSTOM_MOVE_ID_MIN - 1}`);
  }

  if (typeof m.name !== "string" || m.name.trim().length === 0 || m.name.length > 40) {
    errors.push("name must be 1-40 characters");
  }
  if (typeof m.description !== "string" || m.description.length > 320) {
    errors.push("description must be a string up to 320 characters");
  }
  if (!CLASS_SET.has(String(m.moveClass))) {
    errors.push(`invalid moveClass "${String(m.moveClass)}"`);
  }
  if (!TYPE_SET.has(String(m.type))) {
    errors.push(`invalid type "${String(m.type)}"`);
  }
  if (!CATEGORY_SET.has(String(m.category))) {
    errors.push(`invalid category "${String(m.category)}"`);
  }
  if (!TARGET_SET.has(String(m.target))) {
    errors.push(`invalid target "${String(m.target)}"`);
  }
  if (typeof m.power !== "number" || !Number.isInteger(m.power) || m.power < -1 || m.power > 500) {
    errors.push("power must be an integer -1..500");
  }
  if (typeof m.accuracy !== "number" || !Number.isInteger(m.accuracy) || m.accuracy < -1 || m.accuracy > 100) {
    errors.push("accuracy must be an integer -1 (never-miss) or 1..100");
  }
  if (typeof m.pp !== "number" || !Number.isInteger(m.pp) || m.pp < 1 || m.pp > 64) {
    errors.push("pp must be an integer 1..64");
  }
  if (typeof m.priority !== "number" || !Number.isInteger(m.priority) || m.priority < -7 || m.priority > 6) {
    errors.push("priority must be an integer -7..6");
  }
  if (typeof m.chance !== "number" || !Number.isInteger(m.chance) || m.chance < -1 || m.chance > 100) {
    errors.push("chance must be an integer -1..100");
  }

  if (!Array.isArray(m.flags) || m.flags.length > 32) {
    errors.push("flags must be an array");
  } else {
    for (const f of m.flags) {
      if (!FLAG_SET.has(String(f))) {
        errors.push(`unknown MoveFlag "${String(f)}"`);
      }
    }
  }

  if (
    m.animSourceMoveId !== undefined
    && (!Number.isInteger(m.animSourceMoveId) || m.animSourceMoveId < 1 || m.animSourceMoveId >= CUSTOM_MOVE_ID_MIN)
  ) {
    errors.push("animSourceMoveId must reference an existing built-in move id");
  }
  if (
    m.chargeAnimSourceMoveId !== undefined
    && (!Number.isInteger(m.chargeAnimSourceMoveId)
      || m.chargeAnimSourceMoveId < 1
      || m.chargeAnimSourceMoveId >= CUSTOM_MOVE_ID_MIN)
  ) {
    errors.push("chargeAnimSourceMoveId must reference an existing built-in move id");
  }
  if (m.chargeText !== undefined && (typeof m.chargeText !== "string" || m.chargeText.length > 160)) {
    errors.push("chargeText must be a string up to 160 chars");
  }
  validateAnimLayers(m.animLayers, "animLayers", errors);
  validateAnimLayers(m.chargeAnimLayers, "chargeAnimLayers", errors);

  // Layer 1: nativeBlocks
  const customNames = [
    ...customMoveNames(shippedMoves),
    ...customMoveNames(catalog),
    ...customMoveNames({ [slug]: m }),
  ];
  if (m.nativeBlocks !== undefined) {
    if (!Array.isArray(m.nativeBlocks) || m.nativeBlocks.length > 20) {
      errors.push("nativeBlocks must be an array of up to 20 blocks");
    } else {
      for (let i = 0; i < m.nativeBlocks.length; i++) {
        const b = m.nativeBlocks[i];
        if (!isPlainObject(b) || typeof b.block !== "string" || !MOVE_BLOCK_BY_ID.has(b.block)) {
          errors.push(`nativeBlocks[${i}]: unknown move block "${String((b as { block?: unknown })?.block)}"`);
          continue;
        }
        if (b.params !== undefined && !isPlainObject(b.params)) {
          errors.push(`nativeBlocks[${i}]: params must be an object`);
          continue;
        }
        for (const def of MOVE_BLOCK_BY_ID.get(b.block)!.params) {
          const value = (b.params as Record<string, unknown> | undefined)?.[def.key];
          const problem = value === undefined ? null : paramProblem(def, value, customNames);
          if (problem) {
            errors.push(`nativeBlocks[${i}].${def.key}: ${problem}`);
          }
        }
      }
    }
  }

  validateAnimRecolor(m.animRecolor, "animRecolor", errors);
  validateAnimRecolor(m.chargeAnimRecolor, "chargeAnimRecolor", errors);

  // Layer 2: borrowedAttrs
  if (m.borrowedAttrs !== undefined) {
    if (!Array.isArray(m.borrowedAttrs) || m.borrowedAttrs.length > 16) {
      errors.push("borrowedAttrs must be an array of up to 16 entries");
    } else {
      for (let i = 0; i < m.borrowedAttrs.length; i++) {
        const ref = m.borrowedAttrs[i];
        if (
          !isPlainObject(ref)
          || !Number.isInteger(ref.sourceMoveId)
          || (ref.sourceMoveId as number) < 1
          || (ref.sourceMoveId as number) >= CUSTOM_MOVE_ID_MIN
          || !Number.isInteger(ref.attrIndex)
          || (ref.attrIndex as number) < 0
          || (ref.attrIndex as number) > 64
        ) {
          errors.push(`borrowedAttrs[${i}]: invalid sourceMoveId or attrIndex`);
        }
      }
    }
  }

  // Layer 3: abilityHooks
  if (m.abilityHooks !== undefined) {
    if (!Array.isArray(m.abilityHooks) || m.abilityHooks.length > 16) {
      errors.push("abilityHooks must be an array of up to 16 hooks");
    } else {
      for (let i = 0; i < m.abilityHooks.length; i++) {
        const h = m.abilityHooks[i];
        if (!isPlainObject(h) || !MOMENT_SET.has(String(h.moment))) {
          errors.push(`abilityHooks[${i}]: invalid moment "${String((h as { moment?: unknown })?.moment)}"`);
          continue;
        }
        if (h.chance !== undefined && (!Number.isInteger(h.chance) || h.chance < 1 || h.chance > 100)) {
          errors.push(`abilityHooks[${i}]: chance must be 1..100`);
        }
        if (
          h.powerMultiplier !== undefined
          && (typeof h.powerMultiplier !== "number" || h.powerMultiplier < 0.1 || h.powerMultiplier > 10)
        ) {
          errors.push(`abilityHooks[${i}]: powerMultiplier must be 0.1..10`);
        }
        if (
          h.priorityDelta !== undefined
          && (!Number.isInteger(h.priorityDelta) || h.priorityDelta < -6 || h.priorityDelta > 6)
        ) {
          errors.push(`abilityHooks[${i}]: priorityDelta must be -6..6`);
        }
        if (h.powerAdd !== undefined && (typeof h.powerAdd !== "number" || !Number.isFinite(h.powerAdd))) {
          errors.push(`abilityHooks[${i}]: powerAdd must be a number`);
        }
        if (h.guards !== undefined) {
          if (!Array.isArray(h.guards) || h.guards.some(g => typeof g !== "string")) {
            errors.push(`abilityHooks[${i}]: guards must be a list of names`);
          } else if (vocabulary) {
            for (const g of h.guards) {
              if (!vocabulary.guards.some(def => def.id === g)) {
                errors.push(`abilityHooks[${i}]: unknown guard "${g}"`);
              }
            }
          }
        }
        if (h.if !== undefined) {
          if (!Array.isArray(h.if)) {
            errors.push(`abilityHooks[${i}]: if must be an array`);
          } else if (vocabulary) {
            h.if.forEach((node, j) => validateHookCondition(node, `abilityHooks[${i}].if[${j}]`, vocabulary, errors));
          }
        }
        if (vocabulary && h.do !== undefined) {
          if (Array.isArray(h.do)) {
            for (const ref of h.do) {
              const id = isPlainObject(ref) ? String(ref.block) : "";
              if (!vocabulary.effects.find(e => e.id === id)?.implemented) {
                errors.push(`abilityHooks[${i}]: effect "${id}" is not a known effect that can run`);
              }
            }
          } else {
            errors.push(`abilityHooks[${i}]: do must be an array`);
          }
        }
      }
    }
  }

  // Layer 4: auras
  if (m.auras !== undefined) {
    if (!Array.isArray(m.auras) || m.auras.length > 8) {
      errors.push("auras must be an array of up to 8 auras");
    } else {
      for (let i = 0; i < m.auras.length; i++) {
        const a = m.auras[i];
        if (!isPlainObject(a)) {
          errors.push(`auras[${i}]: must be an object`);
          continue;
        }
        if (typeof a.name !== "string" || a.name.trim().length === 0 || a.name.length > 48) {
          errors.push(`auras[${i}]: name must be 1-48 chars`);
        }
        if (!AURA_TARGET_SET.has(String(a.target))) {
          errors.push(`auras[${i}]: invalid target "${String(a.target)}"`);
        }
        if (!AURA_DURATION_SET.has(String(a.duration))) {
          errors.push(`auras[${i}]: invalid duration "${String(a.duration)}"`);
        }
        if (!ITEM_TRIGGER_SET.has(String(a.trigger))) {
          errors.push(`auras[${i}]: invalid trigger "${String(a.trigger)}"`);
        }
        if (!Array.isArray(a.rules) || a.rules.length === 0 || a.rules.length > 12) {
          errors.push(`auras[${i}]: must contain 1..12 Ability/Item composition rules`);
        } else if (vocabulary) {
          errors.push(...validateCompositionWith(a.rules, vocabulary, `auras[${i}].rules`));
        }
      }
    }
  }

  // Layer 5: itemEffects
  if (m.itemEffects !== undefined) {
    if (!Array.isArray(m.itemEffects) || m.itemEffects.length > 12) {
      errors.push("itemEffects must be an array of up to 12 effects");
    } else {
      for (let i = 0; i < m.itemEffects.length; i++) {
        const ie = m.itemEffects[i];
        if (!isPlainObject(ie)) {
          errors.push(`itemEffects[${i}]: must be an object`);
          continue;
        }
        if (!ITEM_TRIGGER_SET.has(String(ie.trigger))) {
          errors.push(`itemEffects[${i}]: invalid trigger`);
        }
        if (!ITEM_TARGET_SET.has(String(ie.target))) {
          errors.push(`itemEffects[${i}]: invalid target`);
        }
        if (
          !isPlainObject(ie.effect)
          || typeof ie.effect.block !== "string"
          || !SAFE_ITEM_EFFECT_SET.has(ie.effect.block)
        ) {
          errors.push(
            `itemEffects[${i}]: item effect "${String((ie.effect as { block?: unknown })?.block)}" is not in the battle-safe allowlist`,
          );
        }
      }
    }
  }

  // Optional learnsets
  if (m.learnsetAssignments !== undefined) {
    if (isPlainObject(m.learnsetAssignments)) {
      const la = m.learnsetAssignments;
      if (la.levelUp !== undefined) {
        if (!Array.isArray(la.levelUp) || la.levelUp.length > 200) {
          errors.push("learnsetAssignments.levelUp must be up to 200 entries");
        } else {
          for (const row of la.levelUp) {
            if (
              !isPlainObject(row)
              || !Number.isInteger(row.speciesId)
              || !Number.isInteger(row.level)
              || (row.level as number) < 1
              || (row.level as number) > 100
            ) {
              errors.push("learnsetAssignments.levelUp entries need integer speciesId and level 1..100");
              break;
            }
          }
        }
      }
      if (
        la.eggMoves !== undefined
        && (!Array.isArray(la.eggMoves) || la.eggMoves.length > 200 || la.eggMoves.some(id => !Number.isInteger(id)))
      ) {
        errors.push("learnsetAssignments.eggMoves must be up to 200 integer speciesIds");
      }
      if (
        la.tmCompatible !== undefined
        && (!Array.isArray(la.tmCompatible)
          || la.tmCompatible.length > 500
          || la.tmCompatible.some(id => !Number.isInteger(id)))
      ) {
        errors.push("learnsetAssignments.tmCompatible must be up to 500 integer speciesIds");
      }
    } else {
      errors.push("learnsetAssignments must be an object");
    }
  }

  // Non-blocking design lints
  if (m.category !== "STATUS" && m.power === -1) {
    const hasDamageBlock = (m.nativeBlocks ?? []).some(b =>
      [
        "move.fixed-damage",
        "move.level-damage",
        "move.target-half-hp",
        "move.match-hp",
        "move.user-hp-damage",
        "move.ohko",
        "move.user-hp-power",
        "move.target-hp-power",
        "move.weight-power",
        "move.compare-weight-power",
        "move.gyro-ball-power",
        "move.electro-ball-power",
      ].includes(b.block),
    );
    if (!hasDamageBlock && (m.borrowedAttrs?.length ?? 0) === 0) {
      warnings.push("Attacking move has variable (-1) power without a fixed/variable damage block.");
    }
  }
  if (m.category === "STATUS" && (m.power ?? -1) > 0) {
    warnings.push("Status move has positive Base Power — power is ignored for STATUS moves.");
  }
  if ((m.moveClass === "ChargingAttackMove" || m.moveClass === "ChargingSelfStatusMove") && !m.chargeText?.trim()) {
    warnings.push("Charging move has no custom charge message (will use a generic default).");
  }

  return { ok: errors.length === 0, errors, warnings };
}

export function validateCustomMovesDelta(delta: unknown, vocabulary?: VocabularyJson): WorkerValidationResult {
  if (!isPlainObject(delta)) {
    return { ok: false, error: "delta must be an object" };
  }
  const seenIds = new Map<number, string>();
  for (const [key, value] of Object.entries(delta)) {
    if (!SLUG_RE.test(key)) {
      return { ok: false, error: `bad move slug key "${key}"` };
    }
    if (value === null) {
      continue;
    }
    const res = validateCustomMoveBlueprint(value, key, vocabulary, delta);
    if (!res.ok) {
      return { ok: false, error: `${key}: ${res.errors[0]}` };
    }
    const id = (value as CustomMoveBlueprintV1).id;
    const prev = seenIds.get(id);
    if (prev !== undefined) {
      return { ok: false, error: `duplicate move id ${id} on "${prev}" and "${key}"` };
    }
    seenIds.set(id, key);
  }
  return { ok: true };
}
