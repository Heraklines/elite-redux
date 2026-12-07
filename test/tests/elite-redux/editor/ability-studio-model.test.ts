/*
 * SPDX-FileCopyrightText: 2024-2026 Pagefault Games
 *
 * SPDX-License-Identifier: AGPL-3.0-only
 */

// editor/ability-studio-model.js folds the generated editor data (ability-components, instances, vocabulary, blocks,
// gates, species-abilities) into the one object the Ability Studio views read. These tests build it from the
// committed files and check that nothing is lost or invented: every ability and rule is there in order, every rule
// names a block, every condition is a vocabulary condition, and the counts agree with the files they come from.
//
// The model is the browser port of the prototype's build-data.cjs. To compare the two field by field, run that script
// against this tree (it writes data.js next to itself, so copy it to a scratch folder first) and point the test at it:
//   ER_STUDIO_EXPECTED=<scratch>/data.js [ER_STUDIO_STATS=<species-stats.json given to it as ER_USAGE>]
import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { describe, expect, it } from "vitest";

/** The parts of the generated files these tests read (the files are written by the repo's own generators). */
interface ComponentRule {
  readonly parameters?: readonly { readonly path?: string; readonly key?: string }[];
  readonly source: { readonly attrIndex: number; readonly attrType: string };
}
interface ComponentAbility {
  readonly id: number;
  readonly name: string;
  readonly rules: readonly ComponentRule[];
}
interface InstancesFile {
  readonly vocabularyHash: string;
  readonly blocksHash: string;
  readonly coverage: Record<string, number>;
  readonly undeclared: { readonly attrCount: number };
  readonly instances: readonly {
    readonly abilityId: number;
    readonly attrIndex: number;
    readonly block: string;
    readonly bucket: string;
    readonly conditions: Record<string, unknown>;
    readonly legacyClosures: Record<string, string>;
  }[];
}
interface VocabularyFile {
  readonly hash: string;
  readonly whens: readonly { readonly id: string; readonly composable?: boolean }[];
  readonly conditions: readonly { readonly id: string }[];
}
interface BlocksFile {
  readonly hash: string;
  readonly vocabularyHash: string;
  readonly blocks: readonly { readonly id: string; readonly className: string }[];
}
interface GatesFile {
  readonly vocabularyHash: string;
  readonly gates: Record<string, { readonly unpackable?: boolean }>;
}
interface SpeciesSlots {
  readonly ability1?: number;
  readonly ability2?: number;
  readonly hidden?: number;
  readonly innates?: readonly number[];
}

/** The parts of the model (ER_DATA) these tests read. */
interface ModelRule {
  readonly b: number;
  readonly p: readonly (readonly unknown[])[];
  readonly bk: string;
  readonly w?: string;
  readonly h?: string;
  readonly i?: readonly unknown[];
  readonly uf?: { readonly if: unknown };
}
interface ModelAbility {
  readonly id: number;
  readonly n: string;
  readonly r: readonly ModelRule[];
  readonly h: readonly (readonly [string, number])[];
  readonly hn: number;
}
interface ModelBlock {
  readonly c: string;
  readonly dc: number;
  readonly rng?: string;
  readonly tpl?: string | null;
  readonly ps?: readonly { readonly id: string; readonly path?: string }[];
}
interface ModelWhen {
  readonly id: string;
  readonly station?: string;
  readonly lane?: string;
}
interface StudioData {
  readonly meta: Record<string, unknown>;
  readonly whens: readonly ModelWhen[];
  readonly blocks: readonly ModelBlock[];
  readonly abilities: readonly ModelAbility[];
  readonly use: Record<string, unknown>;
  readonly stats: unknown;
  readonly [key: string]: unknown;
}

interface ModelApi {
  build(input: object): StudioData;
  consistencyProblem(input: object): string | null;
}

const read = (path: string): string => readFileSync(resolve(process.cwd(), path), "utf8");
// Trusted input: the committed files are written by the repo's generators, whose shapes the interfaces above mirror.
const readJson = <T>(path: string): T => JSON.parse(read(path)) as T;

function loadModel(): ModelApi {
  const module = { exports: {} as ModelApi };
  new Function("module", read("editor/ability-studio-model.js"))(module);
  return module.exports;
}

const model = loadModel();
const components = readJson<ComponentAbility[]>("editor/data/ability-components.json");
const instances = readJson<InstancesFile>("editor/data/instances.json");
const vocabulary = readJson<VocabularyFile>("editor/data/vocabulary.json");
const blocks = readJson<BlocksFile>("editor/data/blocks.json");
const gates = readJson<GatesFile>("editor/data/gates.json");
const speciesAbilities = readJson<Record<string, SpeciesSlots>>("editor/data/species-abilities.json");
const species = readJson<{ readonly id: number; readonly name: string }[]>("editor/data/all-species.json");
const statsFile = process.env.ER_STUDIO_STATS;
const stats: unknown = statsFile ? readJson(statsFile) : null;
const input = { components, instances, vocabulary, blocks, gates, speciesAbilities, species, stats };
// The views read the object as plain data (the prototype loaded it from JSON), so compare it that way.
const data = JSON.parse(JSON.stringify(model.build(input))) as StudioData;

/** Every library condition id in a condition tree ({ block, params } leaves under all / any / not). */
function conditionIds(node: unknown, out: string[] = []): string[] {
  if (Array.isArray(node)) {
    for (const child of node) {
      conditionIds(child, out);
    }
  } else if (node !== null && typeof node === "object") {
    const tree = node as {
      readonly block?: unknown;
      readonly all?: unknown;
      readonly any?: unknown;
      readonly not?: unknown;
    };
    if (typeof tree.block === "string") {
      out.push(tree.block);
    }
    conditionIds(tree.all, out);
    conditionIds(tree.any, out);
    conditionIds(tree.not, out);
  }
  return out;
}

const ruleKeyOf = (abilityId: number, rule: ComponentRule): string => `${abilityId}:${rule.source.attrIndex}`;

describe("Ability Studio model (editor/ability-studio-model.js)", () => {
  it("reads files generated from one library", () => {
    expect(model.consistencyProblem(input)).toBeNull();
    expect(model.consistencyProblem({ ...input, gates: { ...gates, vocabularyHash: "stale" } })).toContain(
      "gates.json",
    );
    expect(data.meta.vocabularyHash).toBe(vocabulary.hash);
    expect(data.meta.blocksHash).toBe(blocks.hash);
  });

  it("keeps every ability and every rule, in the order of ability-components.json", () => {
    expect(data.abilities.map(ability => ability.id)).toEqual(components.map(ability => ability.id));
    components.forEach((ability, index) => {
      const out = data.abilities[index];
      expect(out.n, `${ability.id}`).toBe(ability.name);
      expect(out.r, `${ability.id}`).toHaveLength(ability.rules.length);
      ability.rules.forEach((rule, ruleIndex) => {
        // The settings of a rule are its component parameters, one for one.
        expect(
          out.r[ruleIndex].p.map(setting => setting[0]),
          ruleKeyOf(ability.id, rule),
        ).toEqual((rule.parameters ?? []).map(param => param.path || param.key));
      });
    });
  });

  it("maps every rule to a block, and every rule with a declaration to its declared block", () => {
    const classById = new Map(blocks.blocks.map(block => [block.id, block.className]));
    const instanceByKey = new Map(instances.instances.map(entry => [`${entry.abilityId}:${entry.attrIndex}`, entry]));
    let undeclared = 0;
    components.forEach((ability, index) => {
      ability.rules.forEach((rule, ruleIndex) => {
        const key = ruleKeyOf(ability.id, rule);
        const row = data.abilities[index].r[ruleIndex];
        const block = data.blocks[row.b];
        expect(block, key).toBeDefined();
        const instance = instanceByKey.get(key);
        if (instance === undefined) {
          undeclared++;
          expect(block.dc, key).toBe(0);
          expect(block.c, key).toBe(rule.source.attrType);
        } else {
          expect(block.dc, key).toBe(1);
          expect(block.c, key).toBe(classById.get(instance.block));
          expect(row.bk, key).toBe(instance.bucket);
        }
        // A rule hangs on a vocabulary moment, or on the block's own moment label outside the vocabulary.
        expect(row.w !== undefined || typeof row.h === "string", key).toBe(true);
      });
    });
    expect(undeclared).toBe(instances.undeclared.attrCount);
    expect(data.meta.declaredBlocks).toBe(blocks.blocks.length);
  });

  it("names only vocabulary conditions and moments, in the rules and in the Unpack rows", () => {
    const known = new Set(vocabulary.conditions.map(condition => condition.id));
    const whenIds = new Set(vocabulary.whens.map(when => when.id));
    const unknown = new Set<string>();
    let conditions = 0;
    for (const ability of data.abilities) {
      for (const row of ability.r) {
        for (const id of [...conditionIds(row.i), ...conditionIds(row.uf?.if)]) {
          conditions++;
          if (!known.has(id)) {
            unknown.add(id);
          }
        }
        if (row.w !== undefined && !whenIds.has(row.w)) {
          unknown.add(row.w);
        }
      }
    }
    expect([...unknown]).toEqual([]);
    expect(conditions).toBeGreaterThan(1000);
  });

  it("carries the summary template, param paths and rng of every declared block, and each moment's station", () => {
    for (const block of data.blocks.filter(entry => entry.dc === 1)) {
      expect(["none", "canApply", "apply", "both"], block.c).toContain(block.rng);
      expect(block.tpl === null || typeof block.tpl === "string", block.c).toBe(true);
    }
    const multiscale = data.blocks.find(block => block.c === "ReceivedMoveDamageMultiplierAbAttr");
    expect(multiscale?.ps?.find(param => param.id === "multiplier")?.path).toBe("damageMultiplier");
    expect(multiscale?.tpl).toContain("⟦");
    for (const when of data.whens) {
      expect(["enter", "start", "use", "calc", "land", "ko", "end", "leave", "any"], when.id).toContain(when.station);
      expect(when.lane === undefined || when.lane === "me" || when.lane === "foe", when.id).toBe(true);
    }
  });

  it("counts exactly what the generated files hold", () => {
    const { meta } = data;
    expect(meta.abilities).toBe(components.length);
    expect(meta.rules).toBe(components.reduce((sum, ability) => sum + ability.rules.length, 0));
    expect(meta.rulesWithDeclaration).toBe(instances.instances.length);
    // instances.json counts the rules without a declaration as notStarted too.
    expect(meta.ruleBuckets).toEqual(instances.coverage);
    const ruleKeys = new Set(components.flatMap(ability => ability.rules.map(rule => ruleKeyOf(ability.id, rule))));
    const rows = Object.entries(gates.gates).filter(([key]) => ruleKeys.has(key));
    expect(meta.unpackRows).toBe(rows.length);
    expect(meta.unpackUsable).toBe(rows.filter(([, row]) => row.unpackable === true).length);
    let library = 0;
    let leftovers = 0;
    for (const entry of instances.instances) {
      library += Object.keys(entry.conditions).length;
      leftovers += Object.keys(entry.legacyClosures).length;
    }
    expect(meta.bindingsLibrary).toBe(library);
    expect(meta.bindingsLegacy).toBe(leftovers);
    expect(meta.whens).toBe(vocabulary.whens.length);
    expect(meta.composableWhens).toBe(vocabulary.whens.filter(when => when.composable === true).length);
    expect(meta.abilitiesFull).toBe(
      data.abilities.filter(ability => ability.r.length > 0 && ability.r.every(row => row.bk === "full")).length,
    );
  });

  it("lists who holds each ability from species-abilities.json, each species once", () => {
    const names = new Map(species.map(entry => [String(entry.id), entry.name]));
    const expected = new Map<number, number>();
    for (const slots of Object.values(speciesAbilities)) {
      const ids = new Set<number>();
      for (const id of [slots.ability1, slots.ability2, slots.hidden, ...(slots.innates ?? [])]) {
        if (id !== undefined && id !== 0) {
          ids.add(id);
        }
      }
      for (const id of ids) {
        expected.set(id, (expected.get(id) ?? 0) + 1);
      }
    }
    for (const ability of data.abilities) {
      expect(ability.hn, `${ability.id}`).toBe(expected.get(ability.id) ?? 0);
      expect(ability.h.length).toBe(Math.min(ability.hn, 80));
    }
    const [speciesId] = Object.entries(speciesAbilities).find(([, slots]) => slots.ability1 === 22) ?? [""];
    const intimidate = data.abilities.find(ability => ability.id === 22);
    expect(intimidate?.h).toContainEqual([names.get(speciesId) ?? speciesId, 1]);
  });

  it("leaves the usage panel empty without the statistics file", () => {
    const empty = model.build({ ...input, stats: null });
    expect(empty.use).toEqual({});
    expect(empty.stats).toBeNull();
  });

  const expectedFile = process.env.ER_STUDIO_EXPECTED;
  it.skipIf(!expectedFile)("equals the prototype's build-data.cjs output field by field", () => {
    const window: { ER_DATA?: StudioData } = {};
    new Function("window", readFileSync(expectedFile as string, "utf8"))(window);
    const expected = window.ER_DATA as StudioData;

    const { generated: _a, ...meta } = data.meta;
    const { generated: _b, ...expectedMeta } = expected.meta;
    expect(meta).toEqual(expectedMeta);

    for (const key of ["conds", "effects", "guards", "slots", "opts", "use", "stats"]) {
      expect(data[key], key).toEqual(expected[key]);
    }
    // The repo adds the station and lane of each moment.
    expect(data.whens.map(({ station: _s, lane: _l, ...when }) => when)).toEqual(expected.whens);

    // build-data.cjs read decl files with stubbed imports: its block batch is dropped, and a summary that calls a
    // helper on a param printed the helper's name ("statWords()") where blocks.json now has the ⟦param⟧ hole.
    expect(data.blocks).toHaveLength(expected.blocks.length);
    const hole = /⟦[A-Za-z0-9_]+⟧/g;
    data.blocks.forEach((block, index) => {
      const { batch: _batch, tpl: expectedTpl, ...theirs } = expected.blocks[index] as ModelBlock & { batch?: string };
      const { tpl, ...mine } = block;
      expect(mine, block.c).toEqual(theirs);
      if (tpl !== expectedTpl) {
        expect(expectedTpl, block.c).toMatch(/[A-Za-z]+\(\)/);
        expect(tpl?.replace(hole, "#"), block.c).toBe(expectedTpl?.replace(hole, "#").replace(/[A-Za-z]+\(\)/g, "#"));
      }
    });

    // Holders came from the stats site's dex-detail.json there and from species-abilities.json here (checked above).
    expect(data.abilities.map(ability => ability.id)).toEqual(expected.abilities.map(ability => ability.id));
    const sample = data.abilities.filter(
      (ability, index) => index % 20 === 0 || [22, 26, 49, 136, 5461].includes(ability.id),
    );
    expect(sample.length).toBeGreaterThan(60);
    for (const ability of sample) {
      const { h: _h, hn: _hn, ...mine } = ability;
      const { h: _eh, hn: _ehn, ...theirs } = expected.abilities.find(entry => entry.id === ability.id) as ModelAbility;
      expect(mine, `${ability.id}`).toEqual(theirs);
    }
  });
});
