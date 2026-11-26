/*
 * SPDX-FileCopyrightText: 2024-2026 Pagefault Games
 * SPDX-License-Identifier: AGPL-3.0-only
 */

// Generator of the Unpack table (the writer is NOT a real test) plus the unit tests that pin its rules.
// Run the writer with:
//   ER_SCENARIO=1 npx vitest run test/tests/elite-redux/tools/dump-composition-data.test.ts
// Output (small, committed):
// (vocabulary.json and blocks.json come from dump-catalog.test.ts; this writes only the Unpack table)
//   editor/data/gates.json      - per (abilityId, attrIndex): the library form of the attr's gate, used by "Unpack"
// This only READS the declarations and bindings that humans wrote; it never invents one.
//
// Unpack replaces the class with `{ when, if, do }` (editor/composition-builder.js unpackInfo): the class's guards,
// feasibility lines and any param the block does not show are dropped. So a row is offered only when the class is plainly
// that rule (the honesty check below), or when the declaration names an `unpackTwin`: a test that compares the unpacked
// rule with the class.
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
import { getEffect } from "#data/elite-redux/ability-studio/vocabulary/effects";
import { validateComposition } from "#data/elite-redux/ability-studio/vocabulary/validate-composition";
import { getVocabularyJson } from "#data/elite-redux/ability-studio/vocabulary/vocabulary-json";
import { AbilityId } from "#enums/ability-id";
import { type AttrSite, allAttrSites } from "#test/tests/elite-redux/decomp/harness/sites";
import { readFileSync, writeFileSync } from "node:fs";
import { describe, expect, it } from "vitest";

type Json = Record<string, unknown>;

/**
 * The checks the composition carrier adds in front of every rule of these WHENs (compile-composition.ts MOMENT_GATES), as
 * the guards a class declares when it has the same check. A class without them would gain the check when unpacked.
 */
const MOMENT_GATE_GUARDS: Readonly<Record<string, readonly string[]>> = {
  "event.after-hit": ["hit-dealt-damage", "hit-connected"],
  "event.after-my-hit": ["hit-connected"],
  "event.on-ko": ["credited-with-the-knock-out"],
  "event.end-of-turn": ["not-fainted"],
};

const NOT_CARRIED = "the ability has a detail this block does not carry yet";
const DOES_NOT_FIT = "this ability's settings do not fit the block's choices yet";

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
 * block does not bundle (or one the block adds), a moment check the trigger adds that the class does not declare, a class
 * param that reaches neither a block setting nor the gate.
 */
function unpackHonestyCauses(decl: ClassDecl, effect: DeclEffect, params: Readonly<Record<string, unknown>>): string[] {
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
  const missingMoment = momentGuards.filter(guard => !decl.guards.includes(guard));
  if (missingMoment.length > 0) {
    causes.push(
      `the trigger "${decl.when}" adds its own check (${missingMoment.join(", ")}) that the class does not declare`,
    );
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

/** The gates.json row of one attr, or undefined when the declaration has no single effect. */
function gateRow(site: AttrSite, module: DeclModule | undefined = declRegistry.get(site.className)): Json | undefined {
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
    return { ...base, unpackable: false, reason: "its trigger or its effect is not wired into the block builder yet" };
  }
  const attrLevel = (site.attr as unknown as { extraCondition?: unknown }).extraCondition !== undefined;
  const abilityLevel = allAbilities[site.abilityId]?.conditions.length ?? 0;
  if (attrLevel || abilityLevel > 0) {
    return {
      ...base,
      unpackable: false,
      reason: "the ability also has a condition of its own that blocks cannot express yet",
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
        ...base,
        unpackable: false,
        reason: "a condition of this ability has not been rebuilt from blocks yet",
        detail: binding.legacyClosure?.reason ?? "an unmapped condition",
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
    return { ...base, unpackable: false, reason: DOES_NOT_FIT, detail: misfits.join("; ") };
  }
  // Offer Unpack only when the editor would accept the rule: the same check the editor runs (settings the block does
  // not have, values that do not fit). Staff see a plain reason; the validator's own message stays in `detail`.
  const doList = [{ block: declEffect.id, ...(Object.keys(doParams).length > 0 ? { params: doParams } : {}) }];
  const problems = validateComposition([
    {
      key: "unpack-check",
      when: { block: decl.when },
      ...(ifList.length > 0 ? { if: ifList } : {}),
      do: doList,
      chance: 100,
    },
  ]);
  if (problems.length > 0) {
    const blockSettings = new Set(effectDef.params.map(param => param.id));
    const unknownSetting = Object.keys(doParams).some(id => !blockSettings.has(id));
    return {
      ...base,
      unpackable: false,
      reason: unknownSetting ? "this ability uses settings the block does not have yet" : DOES_NOT_FIT,
      detail: problems.join("; "),
    };
  }
  if (declEffect.unpackTwin === undefined) {
    const causes = unpackHonestyCauses(decl, declEffect, params);
    if (causes.length > 0) {
      return { ...base, unpackable: false, reason: NOT_CARRIED, detail: causes.join("; ") };
    }
  }
  return {
    ...base,
    unpackable: true,
    ...(declEffect.unpackTwin === undefined ? {} : { unpackTwin: declEffect.unpackTwin }),
    if: ifList,
    do: doList,
    guards: decl.guards,
    params,
    paramPaths: Object.fromEntries(decl.params.filter(p => p.path !== undefined).map(p => [p.id, p.path])),
  };
}

function siteOf(abilityId: number, attrIndex: number): AttrSite {
  const site = allAttrSites().find(entry => entry.abilityId === abilityId && entry.attrIndex === attrIndex);
  if (site === undefined) {
    throw new Error(`no attr ${abilityId}:${attrIndex}`);
  }
  return site;
}

describe("tools - dump composition builder data", () => {
  it.skipIf(process.env.ER_SCENARIO !== "1")("writes editor/data/gates.json", () => {
    const gates: Record<string, Json> = {};
    for (const site of allAttrSites()) {
      const row = gateRow(site);
      if (row !== undefined) {
        gates[`${site.abilityId}:${site.attrIndex}`] = row;
      }
    }
    writeFileSync(
      "editor/data/gates.json",
      `${JSON.stringify({ schemaVersion: 1, vocabularyHash: getVocabularyJson().hash, gates }, null, 1)}\n`,
    );
    expect(Object.keys(gates).length).toBeGreaterThan(0);
  });
});

describe("Unpack honesty", () => {
  it("keeps Unpack closed where the unpacked rule is not the class", () => {
    // Thick Fat: the class halves Fire and Ice damage only; the block alone would halve every hit.
    const thickFat = gateRow(siteOf(AbilityId.THICK_FAT, 0));
    expect(thickFat).toMatchObject({ unpackable: false, reason: NOT_CARRIED });
    expect(thickFat?.detail).toContain('class param "type"');
    // Raging Boxer: only the extra strikes are weaker; the block would weaken every strike.
    const ragingBoxer = gateRow(siteOf(5057, 1));
    expect(ragingBoxer).toMatchObject({
      className: "HitMultiplierPowerAbAttr",
      unpackable: false,
      reason: NOT_CARRIED,
    });
    expect(ragingBoxer?.detail).toContain('class param "extraStrikesOnly"');
    // Effect Spore: the class picks a random spore status for the attacker; the bare block poisons the holder.
    const effectSpore = gateRow(siteOf(AbilityId.EFFECT_SPORE, 0));
    expect(effectSpore).toMatchObject({ className: "EffectSporeAbAttr", unpackable: false, reason: NOT_CARRIED });
    // Seed Sower 269:1 cures the whole party; the block cures the holder. Closed today by its legacy gate, and the
    // honesty check keeps it closed once the gate is rebound.
    const seedSower = siteOf(AbilityId.SEED_SOWER, 1);
    const module = declRegistry.get(seedSower.className);
    expect(module?.decl.effect).toBeDefined();
    if (module?.decl.effect !== undefined) {
      const params = readDeclParams(module, seedSower.attr) as Record<string, unknown>;
      expect(unpackHonestyCauses(module.decl, module.decl.effect, params)).not.toEqual([]);
    }
  });

  it("offers Unpack where the class is plainly the block, or a twin test proves it", () => {
    // Filter: "multiply damage taken by 0.65 when the move is super effective" is the whole class.
    const filter = gateRow(siteOf(AbilityId.FILTER, 0));
    expect(filter).toMatchObject({ unpackable: true });
    expect(filter?.unpackTwin).toBeUndefined();
    // Drizzle keeps class checks the block does not list, but a twin compares the unpacked rule with the class.
    const drizzle = gateRow(siteOf(AbilityId.DRIZZLE, 0));
    expect(drizzle).toMatchObject({ unpackable: true, className: "ErWeatherSummonAbAttr" });
    expect(drizzle?.unpackTwin).toEqual(expect.any(String));
  });

  it("knows every moment check of compile-composition.ts", () => {
    const source = readFileSync(
      "src/data/elite-redux/ability-studio/vocabulary/evaluate/compile-composition.ts",
      "utf8",
    );
    const table = /const MOMENT_GATES[\s\S]*?=\s*\{([\s\S]*?)\n\};/.exec(source);
    expect(table).not.toBeNull();
    const keys = [...(table?.[1] ?? "").matchAll(/^\s*"([^"]+)":/gm)].map(match => match[1]);
    expect(keys.sort()).toEqual(Object.keys(MOMENT_GATE_GUARDS).sort());
  });
});

describe("Unpack settings map (DeclEffect.settings)", () => {
  const effect = (settings: DeclEffect["settings"], params: string[]): DeclEffect => ({
    id: "effect.multiply-damage-taken",
    params,
    ...(settings === undefined ? {} : { settings }),
  });

  it("keeps same-named settings without a map", () => {
    expect(effectSettingValues(effect(undefined, ["multiplier"]), { multiplier: 0.5, other: 1 })).toEqual({
      settings: { multiplier: 0.5 },
      misfits: [],
    });
  });

  it("renames, scales and offsets, and fills constants", () => {
    const mapped = effectSettingValues(
      effect(
        [
          { setting: "multiplier", param: "reduction", scale: -1, offset: 1 },
          { setting: "affectsFixedDamage", value: false },
        ],
        ["reduction"],
      ),
      { reduction: 0.35 },
    );
    expect(mapped).toEqual({ settings: { multiplier: 0.65, affectsFixedDamage: false }, misfits: [] });
  });

  it("looks values up in a table, before scale and offset; a value missing from the table does not fit", () => {
    const table = effect(
      [{ setting: "denominator", param: "percent", values: { "6.25": 16, "12.5": 8 } }],
      ["percent"],
    );
    expect(effectSettingValues(table, { percent: 6.25 })).toEqual({ settings: { denominator: 16 }, misfits: [] });
    expect(effectSettingValues(table, { percent: 10 }).misfits).toEqual([
      'percent = 10 has no choice in the block setting "denominator"',
    ]);
    const scaled = effect([{ setting: "n", param: "who", values: { Me: 2 }, scale: 3, offset: 1 }], ["who"]);
    expect(effectSettingValues(scaled, { who: "Me" }).settings).toEqual({ n: 7 });
  });

  it("feeds several params into one setting through a table keyed by their joined values", () => {
    const tuple = effect(
      [
        {
          setting: "target",
          params: ["selfTarget", "allOthers"],
          values: { "true|false": "me", "false|false": "the other Pokemon" },
        },
      ],
      ["selfTarget", "allOthers"],
    );
    expect(effectSettingValues(tuple, { selfTarget: true, allOthers: false }).settings).toEqual({ target: "me" });
    expect(effectSettingValues(tuple, { selfTarget: true, allOthers: true }).misfits).toEqual([
      'selfTarget|allOthers = true|true has no choice in the block setting "target"',
    ]);
  });

  it("an accept-list fills nothing and refuses any other value", () => {
    const accept = effect([{ param: "afterDrop", accept: ["NONE"] }], ["afterDrop"]);
    expect(effectSettingValues(accept, { afterDrop: "NONE" })).toEqual({ settings: {}, misfits: [] });
    expect(effectSettingValues(accept, { afterDrop: "FEAR" }).misfits).toEqual([
      "afterDrop = FEAR is not one the block reproduces (NONE)",
    ]);
  });

  it("builds the unpacked do through the map, and a value outside the table closes the row", () => {
    const site = siteOf(AbilityId.FILTER, 0);
    const module = declRegistry.get(site.className);
    if (module === undefined) {
      throw new Error("Filter's class has no declaration");
    }
    const withMap = (settings: NonNullable<DeclEffect["settings"]>): DeclModule => ({
      ...module,
      decl: {
        ...module.decl,
        effect: { id: "effect.multiply-damage-taken", params: ["multiplier", "affectsFixedDamage"], settings },
      },
    });
    const linear = gateRow(
      site,
      withMap([
        { setting: "multiplier", param: "multiplier", scale: -1, offset: 1 },
        { setting: "affectsFixedDamage", param: "affectsFixedDamage" },
      ]),
    );
    expect(linear).toMatchObject({
      unpackable: true,
      do: [{ block: "effect.multiply-damage-taken", params: { multiplier: 0.35, affectsFixedDamage: false } }],
    });
    const table = gateRow(
      site,
      withMap([
        { setting: "multiplier", param: "multiplier", values: { "0.5": 0.5 } },
        { setting: "affectsFixedDamage", param: "affectsFixedDamage" },
      ]),
    );
    expect(table).toMatchObject({ unpackable: false, reason: DOES_NOT_FIT });
    expect(table?.detail).toContain("multiplier = 0.65");
  });
});
