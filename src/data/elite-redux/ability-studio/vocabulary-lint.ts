/*
 * SPDX-FileCopyrightText: 2024-2026 Pagefault Games
 *
 * SPDX-License-Identifier: AGPL-3.0-only
 */

// PURE file: no game imports. The L0 naming lint (spec section 8.5) for the VOCABULARY entries: every WHEN, condition,
// effect and guard. decl-naming.ts lints the class declarations; this file applies the same rules (no code words, length
// limits, unique labels per column, at least 3 synonyms) plus the column rules of spec 8.1: triggers start with
// "When" or "While", effects start with a verb, settings name what they control, and choices show player words.

import { codeWordProblems, MAX_LABEL_LENGTH, MAX_SUMMARY_LENGTH } from "./decl-naming";
import {
  BROWSE_CATEGORIES,
  CONDITION_REGISTRY,
  EFFECT_REGISTRY,
  type EffectDef,
  GUARD_REGISTRY,
  PALETTE_GROUPS,
  type ParamDef,
  vocabularyTextIds,
  WHEN_LANES,
  WHEN_PLACES,
  WHEN_REGISTRY,
  WHEN_STATIONS,
  type WhenPlace,
} from "./vocabulary/index";

/** The first words an effect label may start with (spec 8.1: effects start with a verb). */
export const EFFECT_VERBS: ReadonlySet<string> = new Set([
  "Add",
  "Arm",
  "Be",
  "Block",
  "Bounce",
  "Bring",
  "Cap",
  "Change",
  "Clear",
  "Consume",
  "Cure",
  "Deal",
  "Eat",
  "Extend",
  "Faint",
  "Force",
  "Give",
  "Heal",
  "Hit",
  "Hurt",
  "Ignore",
  "Land",
  "Lift",
  "Limit",
  "Make",
  "Move",
  "Multiply",
  "Pass",
  "Put",
  "Raise",
  "Remove",
  "Reset",
  "Restore",
  "Return",
  "Set",
  "Show",
  "Shorten",
  "Spend",
  "Steal",
  "Stop",
  "Survive",
  "Switch",
  "Take",
  "Transfer",
  "Treat",
  "Use",
  "Works",
]);

const CONSTANT = /^[A-Z][A-Z0-9_]+$/;
/** A choice that reads like code: hyphenated, underscored or camelCase (plain single words such as "Last" are fine). */
const CODE_LIKE = /[-_]|^[a-z]+[A-Z]/;
/** The {param} markers of a label template are filled in by the editor, so they are not part of the visible words. */
const MARKER = /{[A-Za-z0-9_]+}/g;

/** The {param} names a label template mentions. */
function markerNames(label: string): string[] {
  return [...label.matchAll(/\{([A-Za-z0-9_]+)\}/g)].map(match => match[1]);
}

/**
 * The palette metadata of every effect (Item Studio redesign): a Title Case `title` without braces, one of the eight
 * palette groups, `aliasOf` naming a real canonical effect (hidden aliases only), label variants that name real
 * triggers and params and follow the label rules, and label markers that name real params.
 */
export function effectPaletteProblems(
  effects: readonly EffectDef[] = EFFECT_REGISTRY,
  whenIds: ReadonlySet<string> = new Set(WHEN_REGISTRY.map(when => when.id)),
): string[] {
  const problems: string[] = [];
  const groups = new Set<string>(PALETTE_GROUPS.map(group => group.id));
  const byId = new Map(effects.map(effect => [effect.id, effect]));
  for (const effect of effects) {
    const owner = `effect "${effect.id}"`;
    const title = effect.title.trim();
    if (title.length === 0) {
      problems.push(`${owner}: needs a title`);
    } else if (/[{}]/.test(title) || !/^[A-Z0-9]/.test(title)) {
      problems.push(`${owner}: the title "${title}" must be Title Case words without braces`);
    }
    if (!groups.has(effect.paletteGroup)) {
      problems.push(`${owner}: "${effect.paletteGroup}" is not a palette group (${[...groups].join(", ")})`);
    }
    if (effect.aliasOf !== undefined) {
      const canonical = byId.get(effect.aliasOf);
      if (canonical === undefined || canonical.aliasOf !== undefined || !canonical.implemented) {
        problems.push(`${owner}: aliasOf "${effect.aliasOf}" must name a runnable canonical effect`);
      } else if (canonical.kind !== effect.kind || canonical.modifies !== effect.modifies) {
        problems.push(`${owner}: its canonical effect "${effect.aliasOf}" changes a different value`);
      }
      if (effect.paletteHidden !== true) {
        problems.push(`${owner}: an alias must be hidden from the palette (paletteHidden)`);
      }
    }
    const params = new Set(effect.params.map(param => param.id));
    const labels = [effect.label, ...(effect.labelVariants ?? []).map(variant => variant.label)];
    for (const label of labels) {
      for (const marker of markerNames(label)) {
        if (!params.has(marker)) {
          problems.push(`${owner}: the label "${label}" mentions {${marker}} but there is no such setting`);
        }
      }
    }
    for (const variant of effect.labelVariants ?? []) {
      const where = `${owner} label variant "${variant.label}"`;
      if (variant.when !== undefined && !whenIds.has(variant.when)) {
        problems.push(`${where}: there is no trigger called "${variant.when}"`);
      }
      for (const key of [...Object.keys(variant.params ?? {}), ...(variant.nonZero ?? [])]) {
        if (!params.has(key)) {
          problems.push(`${where}: there is no setting called "${key}"`);
        }
      }
      if (variant.label.length > MAX_LABEL_LENGTH) {
        problems.push(`${where}: the label is longer than ${MAX_LABEL_LENGTH} characters`);
      }
      const first = variant.label.trim().split(/\s+/)[0] ?? "";
      if (!EFFECT_VERBS.has(first)) {
        problems.push(`${where}: the label must start with a verb`);
      }
      problems.push(...codeWordProblems(variant.label.replace(MARKER, ""), `${where}`));
    }
  }
  return problems;
}

function paramProblems(owner: string, params: readonly ParamDef[]): string[] {
  const problems: string[] = [];
  for (const param of params) {
    const where = `${owner} setting "${param.id}"`;
    const label = param.label.trim();
    if (label.length === 0) {
      problems.push(`${where} has an empty label`);
      continue;
    }
    if (label.length > MAX_LABEL_LENGTH * 2) {
      problems.push(`${where} label is longer than ${MAX_LABEL_LENGTH * 2} characters`);
    }
    problems.push(...codeWordProblems(label, `${where} label`).map(text => `${owner}: ${text}`));
    if (param.control === "select") {
      for (const option of param.options ?? []) {
        const shown = param.optionLabels?.[option];
        // A choice is fine when it has player words or is a plain word; enum constants need player words too, because
        // the editor shows a choice without optionLabels as written.
        if (shown === undefined && (CONSTANT.test(option) || CODE_LIKE.test(option))) {
          problems.push(`${where} shows the code word "${option}"; give it player words in optionLabels`);
        }
        if (shown !== undefined) {
          problems.push(...codeWordProblems(shown, `${where} choice "${option}"`).map(text => `${owner}: ${text}`));
        }
      }
    }
    // A text box shows its default as written; typed player names resolve, so the default must be one too ("Splash").
    if (param.control === "text" && typeof param.default === "string" && CONSTANT.test(param.default)) {
      problems.push(`${where} default "${param.default}" is a code word; use the player name`);
    }
  }
  return problems;
}

export interface VocabularyEntryText {
  readonly id: string;
  readonly label: string;
  readonly summary: string;
  readonly category: string;
  readonly synonyms: readonly string[];
  readonly examples?: readonly string[];
  readonly params?: readonly ParamDef[];
}

export function entryProblems(kind: string, entry: VocabularyEntryText): string[] {
  const owner = `${kind} "${entry.id}"`;
  const problems: string[] = [];
  const label = entry.label.trim();
  if (label.length === 0) {
    problems.push(`${owner}: the label is empty`);
  }
  if (label.length > MAX_LABEL_LENGTH) {
    problems.push(`${owner}: the label is ${label.length} characters, the limit is ${MAX_LABEL_LENGTH}: "${label}"`);
  }
  problems.push(...codeWordProblems(label.replace(MARKER, ""), `${owner} label`));
  const summary = entry.summary.trim();
  if (summary.length === 0) {
    problems.push(`${owner}: the summary is empty`);
  } else if (summary.length > MAX_SUMMARY_LENGTH) {
    problems.push(`${owner}: the summary is ${summary.length} characters, the limit is ${MAX_SUMMARY_LENGTH}`);
  }
  problems.push(...codeWordProblems(summary, `${owner} summary`));
  if (!(BROWSE_CATEGORIES as readonly string[]).includes(entry.category)) {
    problems.push(`${owner}: "${entry.category}" is not a browse category`);
  }
  const synonyms = new Set(entry.synonyms.map(word => word.trim().toLowerCase()).filter(word => word.length > 0));
  if (synonyms.size < 3) {
    problems.push(`${owner}: needs at least 3 different search words, has ${synonyms.size}`);
  }
  if (entry.examples !== undefined && entry.examples.every(example => example.trim().length === 0)) {
    problems.push(`${owner}: needs at least 1 example phrase`);
  }
  problems.push(...paramProblems(owner, entry.params ?? []));
  return problems;
}

function duplicateLabels(kind: string, entries: readonly { id: string; label: string }[]): string[] {
  const seen = new Map<string, string>();
  const problems: string[] = [];
  for (const { id, label } of entries) {
    const key = label.trim().toLowerCase().replace(/\s+/g, " ");
    const other = seen.get(key);
    if (other === undefined) {
      seen.set(key, id);
    } else {
      problems.push(`${kind} "${id}" and "${other}" share the label "${label}"; say how they differ`);
    }
  }
  return problems;
}

/**
 * Every WHEN names its moment of the turn (when-stations.ts), so the Ability Studio's turn strip never guesses; a
 * new trigger without one would silently fall into "Any time".
 */
export function whenPlaceProblems(
  whens: readonly { readonly id: string; readonly station?: string; readonly lane?: string }[] = WHEN_REGISTRY,
  places: Readonly<Record<string, WhenPlace>> = WHEN_PLACES,
): string[] {
  const problems: string[] = [];
  for (const when of whens) {
    if (when.station === undefined) {
      problems.push(`trigger "${when.id}": give it a station (the moment of the turn) in vocabulary/when-stations.ts`);
    } else if (!(WHEN_STATIONS as readonly string[]).includes(when.station)) {
      problems.push(`trigger "${when.id}": "${when.station}" is not a station (${WHEN_STATIONS.join(", ")})`);
    }
    if (when.lane !== undefined && !(WHEN_LANES as readonly string[]).includes(when.lane)) {
      problems.push(`trigger "${when.id}": "${when.lane}" is not a lane (${WHEN_LANES.join(", ")}, or leave it out)`);
    }
  }
  const ids = new Set(whens.map(when => when.id));
  for (const id of Object.keys(places)) {
    if (!ids.has(id)) {
      problems.push(`the station of "${id}" (vocabulary/when-stations.ts) belongs to no trigger`);
    }
  }
  return problems;
}

/** Every plain-language problem in the vocabulary (empty when it passes spec section 8). */
export function vocabularyNamingProblems(): string[] {
  const problems: string[] = [];

  for (const when of WHEN_REGISTRY) {
    problems.push(...entryProblems("trigger", when));
    if (!/^(When|While)\b/.test(when.label)) {
      problems.push(`trigger "${when.id}": the label must start with "When" or "While": "${when.label}"`);
    }
  }
  problems.push(...whenPlaceProblems());
  problems.push(...duplicateLabels("trigger", WHEN_REGISTRY));

  for (const condition of CONDITION_REGISTRY) {
    problems.push(...entryProblems("condition", condition));
  }
  problems.push(...duplicateLabels("condition", CONDITION_REGISTRY));

  for (const effect of EFFECT_REGISTRY) {
    problems.push(...entryProblems("effect", effect));
    const first = effect.label.trim().split(/\s+/)[0] ?? "";
    if (!EFFECT_VERBS.has(first)) {
      problems.push(
        `effect "${effect.id}": the label must start with a verb (or add "${first}" to EFFECT_VERBS): "${effect.label}"`,
      );
    }
  }
  problems.push(...duplicateLabels("effect", EFFECT_REGISTRY));
  problems.push(...effectPaletteProblems());

  for (const guard of GUARD_REGISTRY) {
    problems.push(
      ...entryProblems("safety rule", {
        id: guard.id,
        label: guard.label,
        summary: guard.summary,
        category: guard.category,
        synonyms: guard.synonyms,
      }),
    );
  }
  problems.push(...duplicateLabels("safety rule", GUARD_REGISTRY));

  // Every hand-written text belongs to an entry (a leftover text would describe something that no longer exists).
  const ids = new Set<string>([
    ...WHEN_REGISTRY.map(entry => entry.id),
    ...CONDITION_REGISTRY.map(entry => entry.id),
    ...EFFECT_REGISTRY.map(entry => entry.id),
    ...GUARD_REGISTRY.map(entry => entry.id),
  ]);
  for (const id of vocabularyTextIds()) {
    if (!ids.has(id)) {
      problems.push(`the text of "${id}" describes no trigger, condition, effect or safety rule`);
    }
  }
  return problems;
}
