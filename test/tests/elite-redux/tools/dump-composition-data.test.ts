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
// the rule a twin proves is the rule written here. A row is offered only when its key is in the declaration's
// `unpackRows` (a test proves that row with `expectUnpackRowMatchesClass`, which L0 checks); the honesty check is a
// necessary condition, never a sufficient one.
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
  structuralCausesOfRow,
  UNPROVEN,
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

  it("offers Unpack only where a twin proves that very row, however plainly the class is the block", () => {
    // Filter: "multiply damage taken by 0.65 when the move is super effective" is the whole class, so the honesty check
    // passes; without its key in unpackRows the row is still closed, with the plain "not proven" reason.
    const site = siteOf(AbilityId.FILTER, 0);
    const module = declRegistry.get(site.className);
    const effect = module?.decl.effect;
    if (module === undefined || effect === undefined) {
      throw new Error("Filter's class has no declaration with an effect");
    }
    const params = readDeclParams(module, site.attr) as Record<string, unknown>;
    expect(unpackHonestyCauses(module.decl, effect, params)).toEqual([]);
    const unproven: DeclModule = { ...module, decl: { ...module.decl, effect: { ...effect, unpackRows: [] } } };
    const closed = gateRow(site, unproven);
    expect(closed).toMatchObject({ unpackable: false, reason: UNPROVEN });
    expect(closed?.detail).toContain('expectUnpackRowMatchesClass("111:0")');
    const proven: DeclModule = { ...module, decl: { ...module.decl, effect: { ...effect, unpackRows: ["111:0"] } } };
    expect(gateRow(site, proven)).toMatchObject({ unpackable: true });
    // A hold gives the unproven row its own reason instead.
    const held: DeclModule = {
      ...module,
      decl: { ...module.decl, effect: { ...effect, unpackRows: [], unpackHold: { "111:0": "no scenario acts" } } },
    };
    expect(gateRow(site, held)).toMatchObject({
      unpackable: false,
      reason: NOT_CARRIED,
      detail: "held closed: no scenario acts",
    });
    // DamageReduction 241:2 keeps class checks the block does not list, but its row key is proven by an Unpack twin.
    expect(gateRow(siteOf(241, 2))).toMatchObject({ unpackable: true, className: "DamageReductionAbAttr" });
  });

  it("a twin opens only the row keys it proved, never the rest of the class", () => {
    const proven = siteOf(241, 2);
    const other = siteOf(5010, 0);
    const module = declRegistry.get(proven.className);
    const effect = module?.decl.effect;
    if (module === undefined || effect === undefined || other.className !== proven.className) {
      throw new Error("DamageReductionAbAttr has no declaration with an effect, or 5010:0 is another class");
    }
    const claiming = (unpackRows: readonly string[]): DeclModule => ({
      ...module,
      decl: { ...module.decl, effect: { ...effect, unpackRows } },
    });
    const onlyProven = claiming([rowKeyOf(proven)]);
    expect(gateRow(proven, onlyProven)).toMatchObject({ unpackable: true });
    expect(gateRow(other, onlyProven)).toMatchObject({ unpackable: false, reason: NOT_CARRIED });
    expect(gateRow(proven, claiming([]))).toMatchObject({ unpackable: false, reason: NOT_CARRIED });
    // The twin itself builds the rule it is about to prove, proven or not; the dump never does.
    expect(gateRow(other, onlyProven, { skipHonesty: true })).toMatchObject({
      unpackable: true,
      do: [{ block: "effect.multiply-damage-taken" }],
    });
  });

  it("keeps a row closed for what no twin can show, even when its key is in unpackRows", () => {
    /** The row of `rowKey` with its key claimed as twin-proven, and the structural causes L0 reports for it. */
    const claimed = (rowKey: string): { row: Json | undefined; causes: string[] } => {
      const site = siteOfRow(rowKey);
      const module = declRegistry.get(site.className);
      const effect = module?.decl.effect;
      if (module === undefined || effect === undefined) {
        throw new Error(`${rowKey}: ${site.className} has no declaration with an effect`);
      }
      const claiming: DeclModule = { ...module, decl: { ...module.decl, effect: { ...effect, unpackRows: [rowKey] } } };
      return { row: gateRow(site, claiming), causes: structuralCausesOfRow(site, claiming) };
    };
    // Banner: Bitter Drill and Synchronized Current show the ability banner on a real hit; a calc carrier never does.
    for (const rowKey of ["6044:1", "5921:1"]) {
      const { row, causes } = claimed(rowKey);
      expect(row, rowKey).toMatchObject({ unpackable: false, reason: NOT_CARRIED });
      expect(row?.detail, rowKey).toContain("ability banner");
      expect(causes.join("; "), rowKey).toContain("ability banner");
    }
    // Fixed damage: Readied Action's first-turn multiplier also changes fixed-damage moves; the carrier does not.
    const firstTurn = claimed("5278:0");
    expect(firstTurn.row).toMatchObject({ unpackable: false, reason: NOT_CARRIED });
    expect(firstTurn.row?.detail).toContain("fixed-damage moves");
    // Moment: end of turn adds "I am not fainted"; the class has no such check, and a fainted holder can still act.
    const hurt = claimed("5314:0");
    expect(hurt.row).toMatchObject({ unpackable: false, reason: NOT_CARRIED });
    expect(hurt.row?.detail).toContain('the trigger "event.end-of-turn" adds its own check (not-fainted)');
    expect(hurt.causes).not.toEqual([]);
    // Endless Ability Echo: the class's name lacks "PostSummon", so the echo applies it twice; the carrier is a
    // PostSummonAbAttr, which the echo skips.
    const highest = claimed("5068:0");
    expect(highest.row).toMatchObject({ unpackable: false, reason: NOT_CARRIED });
    expect(highest.row?.detail).toContain('name part "PostSummon"');
    // A DamageReduction row a twin proved stays open: nothing structural tells it from its carrier.
    expect(claimed("241:2")).toEqual({ row: expect.objectContaining({ unpackable: true }), causes: [] });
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
        effect: {
          id: "effect.multiply-damage-taken",
          params: ["multiplier", "affectsFixedDamage"],
          settings,
          unpackRows: [rowKeyOf(site)],
        },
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
