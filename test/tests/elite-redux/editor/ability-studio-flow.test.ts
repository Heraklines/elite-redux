/*
 * SPDX-FileCopyrightText: 2024-2026 Pagefault Games
 *
 * SPDX-License-Identifier: AGPL-3.0-only
 */

// The Ability Studio (editor/ability-studio-*.js), driven in a jsdom window with the generated editor data exactly as
// editor/index.html loads it:
//  - every ability opens on the turn board: every rule is a card in the column of its moment, the side panel stays
//    closed until a card is selected, and the selected card opens in the inspector;
//  - an edited ability is saved as a blueprint (a new ability, id 20000+) through buildDelta(), the editor's own save
//    path, and that blueprint passes the game's validator and compiles; editing a chance through the card's ring
//    changes the saved blueprint;
//  - "Turn into editable blocks" in the inspector writes the same composition rule as the blueprint editor's Unpack;
//  - placing an effect from the palette lights exactly the moments that can take it (composition-builder's whenFit,
//    Unpack and the save path decide) and says why the others can't; Cancel leaves nothing behind;
//  - the inspector's controls (stat chips, stepper, Me / Foes, chance slider, Start from) change the rule;
//  - a failed AI request says why in plain words and the bar is ready again.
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
import { beforeAll, describe, expect, it, vi } from "vitest";

type Json = Record<string, unknown>;
interface FlowRule {
  uid: string;
  b: number;
  chance: number | null;
  when: string | null;
  conds: unknown[];
  unpack: 1 | string | null;
  unpacked?: unknown;
  from?: string;
  params: { path: string; label: string; value: string }[];
}
interface FlowAbility {
  id: number;
  name: string;
  desc: string;
  rules: FlowRule[];
}
interface Placement {
  ok: boolean;
  when?: string;
  home?: boolean;
  why: string;
}
interface FlowStudio {
  D: {
    abilities: { id: number; n: string; r: { b: number; w?: string }[] }[];
    whens: { id: string; label: string; kind: string; composable?: boolean; station?: string }[];
    blocks: { l: string; w?: string; n: number }[];
  };
  state: { open: number[]; sel: string | null; view: string; homeState: string; dir: string; draft: unknown };
  get(id: number): FlowAbility;
  realAb(): FlowAbility & { extra: { count: number } | null };
  openAbility(id: number): void;
  newAbility(): FlowAbility;
  select(uid: string): void;
  emit(): void;
  place(rule: FlowRule): { station: string };
  placements(src: Json): Record<string, Placement>;
  changedIds(): number[];
  checks(ability: FlowAbility): { level: string; text: string }[];
  startDraft(q: string): void;
  ops: {
    setChance(uid: string, value: number): void;
    setParam(uid: string, path: string, value: string): void;
    setWhen(uid: string, id: string): void;
    setDesc(text: string): void;
    setName(text: string): void;
    dupRule(uid: string): void;
    copyAll(abilityId: number): void;
    placeRule(src: Json, when?: string): string;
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
  "ability-studio-board",
  "ability-studio",
];
const STYLES = ["editor/ability-studio-flow.css", "editor/ability-studio-board.css"];

/** The editor page in a jsdom window, with the studio started on the Abilities tab's Ability Studio mode. */
interface EditorPage {
  window: JSDOM["window"];
  studio: Studio;
  root: HTMLElement;
  errors: string[];
}

function openEditor(scripts: string[], extra: Json = {}, before?: (window: JSDOM["window"]) => void): EditorPage {
  const dom = new JSDOM(
    `<!doctype html><html><head><style>${STYLES.map(read).join("\n")}</style></head><body><header>Editor</header><main id="content"><div id="root"></div></main><button id="save"></button><button id="deploy"></button></body></html>`,
    { runScripts: "outside-only", pretendToBeVisual: true },
  );
  const window = dom.window;
  const errors: string[] = [];
  window.addEventListener("error", event => errors.push(String(event.error?.stack ?? event.message)));
  before?.(window);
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

describe("Ability Studio turn board", () => {
  let editor: EditorPage;
  let S: FlowStudio;
  const click = (element: Element | null) => {
    if (!element) {
      throw new Error("nothing to click");
    }
    element.dispatchEvent(new editor.window.MouseEvent("click", { bubbles: true }));
  };
  const $ = (selector: string) => editor.root.querySelector(selector);
  const text = (selector: string) => $(selector)?.textContent?.replace(/\s+/g, " ").trim() ?? "";
  const panel = () => $(".ers .side-p");
  const card = (rule: FlowRule) => `.card[data-rule="${rule.uid}"]`;
  /** The studio's own root (the `.ers` element inside the editor's content). */
  const studioRoot = () => $(".ers") as HTMLElement;
  /** The block index of rule `index` of ability `id` as the folded data has it. */
  const blockOf = (id: number, index = 0) =>
    (S.D.abilities.find(a => a.id === id) as { r: { b: number }[] }).r[index].b;

  beforeAll(() => {
    editor = openEditor(FLOW_SCRIPTS);
    S = editor.studio.flowStudio() as FlowStudio;
  }, 120_000);

  it("opens on the turn board: the moments as columns, side panel closed, one header and one primary action", () => {
    expect(editor.studio.studioView()).toBe("flow");
    expect(editor.root.querySelectorAll(".ers .ers-view tr[data-act='open']").length).toBeGreaterThan(50);
    S.openAbility(AbilityId.INTIMIDATE);
    expect(editor.root.querySelectorAll(".ers .stage .bc")).toHaveLength(9);
    expect([...editor.root.querySelectorAll(".ers .bc")].map(c => (c as HTMLElement).dataset.station)).toEqual([
      "enter",
      "start",
      "use",
      "calc",
      "land",
      "ko",
      "end",
      "leave",
      "any",
    ]);
    expect(panel()).toBeNull();
    expect(editor.root.querySelectorAll(".ers .sh")).toHaveLength(1);
    expect(text(".ers .sh .save")).toContain("Save as new ability");
    // The palette is on screen with every placeable block.
    expect(editor.root.querySelectorAll(".ers .dock .ef[data-ef]").length).toBeGreaterThan(500);
    expect(editor.errors).toEqual([]);
  });

  it("puts every rule of every ability as a card in the column of its moment", () => {
    const problems: string[] = [];
    S.D.abilities.forEach((raw, n) => {
      const where = `${raw.n} (#${raw.id})`;
      try {
        S.state.open = [];
        S.state.sel = null;
        S.openAbility(raw.id);
        const ability = S.get(raw.id);
        if (ability.rules.length === 0 && !$(".ers .bd-empty")) {
          problems.push(`${where}: no rules and no empty-state`);
        }
        for (const rule of ability.rules) {
          const station = S.place(rule).station;
          if (!$(`.ers .bc[data-station="${station}"] ${card(rule)}`)) {
            problems.push(`${where}: rule ${ability.rules.indexOf(rule) + 1} is not a card in the ${station} column`);
          }
        }
        if (panel()) {
          problems.push(`${where}: the side panel opened without a card selected`);
        }
        // Every 25th ability: each rule opens in the inspector.
        if (n % 25 === 0) {
          for (const rule of ability.rules) {
            S.select(rule.uid);
            if (!panel()?.querySelector(".ins")) {
              problems.push(`${where}: the inspector did not open for rule ${ability.rules.indexOf(rule) + 1}`);
            }
            S.select(rule.uid);
          }
          if (panel()) {
            problems.push(`${where}: the side panel stayed open after the card was unselected`);
          }
        }
      } catch (error) {
        problems.push(`${where}: ${(error as Error).stack ?? error}`);
      }
    });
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
    const rules = flame.componentRules as Json[];
    expect(rules).toHaveLength(flameBody.rules.length);
    expect((rules[0].effects as Json[])[0].parameterOverrides).toEqual({ chance: 50 });
    expect(rules.slice(1).every(rule => (rule.effects as Json[]).every(effect => !effect.parameterOverrides))).toBe(
      true,
    );
    expect(intim.includes).toEqual([AbilityId.INTIMIDATE]);
    expect(intim.description).toBe("Lowers the foes' Attack on entry.");

    const compiled = validateAndCompile({ "flame-body-edited": flame, "intimidate-edited": intim });
    expect(compiled[0].attrs.length).toBeGreaterThanOrEqual(flameBody.rules.length);
    expect(compiled[1].attrs.length).toBe(allAbilities[AbilityId.INTIMIDATE].attrs.length);
  });

  it("refuses, in plain words and in one place, a change the game can't save yet", () => {
    const flameBody = S.get(AbilityId.FLAME_BODY);
    S.openAbility(flameBody.id);
    S.ops.setWhen(flameBody.rules[0].uid, "event.on-entry");
    const { errors } = editor.studio.buildDelta();
    expect(errors.some(error => /Flame Body \(edited\): Rule 1: changing when it runs/.test(error))).toBe(true);
    // The card carries the message; the header says it can't save; no warning box above the board.
    expect(text(`${card(flameBody.rules[0])} .cd-warn`)).toMatch(/changing when it runs/);
    expect(text(".ers .sh .pill.st.warn")).toMatch(/^Can’t save:/);
    expect($(".ers .sh .save")?.classList.contains("warn")).toBe(true);
    expect($(".ers .attn")).toBeNull();
    S.ops.setWhen(flameBody.rules[0].uid, "event.after-hit");
    expect(editor.studio.buildDelta().errors).toEqual([]);
  });

  it("turns a rule into editable blocks from the inspector exactly as the blueprint editor's Unpack does", () => {
    const multiscale = S.get(AbilityId.MULTISCALE);
    S.openAbility(multiscale.id);
    const rule = multiscale.rules.find(item => item.unpack === 1) as FlowRule;
    expect(rule).toBeDefined();
    click($(card(rule)));
    expect(panel()?.querySelector(".ins")).not.toBeNull();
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

  it("edits a chance through the ring on the card, and the saved blueprint follows", () => {
    const flameBody = S.get(AbilityId.FLAME_BODY);
    S.openAbility(flameBody.id);
    S.state.sel = null;
    S.emit();
    const ring = $(`${card(flameBody.rules[0])} .cd-ch`);
    expect(ring?.textContent).toMatch(/^\d+%$/);
    click(ring);
    const input = $(".ers .pop input[type='number']") as HTMLInputElement;
    expect(input).not.toBeNull();
    input.value = "45";
    input.dispatchEvent(new editor.window.Event("input", { bubbles: true }));
    input.dispatchEvent(new editor.window.KeyboardEvent("keydown", { key: "Enter", bubbles: true }));
    expect($(".ers .pop")).toBeNull();
    expect(text(`${card(flameBody.rules[0])} .cd-ch`)).toBe("45%");
    const { delta, errors } = editor.studio.buildDelta();
    expect(errors).toEqual([]);
    const flame = Object.values(delta).find(entry => entry.name === "Flame Body (edited)") as Json;
    expect(((flame.componentRules as Json[])[0].effects as Json[])[0].parameterOverrides).toEqual({ chance: 45 });
    validateAndCompile({ "flame-body-edited": flame });
    expect(editor.errors).toEqual([]);
  });

  it("reads each card as tiles and a phrase, with every follow-up visible", () => {
    const flameBody = S.get(AbilityId.FLAME_BODY);
    S.openAbility(flameBody.id);
    expect(text(`${card(flameBody.rules[0])} .cd-ph`)).toBe("Give a contact attacker Burn");
    expect($(`${card(flameBody.rules[0])} .cd-ph [data-act='param']`)?.textContent).toBe("Burn");
    const intimidate = S.get(AbilityId.INTIMIDATE);
    S.openAbility(intimidate.id);
    const first = card(intimidate.rules[0]);
    expect(text(`${first} .cd-ph`)).toMatch(/^Lower each foe’s Attack by 1\b/);
    expect(text(`${first} .tl`)).toBe("Attack ▼1 on foes");
    // The Fear follow-up is on the card, never behind "+N options", and its 10% counts as used.
    expect(text(`${first} .cd-fu`)).toMatch(/then 10% chance: Fear for 2 turns/);
    expect($(".ers .tk-more")).toBeNull();
    expect(S.checks(intimidate).map(c => c.text)).not.toContainEqual(expect.stringMatching(/The text says 10%/));
    S.openAbility(AbilityId.INTREPID_SWORD);
    expect(text(".ers .card .cd-ph")).toMatch(/raise my Attack by 1\b/i);
    const multiscale = S.get(AbilityId.MULTISCALE);
    S.openAbility(multiscale.id);
    expect(text(`${card(multiscale.rules[0])} .cd-ph`)).toBe("Damage I take is multiplied by ×0.5");
    // In the inspector the follow-up is explained as fixed, and the rule is one sentence on top.
    S.openAbility(intimidate.id);
    S.select(intimidate.rules[0].uid);
    expect(text(".ers .ins .in-s")).toBe(
      "When I enter the battle: lower each foe’s Attack by 1, then 10% chance: Fear for 2 turns.",
    );
    expect(text(".ers .ins .in-fu")).toMatch(/Fixed by the game/);
    expect(text(".ers .ins .built")).toMatch(/Fear for 2 turns” is not a block yet/);
    S.select(intimidate.rules[0].uid);
    const { delta, errors } = editor.studio.buildDelta();
    expect(errors).toEqual([]);
    validateAndCompile(delta);
    expect(editor.errors).toEqual([]);
  });

  it("lights only the moments that can take an effect, says why the others can't, and agrees with the save", () => {
    const whenFit = new Set(S.D.whens.filter(w => w.composable === true).map(w => w.id));
    const stationOf = (id: string) => S.place({ when: id } as FlowRule).station;
    const composableAt = new Set([...whenFit].map(stationOf));
    // Flame Body's contact burn can't be taken apart: only its own moment.
    const flame = S.placements({ b: blockOf(AbilityId.FLAME_BODY) });
    const home = Object.entries(flame).filter(([, f]) => f.ok);
    expect(home).toHaveLength(1);
    expect(home[0][1].home).toBe(true);
    for (const [station, f] of Object.entries(flame)) {
      if (!f.ok) {
        expect(f.why, station).toMatch(/built into the game|can’t be moved|Only effects made for/);
      }
    }
    // Intrepid Sword's rule can be taken apart: it fits its own moment and only moments the block builder can run,
    // and a calculation moment can't run it.
    const stat = S.placements({ b: blockOf(AbilityId.INTREPID_SWORD) });
    const moved = Object.entries(stat).filter(([, f]) => f.ok && !f.home);
    expect(moved.length).toBeGreaterThan(0);
    for (const [station, f] of Object.entries(stat)) {
      if (f.ok && !f.home) {
        expect(composableAt.has(station), station).toBe(true);
        expect(whenFit.has(f.when as string)).toBe(true);
      }
      if (!f.ok) {
        expect(f.why, station).not.toBe("");
      }
    }
    expect(stat.calc.ok).toBe(false);
    // A placement that fits also saves.
    const created = S.newAbility();
    S.openAbility(created.id);
    S.ops.placeRule({ b: blockOf(AbilityId.INTREPID_SWORD) }, moved[0][1].when);
    S.ops.setDesc("Raises a stat at another moment.");
    const { delta, errors } = editor.studio.buildDelta();
    expect(errors).toEqual([]);
    validateAndCompile(delta);
  });

  it("places an effect by clicking its tile and then a glowing moment; Escape leaves nothing behind", () => {
    const created = S.newAbility();
    S.openAbility(created.id);
    // An empty new ability is not a change yet.
    expect(S.changedIds()).not.toContain(created.id);
    const block = blockOf(AbilityId.INTREPID_SWORD);
    click($(`.ers .dock .ef[data-ef="b:${block}"]`));
    expect(studioRoot().classList.contains("placing")).toBe(true);
    const fits = S.placements({ b: block });
    const lit = [...editor.root.querySelectorAll(".ers .bc.ok")].map(c => (c as HTMLElement).dataset.station);
    expect(lit.sort()).toEqual(
      Object.entries(fits)
        .filter(([, f]) => f.ok)
        .map(([s]) => s)
        .sort(),
    );
    // A dim moment says why on hover.
    const dim = $(".ers .bc.no") as HTMLElement;
    expect(dim.title).not.toBe("");
    editor.window.document.dispatchEvent(new editor.window.KeyboardEvent("keydown", { key: "Escape", bubbles: true }));
    expect(studioRoot().classList.contains("placing")).toBe(false);
    expect(S.get(created.id).rules).toHaveLength(0);
    expect(S.changedIds()).not.toContain(created.id);
    // Click, then the Enter battle column: one rule, selected, in the inspector.
    click($(`.ers .dock .ef[data-ef="b:${block}"]`));
    click($(".ers .bc[data-station='enter']"));
    const rules = S.get(created.id).rules;
    expect(rules).toHaveLength(1);
    expect(rules[0].when).toBe("event.on-entry");
    expect(S.state.sel).toBe(rules[0].uid);
    expect(panel()?.querySelector(".ins")).not.toBeNull();
    expect(S.changedIds()).toContain(created.id);
    expect(editor.errors).toEqual([]);
  });

  it("changes a placed rule with the inspector's controls, and Quick Start saves in a few clicks", () => {
    const created = S.newAbility();
    S.openAbility(created.id);
    S.ops.setName("Quick Start");
    click($(`.ers .dock .ef[data-ef="b:${blockOf(AbilityId.INTREPID_SWORD)}"]`));
    click($(".ers .bc[data-station='enter']"));
    const rule = () => S.get(created.id).rules[0];
    const value = (label: RegExp) => rule().params.find(p => label.test(p.label))?.value;
    // A new rule starts plain: it raises, on me, without the Intimidate rules.
    expect(value(/^Stages$/)).toBe("+1");
    expect(value(/^Self Target$/)).toBe("Yes");
    expect(value(/^Intimidate$/)).toBe("No");
    // Start from: Embody Aspect's Speed +1.
    const speedStart = [...editor.root.querySelectorAll(".ers .ins .from .chip")].find(c =>
      /Speed ▲1 on me/.test(c.textContent ?? ""),
    );
    click(speedStart as Element);
    expect(value(/^Stats$/)).toBe("SPD");
    expect(rule().from).toBe("Embody Aspect");
    // Stat chips add and remove stats.
    click($(".ers .ins .chips .ch[data-v='ATK']"));
    expect(value(/^Stats$/)).toBe("ATK, SPD");
    click($(".ers .ins .chips .ch[data-v='ATK']"));
    expect(value(/^Stats$/)).toBe("SPD");
    // The stepper skips 0 and stays within ±6.
    click($(".ers .ins [data-act='bd-step'][data-d='-1']"));
    expect(value(/^Stages$/)).toBe("-1");
    click($(".ers .ins [data-act='bd-step'][data-d='1']"));
    expect(value(/^Stages$/)).toBe("+1");
    // Me / Foes.
    click($(".ers .ins .seg [data-v='No']"));
    expect(value(/^Self Target$/)).toBe("No");
    click($(".ers .ins .seg [data-v='Yes']"));
    expect(value(/^Self Target$/)).toBe("Yes");
    // The card says it in tiles.
    expect(text(`${card(rule())} .tl`)).toBe("Speed ▲1 on me");
    // The text from the rules, then save.
    click($(".ers [data-act='write-text']"));
    expect(S.get(created.id).desc).toMatch(/Speed/);
    const { delta, errors } = editor.studio.buildDelta();
    // (The new ability the placing test left without text is still pending; only Quick Start's own errors count.)
    expect(errors.filter(error => error.startsWith("Quick Start"))).toEqual([]);
    const entry = Object.values(delta).find(item => item.name === "Quick Start") as Json;
    expect(entry.id).toBeGreaterThanOrEqual(20000);
    validateAndCompile({ "quick-start": entry });
    expect(editor.errors).toEqual([]);
  });

  it("moves the chance with the inspector's slider and presets", () => {
    const flameBody = S.get(AbilityId.FLAME_BODY);
    S.openAbility(flameBody.id);
    S.state.sel = null;
    S.select(flameBody.rules[0].uid);
    const slider = $(".ers .ins [data-bd-chance]") as HTMLInputElement;
    slider.value = "70";
    slider.dispatchEvent(new editor.window.Event("input", { bubbles: true }));
    expect(S.get(AbilityId.FLAME_BODY).rules[0].chance).toBe(70);
    click($(".ers .ins [data-act='bd-chance'][data-v='20']"));
    expect(S.get(AbilityId.FLAME_BODY).rules[0].chance).toBe(20);
    expect(text(`${card(flameBody.rules[0])} .cd-ch`)).toBe("20%");
  });

  it("counts what to fix in the header's Checks pill and opens the checks from it", () => {
    const created = S.newAbility();
    S.openAbility(created.id);
    const warn = S.checks(S.get(created.id)).filter(c => c.level === "warn").length;
    expect(warn).toBeGreaterThan(0);
    expect(text(".ers .sh .pill.warn")).toBe(`!${warn} to fix`);
    click($(".ers .sh .pill[data-tab='checks']"));
    expect(text(".ers .side-h h3")).toBe("Checks");
    // An empty new ability offers no undo.
    expect(($(".ers .sh [data-act='undo']") as HTMLButtonElement).disabled).toBe(true);
  });

  it("shows on the home list the share of rules fully built from blocks, not of rules with a block", () => {
    const state = S.state as FlowStudio["state"] & { homeLimit: number; homeGroup: string | null; q: string };
    state.view = "home";
    state.homeState = "all";
    state.homeGroup = null;
    state.q = "";
    state.homeLimit = S.D.abilities.length;
    S.emit();
    const header = $(".ers th button[data-k='ready']");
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
    const threeToOne = S.D.abilities.find(raw => raw.n === "3 > 1");
    expect(threeToOne && fullyRebuilt(threeToOne)).toBe(false);
    expect(shown.get(threeToOne?.id ?? -1)).toBeLessThan(100);
    expect(shown.get(AbilityId.MULTISCALE)).toBe(100);
    expect(editor.errors).toEqual([]);
  });
});

describe("Ability Studio AI bar", () => {
  it("says in plain words why the AI can't be reached and is ready to build again", async () => {
    const page = openEditor(FLOW_SCRIPTS, { aiEndpoint: "https://ai.example.invalid" }, window => {
      (window as unknown as { fetch: () => Promise<never> }).fetch = () =>
        Promise.reject(new TypeError("Failed to fetch"));
    });
    const S = page.studio.flowStudio() as FlowStudio;
    S.openAbility(AbilityId.INTIMIDATE);
    S.startDraft("make it raise Speed");
    // The refused request settles on a microtask; wait for the draft to end, not for a guessed time.
    await vi.waitFor(() => expect(S.state.draft).toBeNull());
    expect(S.state.draft).toBeNull();
    const message = page.root.querySelector(".ers .c-err")?.textContent ?? "";
    expect(message).toContain("The AI helper only works in the live editor");
    expect(message).not.toContain("Failed to fetch");
    expect(page.root.querySelector(".ers .ers-aigo")?.textContent).toBe("Build");
    expect((page.root.querySelector(".ers .ers-aigo") as HTMLButtonElement).disabled).toBe(false);
  });
});

// Saved blueprints reopened in the Studio: a rule it can't show exactly is carried through, and reopening then
// saving after a rename only writes every rule back exactly as it was saved.
describe("Ability Studio: saved blueprints round trip", () => {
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
    // Flame Body's contact rule rolls its own 30%; a 50% wrapper on top is something the Studio can't show.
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
    // An included ability, a rule the Studio unpacked, a hand-made block rule and an older-style rule.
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
    // A rule that can't Unpack (Flame Body's contact burn) and a rule the Studio unpacked (Multiscale).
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
      expect(ability.rules, `${key}: nothing the Studio can't show exactly becomes an editable rule`).toEqual([]);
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
    const [first, copy] = ability.rules;
    copy.loaded = first.loaded;
    S.ops.setDesc("Copy Source, with a rule that claims another's key.");
    const { errors } = editor.studio.buildDelta();
    expect(errors.some(error => /Two rules would be saved under the same name/.test(error))).toBe(true);
    copy.loaded = undefined;
  });
});
