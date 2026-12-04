/*
 * SPDX-FileCopyrightText: 2024-2026 Pagefault Games
 *
 * SPDX-License-Identifier: AGPL-3.0-only
 */

// The editor page in a jsdom window with the Ability Studio started on the Abilities tab, loading the studio's
// scripts in the order of editor/index.html and the generated editor data. Shared by the Studio's tests.
import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { JSDOM } from "jsdom";

export type Json = Record<string, unknown>;
export interface FlowRule {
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
export interface FlowAbility {
  id: number;
  name: string;
  desc: string;
  rules: FlowRule[];
}
export interface Placement {
  ok: boolean;
  when?: string;
  home?: boolean;
  why: string;
}
export interface FlowStudio {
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
  /** Why an ability can't be saved as it is (empty when it can). */
  saveProblems(ability: FlowAbility): string[];
  /** The blueprint an ability saves as, with id `id`, and why it can't be saved (empty when it can). */
  toBlueprint(ability: FlowAbility, id: number): { entry: Json; problems: string[] };
  /** A saved blueprint read back into a working ability. */
  fromBlueprint(entry: Json): FlowAbility;
  ops: {
    setChance(uid: string, value: number): void;
    setParam(uid: string, path: string, value: string): void;
    setWhen(uid: string, id: string): void;
    setDesc(text: string): void;
    setName(text: string): void;
    dupRule(uid: string): void;
    copyAll(abilityId: number): void;
    placeRule(src: Json, when?: string): string;
    addCond(uid: string, id: string): void;
  };
}
export interface Studio {
  init(options: Json): void;
  setMode(mode: string): void;
  renderContent(root: Element): void;
  handleClick(event: { target: Element }): boolean;
  buildDelta(): { delta: Record<string, Json>; errors: string[] };
  flowStudio(): FlowStudio | null;
  studioView(): string;
}
export interface EditorPage {
  window: JSDOM["window"];
  studio: Studio;
  root: HTMLElement;
  errors: string[];
}

export const read = (path: string): string => readFileSync(resolve(process.cwd(), path), "utf8");
export const data = (file: string): unknown => JSON.parse(read(`editor/data/${file}`));
/** Loaded in the order of editor/index.html. */
export const FLOW_SCRIPTS = [
  "composition-builder",
  "ability-studio-model",
  "ability-studio-core",
  "ability-studio-blueprint",
  "ability-studio-shell",
  "ability-studio-board",
  "ability-studio",
];
const STYLES = ["editor/ability-studio-flow.css", "editor/ability-studio-board.css"];

/** Opens the editor page with `scripts`; `extra` overrides init options, `before` prepares the window. */
export function openEditor(
  scripts: string[],
  extra: Json = {},
  before?: (window: JSDOM["window"]) => void,
): EditorPage {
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
