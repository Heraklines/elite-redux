/*
 * SPDX-FileCopyrightText: 2024-2026 Pagefault Games
 *
 * SPDX-License-Identifier: AGPL-3.0-only
 */

// The gates.json row of one attr (editor/data/gates.json, the Unpack table). One builder for the dump
// (tools/dump-composition-data.test.ts) and for the Unpack twin (unpack-twin.ts), so the rule a twin proves is the rule
// the editor writes.
//
// Unpack replaces the class with `{ when, if, do }` (editor/composition-builder.js unpackInfo): the class's guards,
// feasibility lines and any param the block does not show are dropped. So a row is offered only when its declaration lists
// the row key in `DeclEffect.unpackRows`: a test proves that very row with `expectUnpackRowMatchesClass(key)`
// (unpack-twin.ts), which L0 checks. The honesty check below is a necessary condition, never a sufficient one: a row it
// refuses still opens with that proof (the twin shows the dropped check does not matter for that row), a row it accepts
// stays closed without one. What no battle twin can show (`structuralUnpackCauses`: the banner, fixed damage, a moment
// check, the Endless echo) and `DeclEffect.unpackHold` close a row whatever its proof.
import type { AbAttr } from "#abilities/ab-attrs";
import { allAbilities } from "#data/data-lists";
import { getBinding } from "#data/elite-redux/ability-studio/bindings";
import { readDeclParams } from "#data/elite-redux/ability-studio/build-attr";
import { declRegistry } from "#data/elite-redux/ability-studio/decl-registry";
import {
  type ClassDecl,
  type DeclEffect,
  type DeclGateParam,
  type DeclModule,
  effectSettingValues,
} from "#data/elite-redux/ability-studio/define-decl";
import type { CompositionRuleV2 } from "#data/elite-redux/ability-studio/vocabulary/composition-types";
import { getEffect } from "#data/elite-redux/ability-studio/vocabulary/effects";
import { compileCompositionRule } from "#data/elite-redux/ability-studio/vocabulary/evaluate/compile-composition";
import { validateComposition } from "#data/elite-redux/ability-studio/vocabulary/validate-composition";
import { getVocabularyJson } from "#data/elite-redux/ability-studio/vocabulary/vocabulary-json";
import { AVALANCHE_ECHO_EXCLUDED_ATTRS } from "#data/elite-redux/er-endless-rift-runtime";
import { type AttrSite, allAttrSites } from "./sites";

export type Json = Record<string, unknown>;

/**
 * The checks the composition carrier adds in front of every rule of these WHENs (compile-composition.ts MOMENT_GATES), as
 * the guards a class declares when it has the same check. A class without them would gain the check when unpacked.
 */
export const MOMENT_GATE_GUARDS: Readonly<Record<string, readonly string[]>> = {
  "event.after-hit": ["hit-dealt-damage", "hit-connected"],
  "event.after-my-hit": ["hit-connected"],
  "event.on-ko": ["credited-with-the-knock-out"],
  "event.end-of-turn": ["not-fainted"],
};

export const NOT_CARRIED = "the ability has a detail this block does not carry yet";
export const DOES_NOT_FIT = "this ability's settings do not fit the block's choices yet";
export const UNPROVEN = "this rule has not been proven equal to the ability yet";

/** The gates.json key of an attr: "abilityId:attrIndex". */
export function rowKeyOf(site: { readonly abilityId: number; readonly attrIndex: number }): string {
  return `${site.abilityId}:${site.attrIndex}`;
}

/** The same patching recomposeAttr does, so the unpacked gate equals the compiled one. */
function applyGateParams(
  spec: unknown,
  gateParams: readonly DeclGateParam[],
  params: Record<string, unknown>,
  seen: Map<string, number> = new Map(),
): unknown {
  if (typeof spec !== "object" || spec === null) {
    return spec;
  }
  const node = spec as Json;
  for (const key of ["all", "any"] as const) {
    if (Array.isArray(node[key])) {
      return { [key]: (node[key] as unknown[]).map(child => applyGateParams(child, gateParams, params, seen)) };
    }
  }
  if ("not" in node) {
    return { not: applyGateParams(node.not, gateParams, params, seen) };
  }
  const patched = { ...((node.params as Json | undefined) ?? {}) };
  const nth = seen.get(String(node.block)) ?? 0;
  seen.set(String(node.block), nth + 1);
  for (const entry of gateParams) {
    const value = params[entry.param];
    if (node.block !== entry.block || (entry.occurrence !== undefined && entry.occurrence !== nth)) {
      continue;
    }
    if (entry.unusedValue !== undefined && value === entry.unusedValue) {
      return { any: [] };
    }
    if (typeof value === "number") {
      patched[entry.field] = Number((value * (entry.scale ?? 1)).toPrecision(12));
    } else if (typeof value === "string") {
      patched[entry.field] = value;
    }
  }
  return { ...node, params: patched };
}

function isEmptyAll(node: unknown): boolean {
  return (
    typeof node === "object"
    && node !== null
    && Array.isArray((node as Json).all)
    && ((node as Json).all as unknown[]).length === 0
  );
}

/**
 * Why `{ when, if, do: block }` is not plainly the class (empty = it is): a guard or feasibility line of the class the
 * block does not bundle (or one the block adds), a class param that reaches neither a block setting nor the gate. A
 * battle twin of the row may show these do not matter for that row (`unpackRows`); an empty list opens nothing by itself.
 */
export function unpackHonestyCauses(
  decl: ClassDecl,
  effect: DeclEffect,
  params: Readonly<Record<string, unknown>>,
): string[] {
  const causes: string[] = [];
  const block = getEffect(effect.id);
  const blockGuards = block?.guards ?? [];
  const blockFeasibility = block?.feasibility ?? [];
  const momentGuards = MOMENT_GATE_GUARDS[decl.when] ?? [];
  for (const guard of decl.guards) {
    if (!blockGuards.includes(guard) && !momentGuards.includes(guard)) {
      causes.push(`the class checks guard "${guard}", which the block does not bundle`);
    }
  }
  for (const guard of blockGuards) {
    if (!decl.guards.includes(guard)) {
      causes.push(`the block adds guard "${guard}", which the class does not have`);
    }
  }
  for (const line of decl.feasibility) {
    if (!blockFeasibility.includes(line)) {
      causes.push(`the class also requires "${line}", which the block does not bundle`);
    }
  }
  for (const line of blockFeasibility) {
    if (!decl.feasibility.includes(line)) {
      causes.push(`the block also requires "${line}", which the class does not`);
    }
  }
  const consumed = new Set([
    ...(effect.settings === undefined
      ? effect.params
      : effect.settings.flatMap(entry => entry.params ?? (entry.param === undefined ? [] : [entry.param]))),
    ...(decl.gateParams ?? []).map(entry => entry.param),
  ]);
  for (const param of decl.params) {
    if (!consumed.has(param.id)) {
      causes.push(
        `class param "${param.id}" (= ${JSON.stringify(params[param.id])}) is neither a block setting nor written into the gate`,
      );
    }
  }
  return causes;
}

/**
 * What the engine reads off the attr itself, outside canApply and apply, where the composed rule's carrier
 * (compile-composition.ts) differs from the class, plus a moment check the trigger adds that the class does not declare.
 * A battle twin cannot lift these (it shows only what its scenarios run into: a fainted holder that still acts through
 * bypassFaint, a fixed-damage move, an Endless rift), so they close the row even when its key is in `unpackRows`.
 */
export function structuralUnpackCauses(decl: ClassDecl, attr: AbAttr, carrier: AbAttr): string[] {
  const causes: string[] = [];
  const missingMoment = (MOMENT_GATE_GUARDS[decl.when] ?? []).filter(guard => !decl.guards.includes(guard));
  if (missingMoment.length > 0) {
    causes.push(
      `the trigger "${decl.when}" adds its own check (${missingMoment.join(", ")}) that the class does not declare`,
    );
  }
  // The banner shows when a banner-showing attr applies outside a preview, and Endless Avalanche counts those as triggers.
  if (attr.showAbility !== carrier.showAbility) {
    causes.push(
      `the class ${attr.showAbility ? "shows" : "does not show"} the ability banner when it acts, the rule's carrier ${carrier.showAbility ? "does" : "does not"} (showAbility)`,
    );
  }
  const fixedDamage = (x: AbAttr): boolean =>
    "appliesToFixedDamage" in x && typeof x.appliesToFixedDamage === "function" && x.appliesToFixedDamage() === true;
  if (fixedDamage(attr) !== fixedDamage(carrier)) {
    causes.push(
      `the class ${fixedDamage(attr) ? "also" : "does not"} change fixed-damage moves, the rule's carrier ${fixedDamage(carrier) ? "does" : "does not"} (appliesToFixedDamage)`,
    );
  }
  // Endless Ability Echo applies a banner-showing attr twice unless its class NAME contains one of these words.
  const className = attr.constructor.name;
  const carrierName = carrier.constructor.name;
  const echoWords = AVALANCHE_ECHO_EXCLUDED_ATTRS.filter(
    word => className.includes(word) !== carrierName.includes(word),
  );
  if (echoWords.length > 0 && (attr.showAbility || carrier.showAbility)) {
    causes.push(
      `Endless Ability Echo tells the class (${className}) and the rule's carrier (${carrierName}) apart by the name part "${echoWords.join('", "')}": one of them acts twice under the echo, the other once`,
    );
  }
  return causes;
}

export interface GateRowOptions {
  /**
   * Build the composed rule even when the row stays closed (honesty or structural check, hold, no twin proof): the Unpack
   * twin (unpack-twin.ts) needs the very rule it is about to prove. The dump never sets it.
   */
  readonly skipHonesty?: boolean;
}

/** The rule Unpack would write for a row, or the closed row when there is none. */
type ComposedRow =
  | { readonly closed: Json }
  | {
      readonly base: Json;
      readonly rule: CompositionRuleV2;
      /** The attr the game builds from `rule` (compile-composition.ts). */
      readonly carrier: AbAttr;
      readonly params: Record<string, unknown>;
      readonly decl: ClassDecl;
      readonly declEffect: DeclEffect;
    };

function composedRow(site: AttrSite, module: DeclModule | undefined): ComposedRow | undefined {
  if (module === undefined || module.decl.effect === undefined || module.decl.branches !== undefined) {
    return;
  }
  const { decl } = module;
  const declEffect = decl.effect;
  if (declEffect === undefined) {
    return;
  }
  const vocabulary = getVocabularyJson();
  const effectDef = vocabulary.effects.find(effect => effect.id === declEffect.id);
  const whenDef = vocabulary.whens.find(when => when.id === decl.when);
  if (effectDef === undefined || whenDef === undefined) {
    return;
  }
  const base: Json = {
    abilityId: site.abilityId,
    attrIndex: site.attrIndex,
    className: site.className,
    when: decl.when,
    effect: declEffect.id,
  };
  if (whenDef.composable !== true || effectDef.implemented !== true) {
    return {
      closed: {
        ...base,
        unpackable: false,
        reason: "its trigger or its effect is not wired into the block builder yet",
      },
    };
  }
  const attrLevel = (site.attr as unknown as { extraCondition?: unknown }).extraCondition !== undefined;
  const abilityLevel = allAbilities[site.abilityId]?.conditions.length ?? 0;
  if (attrLevel || abilityLevel > 0) {
    return {
      closed: {
        ...base,
        unpackable: false,
        reason: "the ability also has a condition of its own that blocks cannot express yet",
      },
    };
  }
  const params = readDeclParams(module, site.attr) as Record<string, unknown>;
  const ifList: unknown[] = [];
  for (const slot of decl.conditions) {
    const binding = getBinding(site.abilityId, site.attrIndex, slot.slot);
    if (binding === undefined) {
      continue; // an absent optional closure
    }
    if (binding.spec === undefined) {
      // Staff see `reason`; the developer note (closure text, request ids) stays in `detail`.
      return {
        closed: {
          ...base,
          unpackable: false,
          reason: "a condition of this ability has not been rebuilt from blocks yet",
          detail: binding.legacyClosure?.reason ?? "an unmapped condition",
        },
      };
    }
    const spec =
      slot.slot === "gate" && decl.gateParams !== undefined
        ? applyGateParams(binding.spec, decl.gateParams, params)
        : binding.spec;
    if (!isEmptyAll(spec)) {
      ifList.push(spec);
    }
  }
  // The class params fill the block settings through the declaration's settings map (same names when it has none).
  const { settings: doParams, misfits } = effectSettingValues(declEffect, params);
  if (misfits.length > 0) {
    return { closed: { ...base, unpackable: false, reason: DOES_NOT_FIT, detail: misfits.join("; ") } };
  }
  // Offer Unpack only when the editor would accept the rule: the same check the editor runs (settings the block does
  // not have, values that do not fit). Staff see a plain reason; the validator's own message stays in `detail`.
  const doList = [{ block: declEffect.id, ...(Object.keys(doParams).length > 0 ? { params: doParams } : {}) }];
  // gates.json data; validateComposition checks it as the editor does.
  const rule = {
    key: "unpack-check",
    when: { block: decl.when },
    ...(ifList.length > 0 ? { if: ifList } : {}),
    do: doList,
    chance: 100,
  } as CompositionRuleV2;
  const problems = validateComposition([rule]);
  if (problems.length > 0) {
    const blockSettings = new Set(effectDef.params.map(param => param.id));
    const unknownSetting = Object.keys(doParams).some(id => !blockSettings.has(id));
    return {
      closed: {
        ...base,
        unpackable: false,
        reason: unknownSetting ? "this ability uses settings the block does not have yet" : DOES_NOT_FIT,
        detail: problems.join("; "),
      },
    };
  }
  // The game must also build it: a value the validator accepts can still be one the block's runtime refuses.
  let carrier: AbAttr;
  try {
    carrier = compileCompositionRule(rule);
  } catch (error) {
    return { closed: { ...base, unpackable: false, reason: DOES_NOT_FIT, detail: (error as Error).message } };
  }
  return { base, rule, carrier, params, decl, declEffect };
}

/**
 * The structural causes (`structuralUnpackCauses`) of one row, for L0: a declaration may not list a row in `unpackRows`
 * that they close. Empty when the row has no rule to unpack at all (it is closed for another reason).
 */
export function structuralCausesOfRow(site: AttrSite, module: DeclModule): string[] {
  const composed = composedRow(site, module);
  if (composed === undefined || "closed" in composed) {
    return [];
  }
  return structuralUnpackCauses(composed.decl, site.attr, composed.carrier);
}

/** The gates.json row of one attr, or undefined when the declaration has no single effect. */
export function gateRow(
  site: AttrSite,
  module: DeclModule | undefined = declRegistry.get(site.className),
  options: GateRowOptions = {},
): Json | undefined {
  const composed = composedRow(site, module);
  if (composed === undefined || "closed" in composed) {
    return composed?.closed;
  }
  const { base, rule, carrier, params, decl, declEffect } = composed;
  const structural = structuralUnpackCauses(decl, site.attr, carrier);
  // A row is offered only when a twin proves THIS row (its key in `unpackRows`); the honesty check alone never opens one.
  // A structural cause or a hold closes it whatever a twin showed.
  const causes = unpackHonestyCauses(decl, declEffect, params);
  const key = rowKeyOf(site);
  const twinProven = (declEffect.unpackRows ?? []).includes(key);
  if (options.skipHonesty !== true) {
    if (structural.length > 0) {
      return { ...base, unpackable: false, reason: NOT_CARRIED, detail: [...structural, ...causes].join("; ") };
    }
    if (causes.length > 0 && !twinProven) {
      return { ...base, unpackable: false, reason: NOT_CARRIED, detail: causes.join("; ") };
    }
    const held = declEffect.unpackHold?.[key];
    if (held !== undefined) {
      return { ...base, unpackable: false, reason: NOT_CARRIED, detail: `held closed: ${held}` };
    }
    if (!twinProven) {
      return {
        ...base,
        unpackable: false,
        reason: UNPROVEN,
        detail: `no battle proof of this row: its key goes into the declaration's unpackRows once a test calling expectUnpackRowMatchesClass("${key}") passes`,
      };
    }
  }
  return {
    ...base,
    unpackable: true,
    if: rule.if ?? [],
    do: rule.do,
    guards: decl.guards,
    params,
    paramPaths: Object.fromEntries(decl.params.filter(p => p.path !== undefined).map(p => [p.id, p.path])),
  };
}

/** The live attr behind a row key ("abilityId:attrIndex"). */
export function siteOfRow(rowKey: string): AttrSite {
  const match = /^(\d+):(\d+)$/.exec(rowKey);
  if (match === null) {
    throw new Error(`"${rowKey}" is not a row key (abilityId:attrIndex)`);
  }
  const site = allAttrSites().find(
    entry => entry.abilityId === Number(match[1]) && entry.attrIndex === Number(match[2]),
  );
  if (site === undefined) {
    throw new Error(`no attr ${rowKey}`);
  }
  return site;
}
