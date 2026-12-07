/*
 * SPDX-FileCopyrightText: 2024-2026 Pagefault Games
 *
 * SPDX-License-Identifier: AGPL-3.0-only
 */

import { AbilityAttrs } from "#abilities/ab-attrs";
import {
  ABILITY_STUDIO_CATEGORIES,
  ABILITY_STUDIO_MOVE_FLAGS,
  ABILITY_STUDIO_STATS,
  ABILITY_STUDIO_STATUSES,
  ABILITY_STUDIO_TARGETS,
  ABILITY_STUDIO_TERRAINS,
  ABILITY_STUDIO_TYPES,
  ABILITY_STUDIO_WEATHERS,
} from "#data/elite-redux/ability-studio/ability-blueprint";
import { classChainNames } from "#data/elite-redux/ability-studio/decl-lint";
import { implementedConditionIds } from "#data/elite-redux/ability-studio/vocabulary/evaluate/conditions";
import { implementedEffectIds } from "#data/elite-redux/ability-studio/vocabulary/evaluate/effects";
import { GUARD_EVALUATORS } from "#data/elite-redux/ability-studio/vocabulary/evaluate/guards";
import {
  buildVocabularyJson,
  CATEGORY_OPTIONS,
  CONDITION_REGISTRY,
  EFFECT_ALIASES,
  EFFECT_REGISTRY,
  effectLabelFor,
  GUARD_REGISTRY,
  getEffect,
  getVocabularyJson,
  hashText,
  itemPaletteEffects,
  MOVE_FLAG_OPTIONS,
  missingSlots,
  normalizeEffectRef,
  PALETTE_GROUPS,
  renderTemplate,
  SLOT_IDS,
  STAT_OPTIONS,
  STATUS_OPTIONS,
  stableStringify,
  TARGET_OPTIONS,
  TERRAIN_OPTIONS,
  TYPE_OPTIONS,
  validateComposition,
  validateParamValues,
  WEATHER_OPTIONS,
  WHEN_REGISTRY,
} from "#data/elite-redux/ability-studio/vocabulary/index";
import { effectPaletteProblems } from "#data/elite-redux/ability-studio/vocabulary-lint";
import { mkdirSync, readdirSync, readFileSync, writeFileSync } from "node:fs";
import { dirname, resolve } from "node:path";
import { describe, expect, it } from "vitest";

const VOCABULARY_DIR = resolve(process.cwd(), "src/data/elite-redux/ability-studio/vocabulary");

describe("vocabulary: pure/evaluate split", () => {
  it("keeps the pure part free of game imports, so the editor worker can bundle it", () => {
    const pureFiles = readdirSync(VOCABULARY_DIR).filter(name => name.endsWith(".ts"));
    expect(pureFiles.length).toBeGreaterThan(8);
    for (const file of pureFiles) {
      const imports = [...readFileSync(resolve(VOCABULARY_DIR, file), "utf8").matchAll(/from\s+"([^"]+)"/g)].map(
        match => match[1],
      );
      for (const specifier of imports) {
        expect(specifier.startsWith("./"), `${file} imports ${specifier}; pure files may only import siblings`).toBe(
          true,
        );
        expect(specifier.includes("evaluate"), `${file} imports the evaluate side`).toBe(false);
      }
    }
  });

  it("keeps enum option lists identical to the V1 blueprint lists", () => {
    expect([...TYPE_OPTIONS]).toEqual([...ABILITY_STUDIO_TYPES]);
    expect([...CATEGORY_OPTIONS]).toEqual([...ABILITY_STUDIO_CATEGORIES]);
    expect([...MOVE_FLAG_OPTIONS]).toEqual([...ABILITY_STUDIO_MOVE_FLAGS]);
    expect([...WEATHER_OPTIONS]).toEqual([...ABILITY_STUDIO_WEATHERS]);
    expect([...TERRAIN_OPTIONS]).toEqual([...ABILITY_STUDIO_TERRAINS]);
    expect([...STATUS_OPTIONS]).toEqual([...ABILITY_STUDIO_STATUSES]);
    expect([...STAT_OPTIONS]).toEqual([...ABILITY_STUDIO_STATS]);
    expect([...TARGET_OPTIONS]).toEqual([...ABILITY_STUDIO_TARGETS]);
  });

  it("generates a stable vocabulary.json whose hash ignores key order and detects drift", () => {
    const first = buildVocabularyJson();
    const second = buildVocabularyJson();
    expect(first.hash).toBe(second.hash);
    expect(getVocabularyJson()).toBe(getVocabularyJson());
    expect(stableStringify({ b: 1, a: [2, { d: 1, c: 2 }] })).toBe(stableStringify({ a: [2, { c: 2, d: 1 }], b: 1 }));
    expect(hashText("a")).not.toBe(hashText("b"));
    // The JSON is pure data: a round trip through JSON text changes nothing.
    const { hash, ...body } = first;
    expect(JSON.parse(JSON.stringify(first))).toEqual(JSON.parse(JSON.stringify({ ...body, hash })));
    expect(hash).toBe(hashText(stableStringify(body)));
    expect(first.whens.length).toBe(WHEN_REGISTRY.length);
    expect(first.conditions.length).toBe(CONDITION_REGISTRY.length);
    expect(first.effects.length).toBe(EFFECT_REGISTRY.length);
    expect(first.guards.length).toBe(GUARD_REGISTRY.length);
  });
});

describe("vocabulary.json generator", () => {
  it("writes the pure JSON for the editor worker on request (ER_WRITE_VOCABULARY=<path>), never by default", () => {
    const target = process.env.ER_WRITE_VOCABULARY;
    const json = buildVocabularyJson();
    if (target !== undefined && target !== "") {
      mkdirSync(dirname(resolve(target)), { recursive: true });
      writeFileSync(
        resolve(target),
        `${JSON.stringify(json, null, 2)}
`,
        "utf8",
      );
    }
    // The file the worker bundles must be plain data: it survives a JSON round trip unchanged.
    expect(JSON.parse(JSON.stringify(json))).toEqual(JSON.parse(JSON.stringify(getVocabularyJson())));
    expect(json.slots.map(slot => slot.id)).toEqual([...SLOT_IDS]);
  });
});

describe("vocabulary: registry invariants", () => {
  it("has unique ids in every registry", () => {
    for (const list of [WHEN_REGISTRY, CONDITION_REGISTRY, EFFECT_REGISTRY, GUARD_REGISTRY]) {
      const ids = list.map(entry => entry.id);
      expect(new Set(ids).size).toBe(ids.length);
    }
  });

  it("gives every condition, effect and guard plain-language metadata", () => {
    for (const def of [...CONDITION_REGISTRY, ...EFFECT_REGISTRY]) {
      expect(def.label.length, def.id).toBeGreaterThan(3);
      expect(def.synonyms.length, `${def.id} synonyms`).toBeGreaterThanOrEqual(1);
      expect(def.examples.length, `${def.id} examples`).toBeGreaterThanOrEqual(1);
      for (const slot of def.requires) {
        expect(SLOT_IDS).toContain(slot);
      }
      // {markers} in the label name real params.
      const markers = [...def.label.matchAll(/\{([A-Za-z0-9_]+)\}/g)].map(match => match[1]);
      for (const marker of markers) {
        expect(
          def.params.some(param => param.id === marker),
          `${def.id} label mentions {${marker}} but has no such param`,
        ).toBe(true);
      }
    }
    for (const guard of GUARD_REGISTRY) {
      expect(guard.formula.source).toContain(".ts");
      expect(guard.synonyms.length).toBeGreaterThanOrEqual(1);
    }
  });

  it("keeps param defaults valid against their own schema", () => {
    for (const def of [...CONDITION_REGISTRY, ...EFFECT_REGISTRY]) {
      const defaults = Object.fromEntries(def.params.map(param => [param.id, param.default]));
      expect(validateParamValues(def.id, def.params, defaults), def.id).toEqual([]);
      for (const param of def.params) {
        if (param.control === "select") {
          expect(param.options, `${def.id}.${param.id}`).toContain(param.default);
        }
      }
    }
  });

  it("has a game-side implementation exactly where the registry says there is one", () => {
    const atoms = CONDITION_REGISTRY.filter(def => def.id !== "escape.legacy-closure").map(def => def.id);
    expect(implementedConditionIds()).toEqual([...atoms].sort());
    expect(implementedEffectIds()).toEqual(
      EFFECT_REGISTRY.filter(def => def.implemented)
        .map(def => def.id)
        .sort(),
    );
    expect(Object.keys(GUARD_EVALUATORS).sort()).toEqual(GUARD_REGISTRY.map(guard => guard.id).sort());
  });

  it("only marks a WHEN composable when it dispatches a real class and the effects line up", () => {
    const composable = WHEN_REGISTRY.filter(when => when.composable === true);
    expect(composable.length).toBeGreaterThanOrEqual(80);
    for (const when of composable) {
      expect(when.kind, when.id).not.toBe("while-active");
      expect(when.baseClassOnly, when.id).not.toBe(true);
    }
    for (const when of composable) {
      expect(when.dispatchKey, when.id).not.toBeNull();
      expect(
        classChainNames((AbilityAttrs as Record<string, unknown>)[when.dispatchKey!]).length,
        when.id,
      ).toBeGreaterThan(0);
    }
  });

  it("maps every slot-bearing WHEN to a moveUser source when it provides one", () => {
    for (const when of WHEN_REGISTRY) {
      if (when.provides.includes("moveUser")) {
        expect(getVocabularyJson().whens.find(entry => entry.id === when.id)?.moveUserIs, when.id).toBeDefined();
      }
    }
  });

  it("renders templates and reports missing slots in plain language", () => {
    expect(renderTemplate("{who} is at full HP", { who: "the holder" })).toBe("the holder is at full HP");
    expect(renderTemplate("{unknown}", {})).toBe("{unknown}");
    expect(missingSlots(["damage", "other"], ["holder", "other"])).toEqual(["damage"]);
  });
});

describe("vocabulary: effect palette metadata (Item Studio)", () => {
  it("gives every effect a title and one of the eight palette groups, and dumps the groups into vocabulary.json", () => {
    expect(PALETTE_GROUPS.map(group => group.label)).toEqual([
      "Stats & Damage",
      "Move & Type",
      "Charges & Shields",
      "Status & CC",
      "Healing & HP",
      "Field & Hazards",
      "Items & Switching",
      "Special Rules",
    ]);
    expect(getVocabularyJson().paletteGroups).toEqual(PALETTE_GROUPS);
    expect(effectPaletteProblems()).toEqual([]);
    for (const effect of EFFECT_REGISTRY) {
      expect(effect.title.length, effect.id).toBeGreaterThan(2);
    }
  });

  it("offers 85-95 runnable, non-alias, item-usable effects in the Item Studio palette", () => {
    const palette = itemPaletteEffects();
    const perGroup = Object.fromEntries(
      PALETTE_GROUPS.map(group => [group.id, palette.filter(effect => effect.paletteGroup === group.id).length]),
    );
    console.log(`ITEM PALETTE ${palette.length} ${JSON.stringify(perGroup)}`);
    expect(palette.length).toBeGreaterThanOrEqual(85);
    expect(palette.length).toBeLessThanOrEqual(95);
    for (const group of PALETTE_GROUPS) {
      expect(perGroup[group.id], group.id).toBeGreaterThan(0);
    }
    expect(palette.some(effect => effect.aliasOf !== undefined)).toBe(false);
  });

  it("validates an alias and its canonical form the same way on a fitting trigger", () => {
    for (const id of Object.keys(EFFECT_ALIASES)) {
      const def = getEffect(id)!;
      const when = WHEN_REGISTRY.find(
        entry =>
          entry.composable === true
          && entry.kind === def.kind
          && (def.kind === "event" || entry.modifies === def.modifies)
          && def.requires.every(slot => entry.provides.includes(slot)),
      )!;
      const rule = (ref: { block: string; params?: Record<string, string | number | boolean> }) => [
        { key: "alias-probe", when: { block: when.id }, if: [], do: [ref], chance: 100 },
      ];
      const alias = { block: id, params: {} };
      expect(validateComposition(rule(alias)), id).toEqual([]);
      expect(validateComposition(rule(normalizeEffectRef(alias))), id).toEqual([]);
    }
    // An alias whose value the canonical form cannot hold is refused in both forms.
    const offRange = { block: "effect.multiply-damage-taken", params: { multiplier: 99 } };
    const whenTaken = { block: "calc.damage-taken" };
    expect(validateComposition([{ key: "a", when: whenTaken, if: [], do: [offRange], chance: 100 }])).not.toEqual([]);
  });

  it("picks the label variant that matches the trigger and settings", () => {
    const damage = getEffect("effect.multiply-damage")!;
    expect(effectLabelFor(damage, "calc.damage-taken", { multiplier: 0.5 })).toBe(
      "Multiply damage I take by {multiplier}",
    );
    expect(effectLabelFor(damage, "calc.damage-dealt", {})).toBe("Multiply damage I deal by {multiplier}");
    expect(effectLabelFor(damage, "calc.damage-dealt", { chargeCost: 1 })).toBe(
      "Multiply the damage by {multiplier} for {chargeCost} charges",
    );
    expect(effectLabelFor(damage, "calc.damage-dealt", { mode: "per-consecutive-use" })).toBe(
      "Raise the damage {percentPerStack}% per repeat use",
    );
    const negate = getEffect("effect.negate")!;
    expect(effectLabelFor(negate, "cancel.status", {})).toBe("Block it");
    expect(effectLabelFor(negate, "cancel.status", { chargeCost: 2 })).toBe(
      "Block it by spending {chargeCost} charges",
    );
  });
});
