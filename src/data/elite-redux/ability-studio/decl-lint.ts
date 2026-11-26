/*
 * SPDX-FileCopyrightText: 2024-2026 Pagefault Games
 *
 * SPDX-License-Identifier: AGPL-3.0-only
 */

// L0 lint for class declarations (spec section 4): pure functions that return plain-language
// problems, so the same checks serve the registry test, the coverage gate and the catalog generator.

import { namingProblems } from "./decl-naming";
import type { DeclRegistry } from "./decl-registry";
import {
  type ClassDecl,
  constructorArity,
  constructorHasRest,
  type DeclEffect,
  type DeclModule,
  type DeclParam,
} from "./define-decl";
import { getCondition } from "./vocabulary/conditions";
import { UNEXPOSED_DISPATCH_KEYS, UNEXPOSED_WHEN } from "./vocabulary/dispatch-keys";
import { getEffect } from "./vocabulary/effects";
import { getGuard } from "./vocabulary/guards";
import { type ParamValues, validateParamValues, withParamDefaults } from "./vocabulary/params";
import { missingSlots, type SlotId } from "./vocabulary/slots";
import { getWhen, type WhenDef } from "./vocabulary/when-registry";

/** Class names from the class itself up through its ancestors. */
export function classChainNames(ctor: unknown): string[] {
  const chain: string[] = [];
  let current: unknown = ctor;
  while (typeof current === "function" && (current as { name: string }).name) {
    chain.push((current as { name: string }).name);
    current = Object.getPrototypeOf(current);
  }
  return chain;
}

export function dispatchKeysOf(when: WhenDef): string[] {
  return [when.dispatchKey, ...(when.alsoDispatchKeys ?? []), ...(when.flagKeys ?? [])].filter(
    (key): key is string => key !== null,
  );
}

const KIND_TO_WHEN_KIND: Readonly<Record<string, WhenDef["kind"]>> = {
  "calc-modifier": "calc",
  "event-effect": "event",
  "while-active": "while-active",
};

/** The summary with every default, and once more for every choice of every list param (so no choice leaks a constant). */
function summariesToCheck(decl: ClassDecl): string[] {
  const baseline = withParamDefaults(
    decl.params.map(param => ({ id: param.id, label: param.label, control: param.control, default: param.default })),
    {},
  );
  const render = (values: ParamValues): string => {
    try {
      return decl.summary(values);
    } catch (error) {
      return `(the summary threw: ${String(error)})`;
    }
  };
  const summaries = [render(baseline)];
  for (const param of decl.params) {
    for (const option of (param.options ?? []).slice(0, 80)) {
      summaries.push(render({ ...baseline, [param.id]: option }));
    }
  }
  return summaries;
}

export function lintDecl(module: DeclModule): string[] {
  const { decl, className, ctor } = module;
  const problems: string[] = [];
  const say = (message: string): void => {
    problems.push(`${className}: ${message}`);
  };

  const when = getWhen(decl.when);
  if (decl.when === UNEXPOSED_WHEN) {
    // LIBRARY-DECISIONS section 5: an exempt class that the engine dispatches only under an unexposed key names no WHEN.
    if (decl.status !== "exempt" || !classChainNames(ctor).some(name => name in UNEXPOSED_DISPATCH_KEYS)) {
      say(`when "${UNEXPOSED_WHEN}" is only for an exempt class whose dispatch key is in UNEXPOSED_DISPATCH_KEYS`);
    }
  } else if (when === undefined) {
    say(`when "${decl.when}" is not in WHEN_REGISTRY`);
  } else {
    const keys = dispatchKeysOf(when);
    if (!classChainNames(ctor).some(name => keys.includes(name))) {
      say(`when "${decl.when}" dispatches ${keys.join(", ")}, none of which is the class or one of its ancestors`);
    }
    const expected = KIND_TO_WHEN_KIND[decl.kind];
    if (expected !== undefined && when.kind !== expected) {
      say(`kind "${decl.kind}" does not fit a "${when.kind}" trigger`);
    }
  }

  const arity = constructorHasRest(ctor) ? Number.POSITIVE_INFINITY : constructorArity(ctor);
  const usedIndices = new Set<number>();
  const claim = (index: number, what: string, optionKey?: string): void => {
    if (!Number.isInteger(index) || index < 0 || index >= arity) {
      say(`${what} points at constructor argument ${index}, but the constructor has ${arity}`);
    }
    // Several params may share one options-object argument, each under its own key.
    if (optionKey === undefined && usedIndices.has(index)) {
      say(`${what} reuses constructor argument ${index}`);
    }
    usedIndices.add(index);
  };
  const optionKeys = new Set<string>();
  for (const param of decl.params) {
    if (param.ctorOption !== undefined) {
      const slotKey = `${param.ctorIndex}.${param.ctorOption}`;
      if (optionKeys.has(slotKey)) {
        say(`param "${param.id}" reuses the option "${param.ctorOption}" of constructor argument ${param.ctorIndex}`);
      }
      optionKeys.add(slotKey);
    }
    claim(param.ctorIndex, `param "${param.id}"`, param.ctorOption);
  }
  for (const condition of decl.conditions) {
    const match = /^ctor:(\d+)$/.exec(condition.slot);
    if (match !== null) {
      claim(Number(match[1]), `condition ${condition.slot}`);
    } else if (condition.slot !== "gate") {
      say(`condition slot "${condition.slot}" must be ctor:N or gate`);
    }
  }
  if (decl.conditions.some(condition => condition.slot === "gate")) {
    const covered = new Set((decl.gateParams ?? []).map(entry => entry.param));
    for (const param of decl.params) {
      if (param.editable && param.path !== undefined && !covered.has(param.id) && param.gateIndependent !== true) {
        say(
          `param "${param.id}" is editable but the gate binding may repeat it as a literal: list it in gateParams, `
            + "or set editable false, or gateIndependent true when only the effect reads it",
        );
      }
    }
  }
  for (const entry of decl.gateParams ?? []) {
    if (!decl.params.some(param => param.id === entry.param && param.editable)) {
      say(`gateParams names "${entry.param}", which is not an editable param`);
    }
  }
  for (const index of Object.keys(decl.fixedCtorArgs ?? {})) {
    claim(Number(index), `fixed argument ${index}`);
  }

  if (decl.params.length === 0 && (decl.noParamsReason ?? "").trim().length < 10) {
    say("has no params and no written reason (noParamsReason)");
  }
  if (decl.synonyms.length < 3) {
    say("needs at least 3 synonyms");
  }
  if (decl.examples.length === 0) {
    say("needs at least 1 example");
  }
  for (const problem of namingProblems({
    label: decl.label,
    summaries: summariesToCheck(decl),
    paramLabels: decl.params.map(param => ({ id: param.id, label: param.label })),
    branchLabels: (decl.branches ?? []).map(branch => branch.label),
    synonyms: decl.synonyms,
    examples: decl.examples,
  })) {
    say(`naming: ${problem}`);
  }

  const defaults = withParamDefaults(
    decl.params.map(param => ({ id: param.id, label: param.label, control: param.control, default: param.default })),
    {},
  );
  const visible = [decl.label, decl.summary(defaults), ...decl.synonyms, ...decl.examples].join("\n");
  const stem = className.replace(/AbAttr$/, "");
  if (visible.includes(className) || (stem.length > 4 && visible.includes(stem))) {
    say("its label, summary, synonyms or examples show the class name");
  }

  const requires = new Set<SlotId>(decl.requires ?? []);
  for (const name of decl.guards) {
    const guard = getGuard(name);
    if (guard === undefined) {
      say(`guard "${name}" is not in the guard registry`);
    } else {
      for (const slot of guard.requires) {
        requires.add(slot);
      }
    }
  }
  for (const effect of [decl.effect, ...(decl.branches ?? []).map(branch => branch.effect)]) {
    if (effect === undefined) {
      continue;
    }
    const def = getEffect(effect.id);
    if (def === undefined) {
      say(`effect "${effect.id}" is not in the effect registry`);
    } else {
      for (const slot of def.requires) {
        requires.add(slot);
      }
    }
    for (const paramId of effect.params) {
      if (!decl.params.some(param => param.id === paramId)) {
        say(`effect "${effect.id}" names param "${paramId}", which the class does not declare`);
      }
    }
    for (const problem of effectSettingsProblems(effect, decl.params)) {
      say(problem);
    }
  }
  for (const condition of decl.conditions) {
    const atom = condition.lib === undefined ? undefined : getCondition(condition.lib);
    if (atom !== undefined) {
      for (const slot of atom.requires) {
        requires.add(slot);
      }
    }
  }
  if (when !== undefined) {
    const provides = decl.provides ?? when.provides;
    const missing = missingSlots([...requires], provides);
    if (missing.length > 0) {
      say(`needs ${missing.join(", ")}, which "${decl.when}" does not provide`);
    }
  }

  if ((decl.kind === "package" || decl.status === "exempt") && decl.notes.trim().length < 20) {
    say("a package or exempt class needs a written reason in notes");
  }
  if (decl.tier === "B" && !decl.conditions.some(condition => condition.slot === "gate")) {
    say("a Tier B class must declare its gate slot");
  }
  return problems;
}

/**
 * The S1 settings map of one effect (define-decl.ts DeclEffectSetting): every entry names declared params of the effect (or
 * is a constant) and a real setting of the block, and every constant and table value is one the block accepts. When the map
 * is present it is the whole story: an effect param no entry reads would silently drop out of the Unpack `do`.
 */
export function effectSettingsProblems(effect: DeclEffect, declParams: readonly DeclParam[]): string[] {
  if (effect.settings === undefined) {
    return [];
  }
  const problems: string[] = [];
  const def = getEffect(effect.id);
  const blockSettings = new Set((def?.params ?? []).map(param => param.id));
  const read = new Set<string>();
  const filled = new Set<string>();
  effect.settings.forEach((entry, index) => {
    const where = `effect "${effect.id}" settings[${index}]`;
    const sources = entry.params ?? (entry.param === undefined ? [] : [entry.param]);
    if (entry.param !== undefined && entry.params !== undefined) {
      problems.push(`${where} names both "param" and "params"; use one`);
    }
    if (entry.params !== undefined && entry.params.length < 2) {
      problems.push(`${where} "params" needs at least two params (use "param" for one)`);
    }
    if (entry.params !== undefined && entry.setting !== undefined && entry.values === undefined) {
      problems.push(
        `${where} feeds several params into one setting, so it needs a "values" table keyed by their joined values`,
      );
    }
    for (const id of sources) {
      read.add(id);
      if (!declParams.some(param => param.id === id)) {
        problems.push(`${where} reads param "${id}", which the class does not declare`);
      } else if (!effect.params.includes(id)) {
        problems.push(`${where} reads param "${id}", which is not in the effect's params`);
      }
    }
    if (sources.length === 0) {
      if (entry.value === undefined) {
        problems.push(`${where} has no source: give "param", "params" or a constant "value"`);
      }
      if (
        entry.values !== undefined
        || entry.scale !== undefined
        || entry.offset !== undefined
        || entry.accept !== undefined
      ) {
        problems.push(`${where} is a constant, so it takes no "values", "scale", "offset" or "accept"`);
      }
    } else if (entry.value !== undefined) {
      problems.push(`${where} has both a param and a constant "value"; use one`);
    }
    if (entry.setting === undefined) {
      if (entry.accept === undefined || sources.length === 0) {
        problems.push(`${where} fills no setting, so it must be an accept-list: a param and its "accept" values`);
      }
      return;
    }
    if (def !== undefined && !blockSettings.has(entry.setting)) {
      problems.push(`${where} fills "${entry.setting}", which is not a setting of the block`);
      return;
    }
    if (filled.has(entry.setting)) {
      problems.push(`${where} fills "${entry.setting}" a second time`);
    }
    filled.add(entry.setting);
    if (def === undefined) {
      return;
    }
    const candidates =
      sources.length === 0 ? [entry.value] : entry.values === undefined ? [] : Object.values(entry.values);
    for (const candidate of candidates) {
      if (candidate === undefined) {
        continue;
      }
      const value =
        typeof candidate === "number" && (entry.scale !== undefined || entry.offset !== undefined)
          ? Number((candidate * (entry.scale ?? 1) + (entry.offset ?? 0)).toPrecision(12))
          : candidate;
      for (const problem of validateParamValues(effect.id, def.params, { [entry.setting]: value })) {
        problems.push(`${where}: ${problem}`);
      }
    }
  });
  for (const id of effect.params) {
    if (!read.has(id)) {
      problems.push(`effect "${effect.id}" lists param "${id}", but no settings entry reads it`);
    }
  }
  return problems;
}

/** The Unpack twin helper (test/tests/elite-redux/decomp/harness/unpack-twin.ts) whose calls prove gates.json rows. */
export const UNPACK_TWIN_HELPER = "expectUnpackRowMatchesClass";

/**
 * Every row key a test proves: the literal first argument of each `expectUnpackRowMatchesClass("<key>"` call (string
 * search, any quote style). Feeds {@linkcode unpackRowProblems}; the caller reads the files, so this module stays free
 * of the file system.
 */
export function provenUnpackRowsOf(sources: readonly string[]): Set<string> {
  const keys = new Set<string>();
  const pattern = new RegExp(`\\b${UNPACK_TWIN_HELPER}\\(\\s*(["'\`])(\\d+:\\d+)\\1`, "g");
  for (const source of sources) {
    for (const match of source.matchAll(pattern)) {
      keys.add(match[2]);
    }
  }
  return keys;
}

/**
 * Every `unpackRows` key must be a row of this class that a test proves with the twin helper, otherwise Unpack would
 * trust a twin nobody runs. `classOfRow` names the class of the live attr behind a key (undefined: no such attr).
 */
export function unpackRowProblems(
  module: DeclModule,
  proven: ReadonlySet<string>,
  classOfRow: (rowKey: string) => string | undefined,
): string[] {
  const { decl, className } = module;
  const problems: string[] = [];
  if (decl.branches !== undefined) {
    if ([decl.effect, ...decl.branches.map(branch => branch.effect)].some(effect => effect?.unpackRows !== undefined)) {
      problems.push(`${className}: lists unpackRows, but Unpack never offers a class with branches`);
    }
    return problems;
  }
  for (const key of decl.effect?.unpackRows ?? []) {
    if (!/^\d+:\d+$/.test(key)) {
      problems.push(`${className}: unpackRows "${key}" is not a row key (abilityId:attrIndex)`);
      continue;
    }
    const owner = classOfRow(key);
    if (owner !== className) {
      problems.push(
        `${className}: unpackRows "${key}" is ${owner === undefined ? "not an attr of the game" : `an attr of ${owner}`}`,
      );
    } else if (!proven.has(key)) {
      problems.push(
        `${className}: unpackRows "${key}" has no test calling ${UNPACK_TWIN_HELPER}("${key}") under test/tests/elite-redux/decomp/`,
      );
    }
  }
  for (const key of Object.keys(decl.effect?.unpackHold ?? {})) {
    const owner = /^\d+:\d+$/.test(key) ? classOfRow(key) : undefined;
    if (owner !== className) {
      problems.push(`${className}: unpackHold "${key}" is not a row of this class`);
    } else if ((decl.effect?.unpackRows ?? []).includes(key)) {
      problems.push(`${className}: "${key}" is both in unpackRows and in unpackHold`);
    }
  }
  return problems;
}

export interface CoverageReport {
  /** Declared names that are not in the live class map. */
  readonly unknown: string[];
  /** Live classes without a declaration. */
  readonly missing: string[];
  readonly declared: number;
  readonly total: number;
}

export function coverageOf(registry: DeclRegistry, liveClasses: Readonly<Record<string, unknown>>): CoverageReport {
  const names = Object.keys(liveClasses);
  const known = new Set(names);
  return {
    unknown: registry
      .all()
      .map(module => module.className)
      .filter(name => !known.has(name)),
    missing: names.filter(name => !registry.has(name)),
    declared: names.filter(name => registry.has(name)).length,
    total: names.length,
  };
}

/**
 * Every AbAttr class that is in use: the `AbilityAttrs` map plus the class of every attr of every
 * registered ability (this is where archetype, per-ability and studio-generated classes show up).
 * Name collisions keep the first class seen; the L0 test reports them.
 */
export function liveAttrClasses(
  abilities: readonly ({ readonly attrs: readonly object[] } | undefined)[],
  mapped: Readonly<Record<string, unknown>>,
): Record<string, unknown> {
  const classes: Record<string, unknown> = { ...mapped };
  for (const ability of abilities) {
    for (const attr of ability?.attrs ?? []) {
      const ctor = attr.constructor;
      if (ctor?.name && !(ctor.name in classes)) {
        classes[ctor.name] = ctor;
      }
    }
  }
  return classes;
}
