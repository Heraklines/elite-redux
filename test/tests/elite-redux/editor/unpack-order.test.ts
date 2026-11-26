/*
 * SPDX-FileCopyrightText: 2024-2026 Pagefault Games
 *
 * SPDX-License-Identifier: AGPL-3.0-only
 */

// "Unpack" must not change the order in which rules of one moment run. The editor moves the unpacked rule from the
// componentRules to the composition, and the game compiles every componentRule before the composition
// (compile-ability-blueprint.ts), so the rule jumps past the later componentRules. Two "set the weather on entry" rules
// show why that matters: the later one decides the weather. The editor's own Unpack path (the button in a jsdom studio)
// is run, and the blueprint is compiled before and after.
import type { AbAttr } from "#abilities/ab-attrs";
import { PostSummonAbAttr } from "#abilities/ab-attrs";
import { allAbilities } from "#data/data-lists";
import { validateAbilityStudioBlueprints } from "#data/elite-redux/ability-studio/ability-blueprint";
import { compileAbilityStudioBlueprint } from "#data/elite-redux/ability-studio/compile-ability-blueprint";
import { WeatherType } from "#enums/weather-type";
import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { JSDOM } from "jsdom";
import { describe, expect, it } from "vitest";

type Json = Record<string, unknown>;

const read = (path: string): string => readFileSync(resolve(process.cwd(), path), "utf8");
const DRIZZLE = { abilityId: 2, attrIndex: 0, attrType: "ErWeatherSummonAbAttr" };
const DROUGHT = { abilityId: 70, attrIndex: 0, attrType: "ErWeatherSummonAbAttr" };
const MULTISCALE = { abilityId: 136, attrIndex: 0, attrType: "ReceivedMoveDamageMultiplierAbAttr" };

function componentRule(key: string, source: typeof DRIZZLE): Json {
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

/** Opens `source` in the studio and presses Unpack on component rule `ruleIndex`; undefined when it is refused. */
function unpackInEditor(source: Json, ruleIndex: number): { blueprint?: Json; refusal?: string } {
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
    // The component catalog, so the componentRules that stay behind still validate.
    components: JSON.parse(read("editor/data/ability-components.json")),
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

function compile(source: Json): readonly AbAttr[] {
  const validated = validateAbilityStudioBlueprints({ probe: source } as never);
  expect(validated.errors).toEqual([]);
  return compileAbilityStudioBlueprint(validated.blueprints.probe, id => allAbilities[id]).attrs;
}

/**
 * The weather of each entry rule, in compiled order. A componentRule runs a copy of the class (its `weatherType`); the
 * composition rules are compiled last, in order, so the remaining entry attrs are the composition's rules.
 */
function entryWeathers(source: Json): string[] {
  const entry = compile(source).filter(attr => attr instanceof PostSummonAbAttr);
  const composed = ((source.composition as Json[] | undefined) ?? []).map(
    rule => ((rule.do as Json[])[0].params as Json).weather as string,
  );
  const fromClasses = entry.filter(attr => "weatherType" in attr);
  expect(fromClasses.length + composed.length).toBe(entry.length);
  return [
    ...fromClasses.map(attr => WeatherType[(attr as unknown as { weatherType: WeatherType }).weatherType]),
    ...composed,
  ];
}

describe("Unpack keeps the order of rules that fire at the same moment", () => {
  it("refuses to move a rule past a later rule of the same moment (the later weather would no longer win)", () => {
    const source = blueprint([componentRule("drizzle", DRIZZLE), componentRule("drought", DROUGHT)]);
    expect(entryWeathers(source)).toEqual(["RAIN", "SUNNY"]);
    const { blueprint: unpacked, refusal } = unpackInEditor(source, 0);
    expect(unpacked).toBeUndefined();
    expect(refusal).toContain("unpacking would change the order of rules that fire at the same moment");
    expect(refusal).toContain('rule "drought"');
  });

  it("unpacks the last rule of the moment, and the compiled order and the winning weather stay the same", () => {
    const source = blueprint([componentRule("drizzle", DRIZZLE), componentRule("drought", DROUGHT)]);
    const { blueprint: unpacked } = unpackInEditor(source, 1);
    expect(unpacked?.componentRules).toEqual([expect.objectContaining(componentRule("drizzle", DRIZZLE))]);
    expect(unpacked?.composition).toEqual([
      expect.objectContaining({
        when: { block: "event.on-entry" },
        do: [expect.objectContaining({ block: "effect.set-weather" })],
      }),
    ]);
    expect(entryWeathers(unpacked as Json)).toEqual(entryWeathers(source));
  });

  it("unpacks past a later rule of another moment, ahead of the existing composition rules", () => {
    const source = blueprint([componentRule("drizzle", DRIZZLE), componentRule("multiscale", MULTISCALE)]);
    const { blueprint: unpacked } = unpackInEditor(source, 0);
    expect(unpacked?.componentRules).toEqual([expect.objectContaining(componentRule("multiscale", MULTISCALE))]);
    const weather = (unpacked?.composition as Json[])[0];
    expect(weather).toMatchObject({ when: { block: "event.on-entry" } });
    expect(entryWeathers(unpacked as Json)).toEqual(["RAIN"]);
    // A second Unpack (Multiscale) goes in front of it, which is where the game ran it before.
    const again = unpackInEditor(unpacked as Json, 0).blueprint;
    expect((again?.composition as Json[]).map(rule => rule.when)).toEqual([
      { block: "calc.damage-taken" },
      { block: "event.on-entry" },
    ]);
  });
});
