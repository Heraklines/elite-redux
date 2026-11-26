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
// The row builder lives in decomp/harness/gate-row.ts, shared with the Unpack twin (decomp/harness/unpack-twin.ts), so
// the rule a twin proves is the rule written here. A row is offered when the class is plainly the block (the honesty
// check), or when its key is in the declaration's `unpackRows` (a test proves that row with
// `expectUnpackRowMatchesClass`, which L0 checks).
import { readDeclParams } from "#data/elite-redux/ability-studio/build-attr";
import { declRegistry } from "#data/elite-redux/ability-studio/decl-registry";
import { type DeclEffect, type DeclModule, effectSettingValues } from "#data/elite-redux/ability-studio/define-decl";
import { getVocabularyJson } from "#data/elite-redux/ability-studio/vocabulary/vocabulary-json";
import { AbilityId } from "#enums/ability-id";
import {
  DOES_NOT_FIT,
  gateRow,
  type Json,
  MOMENT_GATE_GUARDS,
  NOT_CARRIED,
  rowKeyOf,
  siteOfRow,
  unpackHonestyCauses,
} from "#test/tests/elite-redux/decomp/harness/gate-row";
import { allAttrSites } from "#test/tests/elite-redux/decomp/harness/sites";
import { readFileSync, writeFileSync } from "node:fs";
import { describe, expect, it } from "vitest";

const siteOf = (abilityId: number, attrIndex: number) => siteOfRow(`${abilityId}:${attrIndex}`);

describe("tools - dump composition builder data", () => {
  it.skipIf(process.env.ER_SCENARIO !== "1")("writes editor/data/gates.json", () => {
    const gates: Record<string, Json> = {};
    for (const site of allAttrSites()) {
      const row = gateRow(site);
      if (row !== undefined) {
        gates[rowKeyOf(site)] = row;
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

  it("offers Unpack where the class is plainly the block, or a twin proves that very row", () => {
    // Filter: "multiply damage taken by 0.65 when the move is super effective" is the whole class.
    const filter = gateRow(siteOf(AbilityId.FILTER, 0));
    expect(filter).toMatchObject({ unpackable: true });
    expect(filter?.twinProven).toBeUndefined();
    // Drizzle keeps class checks the block does not list, but its row key is proven by an Unpack twin.
    const drizzle = gateRow(siteOf(AbilityId.DRIZZLE, 0));
    expect(drizzle).toMatchObject({ unpackable: true, className: "ErWeatherSummonAbAttr", twinProven: true });
  });

  it("a twin opens only the row keys it proved, never the rest of the class", () => {
    const drizzle = siteOf(AbilityId.DRIZZLE, 0);
    const drought = siteOf(AbilityId.DROUGHT, 0);
    const module = declRegistry.get(drizzle.className);
    const effect = module?.decl.effect;
    if (module === undefined || effect === undefined) {
      throw new Error("Drizzle's class has no declaration with an effect");
    }
    const claiming = (unpackRows: readonly string[]): DeclModule => ({
      ...module,
      decl: { ...module.decl, effect: { ...effect, unpackRows } },
    });
    const onlyDrizzle = claiming([rowKeyOf(drizzle)]);
    expect(gateRow(drizzle, onlyDrizzle)).toMatchObject({ unpackable: true, twinProven: true });
    expect(gateRow(drought, onlyDrizzle)).toMatchObject({ unpackable: false, reason: NOT_CARRIED });
    expect(gateRow(drizzle, claiming([]))).toMatchObject({ unpackable: false, reason: NOT_CARRIED });
    // The twin itself builds the rule it is about to prove, proven or not; the dump never does.
    expect(gateRow(drought, onlyDrizzle, { skipHonesty: true })).toMatchObject({
      unpackable: true,
      do: [{ block: "effect.set-weather", params: { weather: "SUNNY", turns: 8 } }],
    });
    expect(gateRow(drought, onlyDrizzle, { skipHonesty: true })?.twinProven).toBeUndefined();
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
