/*
 * SPDX-FileCopyrightText: 2024-2026 Pagefault Games
 *
 * SPDX-License-Identifier: AGPL-3.0-only
 */

// The Ability Studio's Flow view (editor/ability-studio-*.js), driven in a jsdom window with the generated editor data
// exactly as editor/index.html loads it:
//  - every ability opens in the Flow view: no throw, a stage that is not empty, every rule on the stage, and the
//    rule inspector stays hidden until a rule is selected;
//  - an edited ability is saved as a blueprint (a new ability, id 20000+) through buildDelta(), the editor's own
//    save path, and that blueprint passes the game's validator and compiles;
//  - Unpack in the new inspector writes the same composition rule as the blueprint editor's Unpack button.
import { allAbilities } from "#data/data-lists";
import {
  type AbilityStudioBlueprintV1,
  validateAbilityStudioBlueprints,
} from "#data/elite-redux/ability-studio/ability-blueprint";
import { compileAbilityStudioBlueprint } from "#data/elite-redux/ability-studio/compile-ability-blueprint";
import { AbilityId } from "#enums/ability-id";
import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { JSDOM } from "jsdom";
import { beforeAll, describe, expect, it } from "vitest";

type Json = Record<string, unknown>;
interface FlowRule {
  uid: string;
  chance: number | null;
  when: string | null;
  conds: unknown[];
  unpack: 1 | string | null;
  unpacked?: unknown;
  params: { path: string; label: string; value: string }[];
}
interface FlowAbility {
  id: number;
  name: string;
  rules: FlowRule[];
}
interface FlowStudio {
  D: { abilities: { id: number; n: string; r: unknown[] }[] };
  state: { open: number[]; sel: string | null };
  get(id: number): FlowAbility;
  openAbility(id: number): void;
  select(uid: string): void;
  ops: {
    setChance(uid: string, value: number): void;
    setParam(uid: string, path: string, value: string): void;
    setWhen(uid: string, id: string): void;
    delCond(uid: string, path: string): void;
    setDesc(text: string): void;
  };
}
interface Studio {
  init(options: Json): void;
  setMode(mode: string): void;
  renderContent(root: Element): void;
  handleClick(event: { target: Element }): boolean;
  buildDelta(): { delta: Record<string, Json>; errors: string[] };
  flowStudio(): FlowStudio | null;
  studioView(): string;
}

const read = (path: string): string => readFileSync(resolve(process.cwd(), path), "utf8");
const data = (file: string): unknown => JSON.parse(read(`editor/data/${file}`));
/** Loaded in the order of editor/index.html. */
const FLOW_SCRIPTS = [
  "composition-builder",
  "ability-studio-model",
  "ability-studio-core",
  "ability-studio-blueprint",
  "ability-studio-shell",
  "ability-studio-flow",
  "ability-studio-library",
  "ability-studio",
];

/** The editor page in a jsdom window, with the studio started on the Abilities tab's Ability Studio mode. */
interface EditorPage {
  window: JSDOM["window"];
  studio: Studio;
  root: HTMLElement;
  errors: string[];
}

function openEditor(scripts: string[], extra: Json = {}): EditorPage {
  const dom = new JSDOM(
    `<!doctype html><html><head><style>${read("editor/ability-studio-flow.css")}</style></head><body><header>Editor</header><main id="content"><div id="root"></div></main><button id="save"></button><button id="deploy"></button></body></html>`,
    { runScripts: "outside-only", pretendToBeVisual: true },
  );
  const window = dom.window;
  const errors: string[] = [];
  window.addEventListener("error", event => errors.push(String(event.error?.stack ?? event.message)));
  for (const name of scripts) {
    window.eval(read(`editor/${name}.js`));
  }
  const studio = window.erAbilityStudio as Studio;
  const root = window.document.querySelector("#root") as HTMLElement;
  studio.init({
    catalog: data("ability-primitives.json"),
    abilities: data("abilities-rich.json"),
    moves: data("moves-rich.json"),
    mechanics: [],
    components: data("ability-components.json"),
    vocabulary: data("vocabulary.json"),
    blocks: data("blocks.json"),
    gates: data("gates.json"),
    instances: data("instances.json"),
    speciesAbilities: data("species-abilities.json"),
    species: data("all-species.json"),
    stats: null,
    blueprints: {},
    callbacks: { render: () => studio.renderContent(root) },
    ...extra,
  });
  studio.setMode("studio");
  return { window, studio, root, errors };
}

/** The game's validator and compiler, run on the blueprints the editor would save. */
function validateAndCompile(delta: Record<string, Json>) {
  const validated = validateAbilityStudioBlueprints(delta);
  expect(validated.errors).toEqual([]);
  return Object.values(validated.blueprints).map(blueprint =>
    compileAbilityStudioBlueprint(blueprint as AbilityStudioBlueprintV1, id => allAbilities[id]),
  );
}

describe("Ability Studio Flow view", () => {
  let editor: EditorPage;
  let S: FlowStudio;
  const click = (element: Element | null) => {
    if (!element) {
      throw new Error("nothing to click");
    }
    element.dispatchEvent(new editor.window.MouseEvent("click", { bubbles: true }));
  };

  beforeAll(() => {
    editor = openEditor(FLOW_SCRIPTS);
    S = editor.studio.flowStudio() as FlowStudio;
  }, 120_000);

  it("opens the Abilities tab's Ability Studio on the Flow view, inspector hidden", () => {
    expect(editor.studio.studioView()).toBe("flow");
    expect(S).not.toBeNull();
    const view = editor.root.querySelector(".ers .ers-view");
    expect(view?.querySelectorAll("tr[data-act='open']").length).toBeGreaterThan(50);
    const inspector = editor.root.querySelector(".ers .insp") as HTMLElement;
    expect(inspector.hidden).toBe(true);
    expect(editor.window.getComputedStyle(inspector).display).toBe("none");
    expect(editor.errors).toEqual([]);
  });

  it("renders every ability in the Flow view with every one of its rules", () => {
    const inspector = editor.root.querySelector(".ers .insp") as HTMLElement;
    const problems: string[] = [];
    S.D.abilities.forEach((raw, n) => {
      const where = `${raw.n} (#${raw.id})`;
      try {
        S.state.open = [];
        S.openAbility(raw.id);
        const ability = S.get(raw.id);
        const stage = editor.root.querySelector(".ers .stage");
        if (!stage || stage.innerHTML.trim() === "") {
          problems.push(`${where}: empty stage`);
          return;
        }
        if (ability.rules.length === 0 && !stage.querySelector(".fl-empty")) {
          problems.push(`${where}: no rules and no empty-state`);
        }
        for (const rule of ability.rules) {
          const parts = [
            `.ndo[data-rule="${rule.uid}"]`,
            `.ni[data-rule="${rule.uid}"]`,
            `.nc[data-rule="${rule.uid}"]`,
            `.nw[data-uids~="${rule.uid}"]`,
          ];
          const missing = parts.filter(selector => !stage.querySelector(selector));
          if (missing.length > 0) {
            problems.push(`${where}: rule ${ability.rules.indexOf(rule) + 1} is missing ${missing.join(", ")}`);
          }
        }
        if (!inspector.hidden || (n % 100 === 0 && editor.window.getComputedStyle(inspector).display !== "none")) {
          problems.push(`${where}: the hidden inspector shows`);
        }
        // Every 25th ability: each rule's details open in the inspector, which then shows.
        if (n % 25 === 0) {
          for (const rule of ability.rules) {
            S.select(rule.uid);
            if (inspector.hidden || !inspector.querySelector(".rd")) {
              problems.push(`${where}: the inspector did not open for rule ${ability.rules.indexOf(rule) + 1}`);
            }
            S.select(rule.uid);
          }
        }
      } catch (error) {
        problems.push(`${where}: ${(error as Error).stack ?? error}`);
      }
    });
    expect(problems).toEqual([]);
    expect(editor.errors).toEqual([]);
  }, 600_000);

  it("saves an edited ability as a new blueprint that validates and compiles", () => {
    const flameBody = S.get(AbilityId.FLAME_BODY);
    S.openAbility(flameBody.id);
    S.ops.setChance(flameBody.rules[0].uid, 50);
    const intimidate = S.get(AbilityId.INTIMIDATE);
    S.openAbility(intimidate.id);
    S.ops.setDesc("Lowers the foes' Attack on entry.");

    const { delta, errors } = editor.studio.buildDelta();
    expect(errors).toEqual([]);
    const saved = Object.values(delta);
    const flame = saved.find(entry => entry.name === "Flame Body (edited)") as Json;
    const intim = saved.find(entry => entry.name === "Intimidate (edited)") as Json;
    expect(flame.id).toBeGreaterThanOrEqual(20000);
    // Flame Body's rules are copied as component rules; only the changed chance is an override.
    const rules = flame.componentRules as Json[];
    expect(rules).toHaveLength(flameBody.rules.length);
    expect((rules[0].effects as Json[])[0].parameterOverrides).toEqual({ chance: 50 });
    expect(rules.slice(1).every(rule => (rule.effects as Json[]).every(effect => !effect.parameterOverrides))).toBe(
      true,
    );
    // Intimidate's rules are untouched: it is included whole, with the new text.
    expect(intim.includes).toEqual([AbilityId.INTIMIDATE]);
    expect(intim.description).toBe("Lowers the foes' Attack on entry.");

    const compiled = validateAndCompile({ "flame-body-edited": flame, "intimidate-edited": intim });
    expect(compiled[0].attrs.length).toBeGreaterThanOrEqual(flameBody.rules.length);
    expect(compiled[1].attrs.length).toBe(allAbilities[AbilityId.INTIMIDATE].attrs.length);
  });

  it("refuses, in plain words, a change the game can't save yet", () => {
    const flameBody = S.get(AbilityId.FLAME_BODY);
    S.openAbility(flameBody.id);
    // Flame Body's contact gate can't be unpacked, so its moment can't change.
    S.ops.setWhen(flameBody.rules[0].uid, "event.on-entry");
    const { errors } = editor.studio.buildDelta();
    expect(errors.some(error => /Flame Body \(edited\): Rule 1: changing when it runs/.test(error))).toBe(true);
    const checks = editor.root.querySelector(".ers .fact.warn");
    expect(checks).not.toBeNull();
    S.ops.setWhen(flameBody.rules[0].uid, "event.after-hit");
    expect(editor.studio.buildDelta().errors).toEqual([]);
  });

  it("unpacks a rule through the inspector exactly as the blueprint editor's Unpack does", () => {
    const multiscale = S.get(AbilityId.MULTISCALE);
    S.openAbility(multiscale.id);
    const rule = multiscale.rules.find(item => item.unpack === 1) as FlowRule;
    expect(rule).toBeDefined();
    click(editor.root.querySelector(`.ers .ndo[data-rule="${rule.uid}"]`));
    const inspector = editor.root.querySelector(".ers .insp") as HTMLElement;
    expect(inspector.hidden).toBe(false);
    const button = inspector.querySelector("[data-act='unpack']") as HTMLButtonElement;
    expect(button.disabled).toBe(false);
    click(button);
    expect(rule.unpacked).toBeTruthy();

    const { delta, errors } = editor.studio.buildDelta();
    expect(errors).toEqual([]);
    const flowSaved = Object.values(delta).find(entry => entry.name === "Multiscale (edited)") as Json;
    expect(flowSaved.componentRules).toEqual([]);
    const composed = (flowSaved.composition as Json[])[0];

    // The blueprint editor, given the same rule as a component rule, and its Unpack button.
    const hook = { abilityId: AbilityId.MULTISCALE, attrIndex: 0, attrType: "ReceivedMoveDamageMultiplierAbAttr" };
    const classic = openEditor(["composition-builder", "ability-studio"], {
      blueprints: {
        probe: {
          version: 1,
          id: 29870,
          name: "Classic Probe",
          description: "Multiscale through a legacy event gate.",
          generation: 9,
          includes: [],
          mechanics: [],
          componentRules: [
            {
              key: String(composed.key),
              hook,
              chance: 100,
              conditionLogic: "all",
              conditions: [{ ...hook, kind: "event" }],
              effects: [hook],
            },
          ],
          rules: [],
          modifiers: [],
          flags: {},
        },
      },
    });
    classic.studio.renderContent(classic.root);
    const classicButton = classic.root.querySelector("[data-as-action='unpack-gate']");
    expect(classicButton).not.toBeNull();
    classic.studio.handleClick({ target: classicButton as Element });
    const classicSaved = classic.studio.buildDelta().delta.probe;
    expect(flowSaved.composition).toEqual(classicSaved.composition);
    expect(flowSaved.componentRules).toEqual(classicSaved.componentRules);
    // Unpack added no flag in either editor; the Flow blueprint keeps Multiscale's own "Mold Breaker ignores it".
    expect(classicSaved.flags).toEqual({});
    expect(flowSaved.flags).toEqual({ ignorable: true });

    validateAndCompile({ "multiscale-edited": flowSaved });
  });

  it("shows why a rule can't be unpacked, with the button off", () => {
    const flameBody = S.get(AbilityId.FLAME_BODY);
    S.openAbility(flameBody.id);
    S.state.sel = null;
    S.select(flameBody.rules[0].uid);
    const inspector = editor.root.querySelector(".ers .insp") as HTMLElement;
    const button = inspector.querySelector("[data-act='unpack']") as HTMLButtonElement | null;
    expect(button?.disabled).toBe(true);
    expect(inspector.textContent).toContain("Unpack: not yet");
    expect(editor.errors).toEqual([]);
  });
});
