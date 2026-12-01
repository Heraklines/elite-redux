/*
 * SPDX-FileCopyrightText: 2024-2026 Pagefault Games
 *
 * SPDX-License-Identifier: AGPL-3.0-only
 */

// The Ability Studio's Flow view (editor/ability-studio-*.js), driven in a jsdom window with the generated editor data
// exactly as editor/index.html loads it:
//  - every ability opens in both ways of showing its rules (sentences and the wiring diagram): no throw, every rule
//    on the stage, and the side panel stays closed until a rule is selected;
//  - an edited ability is saved as a blueprint (a new ability, id 20000+) through buildDelta(), the editor's own
//    save path, and that blueprint passes the game's validator and compiles; editing a chance through its word in
//    the rule (the token popover) changes the saved blueprint;
//  - "Turn into editable blocks" in the Rule tab writes the same composition rule as the blueprint editor's Unpack;
//  - the "Add a rule" picker offers only moments the block builder can run and says why the others can't.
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
  D: {
    abilities: { id: number; n: string; r: unknown[] }[];
    whens: { id: string; label: string; kind: string; composable?: boolean }[];
  };
  state: { open: number[]; sel: string | null; view: string; homeState: string; dir: string };
  get(id: number): FlowAbility;
  realAb(): FlowAbility & { extra: { count: number } | null };
  openAbility(id: number): void;
  select(uid: string): void;
  emit(): void;
  ops: {
    setChance(uid: string, value: number): void;
    setParam(uid: string, path: string, value: string): void;
    setWhen(uid: string, id: string): void;
    delCond(uid: string, path: string): void;
    setDesc(text: string): void;
    setName(text: string): void;
    dupRule(uid: string): void;
    copyAll(abilityId: number): void;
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

  const panel = () => editor.root.querySelector(".ers .side-p");

  it("opens the Abilities tab's Ability Studio on the Flow view, side panel closed", () => {
    expect(editor.studio.studioView()).toBe("flow");
    expect(S).not.toBeNull();
    const view = editor.root.querySelector(".ers .ers-view");
    expect(view?.querySelectorAll("tr[data-act='open']").length).toBeGreaterThan(50);
    S.openAbility(AbilityId.INTIMIDATE);
    expect(S.state.dir).toBe("S");
    expect(panel()).toBeNull();
    expect(editor.root.querySelectorAll(".ers .side-tabs [role='tab']")).toHaveLength(4);
    // One studio header with the one primary action.
    expect(editor.root.querySelectorAll(".ers .sh")).toHaveLength(1);
    expect(editor.root.querySelector(".ers .sh .save")?.textContent).toContain("Save as new ability");
    expect(editor.errors).toEqual([]);
  });

  it("renders every ability, as sentences and as the diagram, with every one of its rules", () => {
    const problems: string[] = [];
    for (const dir of ["S", "A"]) {
      S.state.dir = dir;
      S.D.abilities.forEach((raw, n) => {
        const where = `${dir === "S" ? "sentences" : "diagram"}: ${raw.n} (#${raw.id})`;
        try {
          S.state.open = [];
          S.state.sel = null;
          S.openAbility(raw.id);
          const ability = S.get(raw.id);
          const stage = editor.root.querySelector(`.ers .stage.dir-${dir}`);
          if (!stage || stage.innerHTML.trim() === "") {
            problems.push(`${where}: empty stage`);
            return;
          }
          if (ability.rules.length === 0 && !stage.querySelector(".fl-empty")) {
            problems.push(`${where}: no rules and no empty-state`);
          }
          for (const rule of ability.rules) {
            const parts =
              dir === "S"
                ? [`.row[data-row][data-rule="${rule.uid}"] .row-s .do`, `.mg[data-uids~="${rule.uid}"] .tk-when`]
                : [
                    `.ndo[data-row][data-rule="${rule.uid}"]`,
                    `.ni[data-rule="${rule.uid}"]`,
                    `.nc[data-rule="${rule.uid}"]`,
                    `.nw[data-uids~="${rule.uid}"]`,
                  ];
            const missing = parts.filter(selector => !stage.querySelector(selector));
            if (missing.length > 0) {
              problems.push(`${where}: rule ${ability.rules.indexOf(rule) + 1} is missing ${missing.join(", ")}`);
            }
          }
          if (panel()) {
            problems.push(`${where}: the side panel opened without a rule selected`);
          }
          // Every 25th ability: each rule's details open in the Rule tab.
          if (n % 25 === 0) {
            for (const rule of ability.rules) {
              S.select(rule.uid);
              if (!panel()?.querySelector(".rd")) {
                problems.push(`${where}: the Rule tab did not open for rule ${ability.rules.indexOf(rule) + 1}`);
              }
              S.select(rule.uid);
            }
            if (panel()) {
              problems.push(`${where}: the side panel stayed open after the rule was unselected`);
            }
          }
        } catch (error) {
          problems.push(`${where}: ${(error as Error).stack ?? error}`);
        }
      });
    }
    S.state.dir = "S";
    expect(problems).toEqual([]);
    expect(editor.errors).toEqual([]);
  }, 1_800_000);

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
    // The reason is in view without a click: above the rules, and under the rule itself.
    expect(editor.root.querySelector(".ers .attn")?.textContent).toContain("Can’t be saved yet");
    const note = editor.root.querySelector(`.ers .row[data-rule="${flameBody.rules[0].uid}"] .row-w`);
    expect(note?.textContent).toMatch(/changing when it runs/);
    expect(editor.root.querySelector(".ers .sh .save")?.classList.contains("warn")).toBe(true);
    S.ops.setWhen(flameBody.rules[0].uid, "event.after-hit");
    expect(editor.studio.buildDelta().errors).toEqual([]);
  });

  it("turns a rule into editable blocks from the Rule tab exactly as the blueprint editor's Unpack does", () => {
    const multiscale = S.get(AbilityId.MULTISCALE);
    S.openAbility(multiscale.id);
    const rule = multiscale.rules.find(item => item.unpack === 1) as FlowRule;
    expect(rule).toBeDefined();
    click(editor.root.querySelector(`.ers .row[data-rule="${rule.uid}"]`));
    expect(panel()?.querySelector(".rd")).not.toBeNull();
    const button = panel()?.querySelector("[data-act='unpack']") as HTMLButtonElement;
    expect(button.textContent).toBe("Turn into editable blocks");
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

  it("shows why a rule can't be turned into blocks, with the button off", () => {
    const flameBody = S.get(AbilityId.FLAME_BODY);
    S.openAbility(flameBody.id);
    S.state.sel = null;
    S.select(flameBody.rules[0].uid);
    const button = panel()?.querySelector("[data-act='unpack']") as HTMLButtonElement | null;
    expect(button?.disabled).toBe(true);
    expect(panel()?.textContent).toContain("Can’t be turned into blocks yet");
    expect(editor.errors).toEqual([]);
  });

  it("edits a chance through its word in the rule, and the saved blueprint follows", () => {
    const flameBody = S.get(AbilityId.FLAME_BODY);
    S.openAbility(flameBody.id);
    S.state.sel = null;
    S.emit();
    const token = editor.root.querySelector(`.ers .row[data-rule="${flameBody.rules[0].uid}"] .tk-ch`);
    expect(token?.textContent).toMatch(/% chance$/);
    click(token);
    const input = editor.root.querySelector(".ers .pop input[type='number']") as HTMLInputElement;
    expect(input).not.toBeNull();
    input.value = "45";
    input.dispatchEvent(new editor.window.Event("input", { bubbles: true }));
    input.dispatchEvent(new editor.window.KeyboardEvent("keydown", { key: "Enter", bubbles: true }));
    expect(editor.root.querySelector(".ers .pop")).toBeNull();
    expect(editor.root.querySelector(`.ers .row[data-rule="${flameBody.rules[0].uid}"] .tk-ch`)?.textContent).toBe(
      "45% chance",
    );
    const { delta, errors } = editor.studio.buildDelta();
    expect(errors).toEqual([]);
    const flame = Object.values(delta).find(entry => entry.name === "Flame Body (edited)") as Json;
    expect(((flame.componentRules as Json[])[0].effects as Json[])[0].parameterOverrides).toEqual({ chance: 45 });
    validateAndCompile({ "flame-body-edited": flame });
    expect(editor.errors).toEqual([]);
  });

  it("reads what a rule does as a phrase, with its settings as clickable words", () => {
    const text = (selector: string) =>
      editor.root.querySelector(selector)?.textContent?.replace(/\s+/g, " ").trim() ?? "";
    const flameBody = S.get(AbilityId.FLAME_BODY);
    S.openAbility(flameBody.id);
    const first = `.ers .row[data-rule="${flameBody.rules[0].uid}"]`;
    // From the block's summary template, without its "When …," and its chance (the chance word says it).
    expect(text(`${first} .do-p`)).toBe("give a contact attacker Burn");
    expect(editor.root.querySelector(`${first} .do-p [data-act='param']`)?.textContent).toBe("Burn");
    const intimidate = S.get(AbilityId.INTIMIDATE);
    S.openAbility(intimidate.id);
    expect(text(`.ers .row[data-rule="${intimidate.rules[0].uid}"] .row-s`)).toMatch(
      /^lower each foe’s Attack by 1\b/i,
    );
    const intrepid = S.get(AbilityId.INTREPID_SWORD);
    S.openAbility(intrepid.id);
    expect(text(".ers .row .row-s")).toMatch(/raise my Attack by 1\b/i);
    S.openAbility(intimidate.id);
    // No condition and no chance roll: the row says neither.
    expect(text(`.ers .row[data-rule="${intimidate.rules[0].uid}"] .row-s`)).not.toMatch(/always|every time/);
    // Its after-drop Fear reads as its own clause, and the text's 10% counts as used.
    expect(text(`.ers .row[data-rule="${intimidate.rules[0].uid}"] .row-s`)).toMatch(
      /then 10% chance: Fear for 2 turns/,
    );
    expect(S.checks(intimidate).map((c: { text: string }) => c.text)).not.toContainEqual(
      expect.stringMatching(/The text says 10%/),
    );
    const multiscale = S.get(AbilityId.MULTISCALE);
    S.state.dir = "A";
    S.openAbility(multiscale.id);
    expect(text(`.ers .ndo[data-rule="${multiscale.rules[0].uid}"] .do-p`)).toBe("Damage I take is multiplied by ×0.5");
    S.state.dir = "S";
    S.emit();
    // Saving still validates and compiles.
    const { delta, errors } = editor.studio.buildDelta();
    expect(errors).toEqual([]);
    validateAndCompile(delta);
    expect(editor.errors).toEqual([]);
  });

  it("adds a rule through the picker, which refuses moments the block builder can't run and says why", () => {
    S.openAbility(AbilityId.INTIMIDATE);
    const before = S.get(AbilityId.INTIMIDATE).rules.length;
    click(editor.root.querySelector(".ers .ers-addrule"));
    const sheet = () => editor.root.querySelector(".ers .pk-sheet") as HTMLElement;
    expect(sheet()).not.toBeNull();
    // Every kind of moment: the ones the block builder can't run are listed, not clickable, under their reason.
    const offered = new Set<string>();
    const refused = new Map<string, string>();
    for (const group of [...sheet().querySelectorAll(".pk-g[data-g]")].map(x => (x as HTMLElement).dataset.g)) {
      click(sheet().querySelector(`.pk-g[data-g="${group}"]`));
      for (const item of sheet().querySelectorAll(".pk-m[data-w]")) {
        const id = (item as HTMLElement).dataset.w as string;
        if (item.classList.contains("off")) {
          expect(item.tagName, `${id} is not a button`).not.toBe("BUTTON");
          expect(item.hasAttribute("data-pk")).toBe(false);
          refused.set(id, item.closest(".pk-off")?.querySelector(".why")?.textContent ?? "");
        } else {
          offered.add(id);
        }
      }
    }
    const whens = S.D.whens;
    expect([...offered].sort()).toEqual(
      whens
        .filter(w => w.composable === true && w.kind !== "while-active")
        .map(w => w.id)
        .sort(),
    );
    for (const w of whens.filter(item => !offered.has(item.id))) {
      expect(refused.get(w.id), `${w.label} is listed with its reason`).toMatch(
        /^Not available for new rules yet: .+\.$/,
      );
    }
    expect(refused.get("event.ally-entered")).toBe(
      "Not available for new rules yet: not wired into the block builder yet.",
    );
    // A refused moment does nothing when clicked.
    click(sheet().querySelector(".pk-m.off"));
    expect(sheet().querySelector(".pk-s1")).not.toBeNull();
    // When I enter the battle → an effect → Add rule.
    click(sheet().querySelector(".pk-g[data-g='enter']"));
    click(sheet().querySelector(".pk-m[data-w='event.on-entry']"));
    const block = sheet().querySelector(".pk-item[data-pk='block']") as HTMLElement;
    expect(block).not.toBeNull();
    click(block);
    expect(sheet().querySelector(".pk-s3")).not.toBeNull();
    click(sheet().querySelector("[data-pk='done']"));
    expect(editor.root.querySelector(".ers .pk-sheet")).toBeNull();
    const after = S.get(AbilityId.INTIMIDATE).rules;
    expect(after).toHaveLength(before + 1);
    expect(after.at(-1)?.when).toBe("event.on-entry");
    const { delta, errors } = editor.studio.buildDelta();
    expect(errors).toEqual([]);
    validateAndCompile({ intim: Object.values(delta).find(entry => entry.name === "Intimidate (edited)") as Json });
    // Cancel takes a picked rule out again.
    click(editor.root.querySelector(".ers .ers-addrule"));
    click(sheet().querySelector(".pk-m[data-w='event.on-entry']"));
    click(sheet().querySelector(".pk-item[data-pk='block']"));
    expect(S.get(AbilityId.INTIMIDATE).rules).toHaveLength(before + 2);
    click(sheet().querySelector(".pk-f [data-pk='cancel']"));
    expect(S.get(AbilityId.INTIMIDATE).rules).toHaveLength(before + 1);
    expect(editor.errors).toEqual([]);
  });

  it("shows on the home list the share of rules fully built from blocks, not of rules with a block", () => {
    const state = S.state as FlowStudio["state"] & { homeLimit: number; homeGroup: string | null; q: string };
    state.view = "home";
    state.homeState = "all";
    state.homeGroup = null;
    state.q = "";
    state.homeLimit = S.D.abilities.length;
    S.emit();
    const header = editor.root.querySelector(".ers th button[data-k='ready']");
    expect(header?.textContent).toContain("Built from blocks");
    const shown = new Map<number, number>();
    for (const row of editor.root.querySelectorAll(".ers tr[data-act='open'][data-id]")) {
      const last = row.querySelector("td:last-child") as HTMLElement | null;
      shown.set(Number((row as HTMLElement).dataset.id), Number(last?.dataset.ready));
    }
    expect(shown.size).toBe(S.D.abilities.length);
    const fullyRebuilt = (raw: { r: unknown[] }) =>
      raw.r.length > 0 && (raw.r as { bk?: string }[]).every(rule => rule.bk === "full");
    const expectedFull = S.D.abilities
      .filter(fullyRebuilt)
      .map(raw => raw.id)
      .sort((x, y) => x - y);
    const shownFull = [...shown]
      .filter(([, pct]) => pct === 100)
      .map(([id]) => id)
      .sort((x, y) => x - y);
    expect(shownFull).toEqual(expectedFull);
    // "3 > 1" is only partly rebuilt: every rule has a block, but not every rule is rebuilt from blocks.
    const threeToOne = S.D.abilities.find(raw => raw.n === "3 > 1");
    expect(threeToOne && fullyRebuilt(threeToOne)).toBe(false);
    expect(shown.get(threeToOne?.id ?? -1)).toBeLessThan(100);
    expect(shown.get(AbilityId.MULTISCALE)).toBe(100);
    expect(editor.errors).toEqual([]);
  });
});

// Saved blueprints reopened in the Flow view: a rule Flow can't show exactly is carried through, and reopening then
// saving after a rename only writes every rule back exactly as it was saved.
describe("Ability Studio Flow view: saved blueprints round trip", () => {
  const components = data("ability-components.json") as {
    id: number;
    rules: {
      hook: { source: Json };
      conditions: { source: Json; kind: string }[];
      effects: { source: Json }[];
    }[];
  }[];
  /** A componentRule exactly as the blueprint editor writes it, from rule `index` of ability `abilityId`. */
  const componentRule = (abilityId: number, index: number, fields: Json = {}, overrides?: Json): Json => {
    const rule = (components.find(ability => ability.id === abilityId) as (typeof components)[number]).rules[index];
    return {
      key: `component-${abilityId}-${index}`,
      prerequisiteHooks: [],
      hook: rule.hook.source,
      chance: 100,
      conditionLogic: "all",
      conditions: rule.conditions.map(condition => ({ ...condition.source, kind: condition.kind })),
      effects: rule.effects.map((effect, n) => ({
        ...effect.source,
        ...(overrides && n === 0 ? { parameterOverrides: overrides } : {}),
      })),
      ...fields,
    };
  };
  const blueprint = (id: number, name: string, fields: Json): Json => ({
    version: 1,
    id,
    name,
    description: `${name} does things.`,
    generation: 9,
    includes: [],
    mechanics: [],
    componentRules: [],
    rules: [],
    modifiers: [],
    flags: {},
    ...fields,
  });
  const saved: Record<string, Json> = {
    // Flame Body's contact rule rolls its own 30%; a 50% wrapper on top is something Flow can't show.
    "wrapper-chance": blueprint(20101, "Wrapper Chance", {
      componentRules: [componentRule(AbilityId.FLAME_BODY, 0, { chance: 50 })],
    }),
    "any-logic": blueprint(20102, "Any Logic", {
      componentRules: [componentRule(AbilityId.FLAME_BODY, 1, { conditionLogic: "any" })],
    }),
    // An editable rule with a changed setting, a carried "any" rule between two editable ones, an explicit false flag.
    mixed: blueprint(20103, "Mixed Shape", {
      componentRules: [
        componentRule(AbilityId.FLAME_BODY, 0, {}, { chance: 40 }),
        componentRule(AbilityId.FLAME_BODY, 1, { conditionLogic: "any" }),
        componentRule(AbilityId.FLAME_BODY, 2),
      ],
      flags: { ignorable: false },
    }),
    // An included ability, a rule Flow unpacked, a hand-made block rule and an older-style rule.
    composed: blueprint(20104, "Composed Shape", {
      version: 2,
      includes: [AbilityId.INTIMIDATE],
      composition: [
        {
          key: `a${AbilityId.MULTISCALE}-0`,
          when: { block: "calc.damage-taken" },
          if: [{ block: "hp.full", params: { who: "holder" } }],
          do: [{ block: "effect.multiply-damage-taken", params: { multiplier: 0.5, affectsFixedDamage: false } }],
          chance: 100,
        },
        {
          key: "hand-made",
          when: { block: "event.on-entry" },
          do: [{ block: "effect.stat-stage", params: { target: "holder", stat: "SPD", stages: 1 } }],
          chance: 100,
        },
      ],
      rules: [
        {
          key: "entry-boost",
          trigger: "on-entry",
          chance: 100,
          conditionLogic: "all",
          conditions: [],
          effects: [{ kind: "stat-stage", target: "holder", stat: "ATK", stages: 1 }],
        },
      ],
    }),
    // A rule that can't Unpack (Flame Body's contact burn) and a rule Flow unpacked (Multiscale), for Duplicate and X + Y.
    "copy-source": blueprint(20105, "Copy Source", {
      version: 2,
      componentRules: [componentRule(AbilityId.FLAME_BODY, 0)],
      composition: [
        {
          key: `a${AbilityId.MULTISCALE}-0`,
          when: { block: "calc.damage-taken" },
          if: [{ block: "hp.full", params: { who: "holder" } }],
          do: [{ block: "effect.multiply-damage-taken", params: { multiplier: 0.5, affectsFixedDamage: false } }],
          chance: 100,
        },
      ],
    }),
  };
  let editor: EditorPage;
  let S: FlowStudio;
  const reopen = (key: string): FlowAbility & { extra: { count: number } | null } => {
    S.state.view = "home";
    S.state.homeState = "saved";
    S.emit();
    const row = editor.root.querySelector(`.ers tr[data-key="${key}"]`);
    expect(row, `the saved list offers ${key}`).not.toBeNull();
    row?.dispatchEvent(new editor.window.MouseEvent("click", { bubbles: true }));
    return S.realAb();
  };
  /** Everything but the name, which is the one thing these tests change. */
  const withoutName = (entry: Json): Json => {
    const { name: _name, ...rest } = entry;
    return rest;
  };

  beforeAll(() => {
    editor = openEditor(FLOW_SCRIPTS, { blueprints: JSON.parse(JSON.stringify(saved)) });
    S = editor.studio.flowStudio() as FlowStudio;
  }, 120_000);

  it("carries a wrapper chance and 'any' conditions through, unchanged after a rename", () => {
    for (const key of ["wrapper-chance", "any-logic"]) {
      const ability = reopen(key);
      expect(ability.rules, `${key}: nothing Flow can't show exactly becomes an editable rule`).toEqual([]);
      expect(ability.extra?.count).toBe(1);
      S.ops.setName(`${saved[key].name} Renamed`);
      const entry = editor.studio.buildDelta().delta[key];
      expect(entry.name).toBe(`${saved[key].name} Renamed`);
      expect(entry.componentRules).toEqual(saved[key].componentRules);
      expect(JSON.stringify(withoutName(entry))).toBe(JSON.stringify(withoutName(saved[key])));
    }
  });

  it("saves every reopened shape back exactly after a rename only", () => {
    for (const key of ["mixed", "composed"]) {
      reopen(key);
      expect(editor.studio.buildDelta().delta[key], `${key}: opening alone changes nothing`).toBeUndefined();
      S.ops.setName(`${saved[key].name} Renamed`);
      const { delta, errors } = editor.studio.buildDelta();
      expect(errors).toEqual([]);
      expect(JSON.stringify(withoutName(delta[key]))).toBe(JSON.stringify(withoutName(saved[key])));
    }
    validateAndCompile(editor.studio.buildDelta().delta);
  });

  it("keeps the carried rules and their places when another rule is edited", () => {
    const ability = reopen("mixed");
    const last = ability.rules.at(-1) as FlowRule;
    S.ops.setChance(last.uid, 25);
    const rules = editor.studio.buildDelta().delta.mixed.componentRules as Json[];
    const original = saved.mixed.componentRules as Json[];
    expect(rules.map(rule => rule.key)).toEqual(original.map(rule => rule.key));
    expect(rules[0]).toEqual(original[0]);
    expect(rules[1]).toEqual(original[1]);
    expect((rules[2].effects as Json[])[0].parameterOverrides).toEqual({ chance: 25 });
    expect(editor.errors).toEqual([]);
  });

  it("gives a duplicated rule of a reopened blueprint a key of its own", () => {
    const ability = reopen("copy-source");
    expect(ability.rules).toHaveLength(2);
    for (const rule of ability.rules.slice()) {
      S.ops.dupRule(rule.uid);
    }
    const { delta, errors } = editor.studio.buildDelta();
    expect(errors).toEqual([]);
    const entry = delta["copy-source"];
    const rules = entry.componentRules as Json[];
    const blocks = entry.composition as Json[];
    const original = saved["copy-source"];
    const unkeyed = (rule: Json): Json => ({ ...rule, key: "" });
    // The originals are written back exactly; each copy is the same rule under a new, unique key.
    expect(rules).toHaveLength(2);
    expect(rules[0]).toEqual((original.componentRules as Json[])[0]);
    expect(unkeyed(rules[1])).toEqual(unkeyed((original.componentRules as Json[])[0]));
    expect(new Set(rules.map(rule => rule.key)).size).toBe(2);
    expect(blocks).toHaveLength(2);
    expect(blocks[0]).toEqual((original.composition as Json[])[0]);
    expect(unkeyed(blocks[1])).toEqual(unkeyed((original.composition as Json[])[0]));
    expect(new Set(blocks.map(rule => rule.key)).size).toBe(2);
    validateAndCompile({ "copy-source": entry });
  });

  it("borrows the rules of a reopened blueprint with X + Y under keys of their own", () => {
    const source = reopen("copy-source");
    S.openAbility(AbilityId.INTIMIDATE);
    S.ops.copyAll(source.id);
    const { delta, errors } = editor.studio.buildDelta();
    expect(errors).toEqual([]);
    const entry = Object.values(delta).find(item => item.name === "Intimidate (edited)") as Json;
    expect(entry.includes).toEqual([AbilityId.INTIMIDATE]);
    const rules = entry.componentRules as Json[];
    const blocks = entry.composition as Json[];
    expect(rules.length).toBeGreaterThan(0);
    expect(blocks.length).toBeGreaterThan(0);
    expect(new Set(rules.map(rule => rule.key)).size).toBe(rules.length);
    expect(new Set(blocks.map(rule => rule.key)).size).toBe(blocks.length);
    validateAndCompile({ "intimidate-edited": entry });
    expect(editor.errors).toEqual([]);
  });

  it("refuses to save two rules under one key", () => {
    const ability = reopen("copy-source") as FlowAbility & { rules: (FlowRule & { loaded?: unknown })[] };
    // Force the copy of the first rule (Duplicate puts it right after) to claim the first rule's saved key, the way
    // the old Duplicate did.
    const [first, copy] = ability.rules;
    copy.loaded = first.loaded;
    S.ops.setDesc("Copy Source, with a rule that claims another's key.");
    const { errors } = editor.studio.buildDelta();
    expect(errors.some(error => /Two rules would be saved under the same name/.test(error))).toBe(true);
    copy.loaded = undefined;
  });
});
