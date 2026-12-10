/*
 * SPDX-FileCopyrightText: 2024-2026 Pagefault Games
 *
 * SPDX-License-Identifier: AGPL-3.0-only
 */

/**
 * Boot loader for Condition Studio (`er-custom-conditions.json`).
 * MUST run BEFORE Custom Abilities, Custom Items, Custom Moves, and Custom
 * Encounters so every custom Weather, Terrain, Status, and Field/Side Hazard
 * resolves seamlessly as a first-class parameter across all studios!
 */

import type { AbAttr } from "#abilities/ab-attrs";
import { globalScene } from "#app/global-scene";
import { TerrainType } from "#data/terrain";
import { ArenaTagType } from "#enums/arena-tag-type";
import { BattlerTagType } from "#enums/battler-tag-type";
import { StatusEffect } from "#enums/status-effect";
import { WeatherType } from "#enums/weather-type";
import type { AbAttrMap, AbAttrParamMap, AbAttrString } from "#types/ability-types";
import type { CompositionRuleV2 } from "../ability-studio/vocabulary/composition-types";
import { compileComposition } from "../ability-studio/vocabulary/evaluate/compile-composition";
import {
  clearCustomConditionAliases,
  registerCustomConditionAlias,
} from "../ability-studio/vocabulary/evaluate/conditions";
import customConditionsJson from "../er-custom-conditions.json";
import type { CustomConditionBlueprint, CustomConditionCatalog } from "./condition-blueprint";
import {
  clearCustomConditionRegistry,
  collectActiveCustomConditionAttrs,
  registerCompiledCustomCondition,
  registerCustomConditionAttrDispatcher,
} from "./condition-registry";
import { validateCustomConditionBlueprint } from "./validate-condition";

export interface InitCustomConditionsResult {
  registered: number;
  weathers: number;
  terrains: number;
  primaryStatuses: number;
  volatileStatuses: number;
  hazards: number;
  skippedInvalid: number;
  skippedRules: number;
  errors: string[];
}

function compileConditionRules(
  rules: CompositionRuleV2[] | undefined,
  slug: string,
): { attrs: AbAttr[]; skippedRules: number } {
  if (!Array.isArray(rules) || rules.length === 0) {
    return { attrs: [], skippedRules: 0 };
  }
  const attrs: AbAttr[] = [];
  let skippedRules = 0;
  for (const rule of rules) {
    try {
      attrs.push(...compileComposition([rule]));
    } catch (err) {
      skippedRules++;
      console.warn(`[condition-studio] Skipping rule "${rule?.key ?? "unknown"}" on "${slug}":`, err);
    }
  }
  return { attrs, skippedRules };
}

function registerEnumAndAliases(bp: CustomConditionBlueprint): void {
  const aliases = new Set<string>([
    bp.enumKey,
    bp.slug,
    bp.name,
    bp.slug.replace(/-/g, "_"),
    bp.name.replace(/\s+/g, "_"),
  ]);
  if (bp.vfx?.badgeLabel?.trim()) {
    aliases.add(bp.vfx.badgeLabel.trim());
  }

  if (bp.kind === "weather" && typeof bp.id === "number") {
    const wt = WeatherType as unknown as Record<string | number, string | number>;
    wt[bp.enumKey] = bp.id;
    wt[bp.id] = bp.enumKey;
    for (const a of aliases) {
      registerCustomConditionAlias(WeatherType, a, bp.id);
    }
  } else if (bp.kind === "terrain" && typeof bp.id === "number") {
    const tt = TerrainType as unknown as Record<string | number, string | number>;
    tt[bp.enumKey] = bp.id;
    tt[bp.id] = bp.enumKey;
    for (const a of aliases) {
      registerCustomConditionAlias(TerrainType, a, bp.id);
    }
  } else if (bp.kind === "status") {
    if (bp.status?.mode === "volatile") {
      const bt = BattlerTagType as unknown as Record<string, string>;
      bt[bp.enumKey] = bp.enumKey;
      for (const a of aliases) {
        registerCustomConditionAlias(BattlerTagType, a, bp.enumKey);
      }
    } else if (typeof bp.id === "number") {
      const st = StatusEffect as unknown as Record<string | number, string | number>;
      st[bp.enumKey] = bp.id;
      st[bp.id] = bp.enumKey;
      for (const a of aliases) {
        registerCustomConditionAlias(StatusEffect, a, bp.id);
      }
    }
  } else if (bp.kind === "hazard") {
    const at = ArenaTagType as unknown as Record<string, string>;
    at[bp.enumKey] = bp.enumKey;
    for (const a of aliases) {
      registerCustomConditionAlias(ArenaTagType, a, bp.enumKey);
    }
  }
}

function dispatchConditionAttrs<T extends AbAttrString>(
  attrType: T,
  params: AbAttrParamMap[T],
  attrFilter: (attr: AbAttrMap[T]) => boolean = () => true,
  _messages?: string[],
): void {
  const pokemon = params?.pokemon;
  if (!pokemon) {
    return;
  }
  const arena = globalScene?.arena;
  const attrs = collectActiveCustomConditionAttrs(pokemon, arena);
  if (attrs.length === 0) {
    return;
  }
  for (const attr of attrs) {
    if (!attr.is(attrType)) {
      continue;
    }
    const typed = attr as AbAttrMap[T];
    if (!attrFilter(typed)) {
      continue;
    }
    const cond = typed.getCondition();
    if (cond && !cond(pokemon)) {
      continue;
    }
    if (!typed.canApply(params as never)) {
      continue;
    }
    typed.apply(params as never);
  }
}

export function initCustomConditions(
  raw: unknown = customConditionsJson,
  options: { reset?: boolean } = { reset: true },
): InitCustomConditionsResult {
  const result: InitCustomConditionsResult = {
    registered: 0,
    weathers: 0,
    terrains: 0,
    primaryStatuses: 0,
    volatileStatuses: 0,
    hazards: 0,
    skippedInvalid: 0,
    skippedRules: 0,
    errors: [],
  };

  if (options.reset !== false) {
    clearCustomConditionRegistry();
    clearCustomConditionAliases();
  }
  registerCustomConditionAttrDispatcher(dispatchConditionAttrs);

  if (!raw || typeof raw !== "object" || Array.isArray(raw)) {
    return result;
  }
  const catalog = raw as CustomConditionCatalog;

  // Pass 1: validate & register enum keys/aliases FIRST so conditions can reference EACH OTHER in V2 rules!
  const validEntries: CustomConditionBlueprint[] = [];
  const seenIds = new Set<string>();
  const seenKeys = new Set<string>();

  for (const [slug, bp] of Object.entries(catalog)) {
    if (!bp || typeof bp !== "object" || bp.enabled === false) {
      continue;
    }
    const check = validateCustomConditionBlueprint(bp, slug);
    if (!check.ok) {
      result.skippedInvalid++;
      result.errors.push(`${slug}: ${check.errors.join("; ")}`);
      console.warn(`[condition-studio] Skipping invalid condition "${slug}":`, check.errors);
      continue;
    }
    const keySlot = `${bp.kind}:${bp.enumKey}`;
    const idSlot = typeof bp.id === "number" ? `${bp.kind}:${bp.id}` : null;
    if (seenKeys.has(keySlot) || (idSlot && seenIds.has(idSlot))) {
      result.skippedInvalid++;
      result.errors.push(`${slug}: duplicate key/id`);
      continue;
    }
    seenKeys.add(keySlot);
    if (idSlot) {
      seenIds.add(idSlot);
    }
    registerEnumAndAliases(bp);
    registerCompiledCustomCondition({ blueprint: bp, attrs: [] });
    validEntries.push(bp);
  }

  // Pass 2: compile V2 composition rules with all custom condition aliases already registered!
  for (const bp of validEntries) {
    const compiled = compileConditionRules(bp.composition, bp.slug);
    result.skippedRules += compiled.skippedRules;
    registerCompiledCustomCondition({ blueprint: bp, attrs: compiled.attrs });
    result.registered++;
    if (bp.kind === "weather") {
      result.weathers++;
    } else if (bp.kind === "terrain") {
      result.terrains++;
    } else if (bp.kind === "status") {
      if (bp.status?.mode === "volatile") {
        result.volatileStatuses++;
      } else {
        result.primaryStatuses++;
      }
    } else if (bp.kind === "hazard") {
      result.hazards++;
    }
  }

  return result;
}
