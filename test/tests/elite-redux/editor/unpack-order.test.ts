/*
 * SPDX-FileCopyrightText: 2024-2026 Pagefault Games
 *
 * SPDX-License-Identifier: AGPL-3.0-only
 */

// "Unpack" must not change the order in which rules of one moment run. The editor moves the unpacked rule from the
// componentRules to the composition, and the game compiles every componentRule before the composition
// (compile-ability-blueprint.ts), so the rule jumps past the later componentRules. Two "raise my stat on entry" rules
// (Intrepid Sword 234:0 Attack, Dauntless Shield 235:0 Defense, both usable Unpack rows of one class) show why that
// matters: the player sees the raises, and their messages, in rule order. The editor's own Unpack path (the button in a
// jsdom studio) is run, and the blueprint is compiled before and after.
import type { AbAttr } from "#abilities/ab-attrs";
import { PostSummonAbAttr } from "#abilities/ab-attrs";
import type { Ability } from "#abilities/ability";
import { allAbilities } from "#data/data-lists";
import { validateAbilityStudioBlueprints } from "#data/elite-redux/ability-studio/ability-blueprint";
import { compileAbilityStudioBlueprint } from "#data/elite-redux/ability-studio/compile-ability-blueprint";
import { Stat } from "#enums/stat";
import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { JSDOM } from "jsdom";
import { describe, expect, it } from "vitest";

type Json = Record<string, unknown>;

const read = (path: string): string => readFileSync(resolve(process.cwd(), path), "utf8");
const INTREPID_SWORD = { abilityId: 234, attrIndex: 0, attrType: "PostSummonStatStageChangeAbAttr" };
const DAUNTLESS_SHIELD = { abilityId: 235, attrIndex: 0, attrType: "PostSummonStatStageChangeAbAttr" };
const MULTISCALE = { abilityId: 136, attrIndex: 0, attrType: "ReceivedMoveDamageMultiplierAbAttr" };

function componentRule(key: string, source: typeof INTREPID_SWORD): Json {
  return {
    key,
    hook: source,
    chance: 100,
    conditionLogic: "all",
    conditions: [{ ...source, kind: "event" }],
    effects: [source],
  };
}

function blueprint(componentRules: Json[]): Json {
  return {
    version: 1,
    id: 29890,
    name: "Unpack Order Probe",
    description: "Two rules that fire at the same moment.",
    generation: 9,
    includes: [],
    mechanics: [],
    componentRules,
    rules: [],
    modifiers: [],
    flags: {},
  };
}

interface Studio {
  init(options: Record<string, unknown>): void;
  renderContent(root: Element): void;
  handleClick(event: { target: Element }): boolean;
  buildDelta(): { delta: Record<string, Json | null>; errors: string[] };
}

const COMPONENTS = JSON.parse(read("editor/data/ability-components.json")) as Json[];

/** Opens `source` in the studio and presses Unpack on component rule `ruleIndex`; undefined when it is refused. */
function unpackInEditor(
  source: Json,
  ruleIndex: number,
  components: Json[] = COMPONENTS,
): { blueprint?: Json; refusal?: string } {
  const dom = new JSDOM("<!doctype html><body><div id='root'></div></body>", { runScripts: "outside-only" });
  dom.window.eval(read("editor/composition-builder.js"));
  dom.window.eval(read("editor/ability-studio.js"));
  const studio = dom.window.erAbilityStudio as Studio;
  const root = dom.window.document.querySelector("#root") as HTMLElement;
  studio.init({
    catalog: JSON.parse(read("editor/data/ability-primitives.json")),
    abilities: [],
    moves: [],
    mechanics: [],
    // The component catalog: the componentRules that stay behind validate against it, and Unpack reads each source
    // ability's entry order and fainted flag from it.
    components,
    blueprints: { probe: structuredClone(source) },
    vocabulary: JSON.parse(read("editor/data/vocabulary.json")),
    blocks: JSON.parse(read("editor/data/blocks.json")),
    gates: JSON.parse(read("editor/data/gates.json")),
    callbacks: { render: () => studio.renderContent(root) },
  });
  studio.renderContent(root);
  const button = root.querySelector(`[data-as-action='unpack-gate'][data-as-component-rule='${ruleIndex}']`);
  if (button === null) {
    const off = root.querySelector(`.cb-unpack-off [data-as-component-rule='${ruleIndex}']`)?.parentElement;
    return { refusal: off?.getAttribute("title") ?? "no Unpack control" };
  }
  studio.handleClick({ target: button });
  const { delta, errors } = studio.buildDelta();
  expect(errors).toEqual([]);
  return { blueprint: delta.probe as Json };
}

function compileAbility(source: Json): Ability {
  const validated = validateAbilityStudioBlueprints({ probe: source } as never);
  expect(validated.errors).toEqual([]);
  return compileAbilityStudioBlueprint(validated.blueprints.probe, id => allAbilities[id]);
}

function compile(source: Json): readonly AbAttr[] {
  return compileAbility(source).attrs;
}

/**
 * The stats each entry rule raises, in compiled order. A componentRule runs a copy of the class (its `stats`); the
 * composition rules are compiled last, in order, so the remaining entry attrs are the composition's rules.
 */
function entryStats(source: Json): string[] {
  const entry = compile(source).filter(attr => attr instanceof PostSummonAbAttr);
  const composed = ((source.composition as Json[] | undefined) ?? []).map(
    rule => ((rule.do as Json[])[0].params as Json).stats as string,
  );
  const fromClasses = entry.filter(attr => "stats" in attr);
  expect(fromClasses.length + composed.length).toBe(entry.length);
  return [
    ...fromClasses.map(attr => (attr as unknown as { stats: readonly Stat[] }).stats.map(stat => Stat[stat]).join(",")),
    ...composed,
  ];
}

describe("Unpack keeps the order of rules that fire at the same moment", () => {
  it("refuses to move a rule past a later rule of the same moment (the raises would show in another order)", () => {
    const source = blueprint([componentRule("intrepid", INTREPID_SWORD), componentRule("dauntless", DAUNTLESS_SHIELD)]);
    expect(entryStats(source)).toEqual(["ATK", "DEF"]);
    const { blueprint: unpacked, refusal } = unpackInEditor(source, 0);
    expect(unpacked).toBeUndefined();
    expect(refusal).toContain("unpacking would change the order of rules that fire at the same moment");
    expect(refusal).toContain('rule "dauntless"');
  });

  it("unpacks the last rule of the moment, and the compiled order stays the same", () => {
    const source = blueprint([componentRule("intrepid", INTREPID_SWORD), componentRule("dauntless", DAUNTLESS_SHIELD)]);
    const { blueprint: unpacked } = unpackInEditor(source, 1);
    expect(unpacked?.componentRules).toEqual([expect.objectContaining(componentRule("intrepid", INTREPID_SWORD))]);
    expect(unpacked?.composition).toEqual([
      expect.objectContaining({
        when: { block: "event.on-entry" },
        do: [expect.objectContaining({ block: "effect.stat-stages" })],
      }),
    ]);
    expect(entryStats(unpacked as Json)).toEqual(entryStats(source));
  });

  it("unpacks past a later rule of another moment, ahead of the existing composition rules", () => {
    const source = blueprint([componentRule("intrepid", INTREPID_SWORD), componentRule("multiscale", MULTISCALE)]);
    const { blueprint: unpacked } = unpackInEditor(source, 0);
    expect(unpacked?.componentRules).toEqual([expect.objectContaining(componentRule("multiscale", MULTISCALE))]);
    const raise = (unpacked?.composition as Json[])[0];
    expect(raise).toMatchObject({ when: { block: "event.on-entry" } });
    expect(entryStats(unpacked as Json)).toEqual(["ATK"]);
    // A second Unpack (Multiscale) goes in front of it, which is where the game ran it before.
    const again = unpackInEditor(unpacked as Json, 0).blueprint;
    expect((again?.composition as Json[]).map(rule => rule.when)).toEqual([
      { block: "calc.damage-taken" },
      { block: "event.on-entry" },
    ]);
  });
});

// A blueprint also inherits from its source abilities (the includes, mechanics and every ability a componentRule names):
// the highest entry order (postSummonPriority) and "works while fainted" (bypassFaint). Composition rules name no source,
// so Unpack can remove the last source that gave either.
describe("Unpack keeps what the ability inherits from its sources", () => {
  // Samehada (a saved editor ability: Rough Skin + Multiscale) works while fainted; its attr 1 has an Unpack row.
  const SAMEHADA = { abilityId: 20016, attrIndex: 1, attrType: "ReceivedMoveDamageMultiplierAbAttr" };

  it("sets the fainted flag when it removes the last source that gave it (Samehada 20016:1)", () => {
    const source = blueprint([componentRule("samehada", SAMEHADA)]);
    const before = compileAbility(source);
    expect(before.bypassFaint).toBe(true);
    const { blueprint: unpacked } = unpackInEditor(source, 0);
    expect(unpacked?.componentRules).toEqual([]);
    expect(unpacked?.flags).toEqual({ bypassFaint: true });
    const after = compileAbility(unpacked as Json);
    expect(after.bypassFaint).toBe(true);
    expect(after.postSummonPriority).toBe(before.postSummonPriority);
    // Without the flag the unpacked ability would stop working while fainted.
    expect(compileAbility({ ...(unpacked as Json), flags: {} }).bypassFaint).toBe(false);
  });

  it("changes nothing else when no inherited property is lost (Multiscale 136:0)", () => {
    const source = blueprint([componentRule("multiscale", MULTISCALE)]);
    const before = compileAbility(source);
    const { blueprint: unpacked } = unpackInEditor(source, 0);
    expect(unpacked?.flags).toEqual({});
    const after = compileAbility(unpacked as Json);
    expect([after.bypassFaint, after.postSummonPriority]).toEqual([before.bypassFaint, before.postSummonPriority]);
  });

  it("refuses when the removed source gave the highest entry order, which no flag can keep", () => {
    // No ability with an Unpack row has an entry order above 0 today, so Intrepid Sword is given one on both sides: in
    // the editor's component catalog and in the game.
    const ordered = COMPONENTS.map(ability =>
      ability.id === INTREPID_SWORD.abilityId ? { ...ability, postSummonPriority: 1 } : ability,
    );
    const source = blueprint([componentRule("intrepid", INTREPID_SWORD), componentRule("multiscale", MULTISCALE)]);
    const { refusal } = unpackInEditor(source, 0, ordered);
    expect(refusal).toContain("unpacking would change when this ability acts on entry");
    expect(refusal).toContain("ability 234 (1); without this rule it would be 0");
    // What the refusal prevents: the rule Unpack writes with the real catalog drops the entry order in the game.
    const { blueprint: unpacked } = unpackInEditor(source, 0);
    const intrepid = allAbilities[INTREPID_SWORD.abilityId];
    const real = Object.getOwnPropertyDescriptor(intrepid, "postSummonPriority");
    Object.defineProperty(intrepid, "postSummonPriority", { value: 1, configurable: true });
    try {
      expect(compileAbility(source).postSummonPriority).toBe(1);
      expect(compileAbility(unpacked as Json).postSummonPriority).toBe(0);
    } finally {
      if (real !== undefined) {
        Object.defineProperty(intrepid, "postSummonPriority", real);
      }
    }
  });

  it("refuses when a source's entry order or fainted flag is unknown", () => {
    const unknown = COMPONENTS.map(ability =>
      ability.id === MULTISCALE.abilityId ? { ...ability, postSummonPriority: undefined } : ability,
    );
    const { refusal } = unpackInEditor(blueprint([componentRule("multiscale", MULTISCALE)]), 0, unknown);
    expect(refusal).toContain("no entry order or fainted flag is known for ability 136");
  });
});
