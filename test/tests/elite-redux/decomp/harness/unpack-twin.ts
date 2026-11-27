/*
 * SPDX-FileCopyrightText: 2024-2026 Pagefault Games
 *
 * SPDX-License-Identifier: AGPL-3.0-only
 */

// The Unpack twin: proves ONE gates.json row (abilityId:attrIndex) is its class. The dump
// (tools/dump-composition-data.test.ts) offers Unpack for a row only when its key is in the declaration's
// `DeclEffect.unpackRows`, and a key may be listed there only when a test calls `expectUnpackRowMatchesClass` with it
// (L0 checks it): no row opens without its own twin, however plainly the class is the block.
//
// How it compares, on the L2 battle twin (twin.ts), not on fakes: a fake world only shows what its author thought to
// fake, while the twin runs the real engine on both sides with the same pinned seed and diffs everything a player can
// see (HP, stages, status, weather, terrain, arena tags, messages, flyouts, queued phases, every random draw).
//   1. the row is built by the dump's own builder (gate-row.ts `gateRow`), so it is byte for byte the row the editor
//      would read;
//   2. it becomes the rule the editor's Unpack writes (composition-builder.js unpackInfo: `{ when, if, do, chance }`)
//      and is compiled by the runtime compiler of blueprint compositions (compile-composition.ts `compileComposition`);
//   3. the ability is rebuilt with that one attr replaced by the compiled rule, every other attr untouched, in place.
//      The editor moves the rule behind the later componentRules, but unpackInfo refuses whenever one of them runs in
//      a dispatch pass of the class, and keeps the fainted flag and entry order the source ability gave the blueprint
//      (editor/unpack-order.test.ts), so in every pass the order and the ability's own flags are the ones tested here;
//   4. original and rebuild run every scenario of the class (its WHEN's template times its declared probes) plus the
//      scenarios the caller adds for the states the row's WHEN and settings depend on;
//   5. the traces must be identical, the attr evaluations included (the carrier's class name is mapped to the class's,
//      so a different canApply or apply outcome still shows), the original must reach the attr in every scenario, and
//      the class must really act in at least one scenario, so a twin of two idle battles fails. Acting is an apply
//      outside a preview, or an apply inside a preview whose result the engine then USES: some answers exist only as a
//      preview (`Move.getPriority` defaults to simulated and the turn order passes true, so a priority class never
//      applies outside one). Such a preview counts only where a third battle, the original with the class's `apply`
//      turned into a no-op (same canApply, same draws), shows the player something different (`ConsumedPreview`); a
//      preview whose result nobody reads (a probe) changes nothing there and still proves nothing.
import type { AbAttr } from "#abilities/ab-attrs";
import { type DeclRegistry, declRegistry } from "#data/elite-redux/ability-studio/decl-registry";
import type { CompositionRuleV2 } from "#data/elite-redux/ability-studio/vocabulary/composition-types";
import { compileComposition } from "#data/elite-redux/ability-studio/vocabulary/evaluate/compile-composition";
import { getWhen } from "#data/elite-redux/ability-studio/vocabulary/when-registry";
import Phaser from "phaser";
import { expect } from "vitest";
import { diffTraces, type TraceData, type TraceDifference } from "./battle-trace";
import { gateRow, type Json, siteOfRow } from "./gate-row";
import { rebuildAbility, registerShadow, unregisterShadows } from "./rebuild";
import { type Axes, describeAxes, type ScenarioSpec, templateForWhen } from "./scenarios";
import {
  allocateShadowId,
  describeTwinFailure,
  liveAbility,
  scenariosFor,
  type TwinOutcome,
  type TwinScenario,
  twinById,
} from "./twin";

/** A scenario a proof adds: a template (default: the WHEN's own) and the state axes to start from. */
export interface UnpackScenario {
  readonly template?: ScenarioSpec;
  readonly axes?: Axes;
}

export interface UnpackTwinOptions {
  /** Scenarios on top of the class's declared ones: the states the row's WHEN and settings depend on. */
  readonly scenarios?: readonly UnpackScenario[];
}

export interface UnpackRowTwin {
  readonly rowKey: string;
  /** The rule the editor's Unpack writes for this row. */
  readonly rule: CompositionRuleV2;
  readonly outcomes: readonly TwinOutcome[];
  /** Plain-language failures; empty = the unpacked rule behaved exactly as the class in every scenario. */
  readonly failures: readonly string[];
  /** Scenarios where the class applied only in previews and the battle changed once its apply did nothing. */
  readonly consumedPreviews: readonly ConsumedPreview[];
}

/** A scenario in which the engine used the result of the class's preview apply. */
export interface ConsumedPreview {
  readonly label: string;
  /** What the player sees differently when the class's apply does nothing (messages, flyouts, phases, field). */
  readonly differences: readonly TraceDifference[];
}

/** No declarations: every attr but the replaced one is carried over unchanged. */
const NO_DECLARATIONS: DeclRegistry = { get: () => undefined, has: () => false, all: () => [] };

let phaserGame: Phaser.Game | undefined;

/** The rule `unpackInfo` (editor/composition-builder.js) writes for a usable row. */
export function unpackedRule(row: Json): CompositionRuleV2 {
  const ifList = row.if as readonly unknown[];
  // gates.json data; compileComposition validates it as the editor does.
  const rule = {
    key: "unpacked",
    when: { block: row.when },
    ...(ifList.length > 0 ? { if: ifList } : {}),
    do: row.do,
    chance: 100,
  } as CompositionRuleV2;
  return rule;
}

/** The rebuild's evaluations of the compiled rule, named as the class's, so the attr-event lists compare. */
function asClassEvents(trace: TraceData, prefix: string, carrierClass: string, className: string): TraceData {
  const from = `${prefix} ${carrierClass} `;
  const to = `${prefix} ${className} `;
  return {
    ...trace,
    attrEvents: trace.attrEvents.map(event => (event.startsWith(from) ? to + event.slice(from.length) : event)),
  };
}

/** Trace parts a player sees; random draws and attr evaluations are how the battle got there, not what it shows. */
function seenByPlayer(difference: TraceDifference): boolean {
  return (
    difference.part === "messages"
    || difference.part === "flyouts"
    || difference.part === "phases"
    || difference.part.startsWith("snapshot")
  );
}

/** The same attr, answering the same, whose apply changes nothing. Its own fields stay readable through the prototype. */
function withoutApply(attr: AbAttr): AbAttr {
  return Object.create(attr, { apply: { value: () => undefined } }) as AbAttr;
}

/**
 * Builds row `rowKey` as the dump does (proven or not: this is the proof), compiles the unpacked rule and twins the
 * ability with that rule in place of the class against the original. Never throws for a behaviour difference; it
 * reports it in `failures`. Throws when the row has no rule to unpack at all.
 */
export async function unpackRowTwin(rowKey: string, options: UnpackTwinOptions = {}): Promise<UnpackRowTwin> {
  const site = siteOfRow(rowKey);
  const module = declRegistry.get(site.className);
  const row = gateRow(site, module, { skipHonesty: true });
  if (module === undefined || row === undefined || row.unpackable !== true) {
    throw new Error(
      `row ${rowKey} (${site.className}) has no rule to unpack: ${String(row?.reason ?? "no declaration with one effect")}`,
    );
  }
  const rule = unpackedRule(row);
  const [carrier] = compileComposition([rule]);
  const original = liveAbility(site.abilityId);
  const shadowId = allocateShadowId();
  const rebuilt = rebuildAbility(original, shadowId, {
    registry: NO_DECLARATIONS,
    overrides: { [site.attrIndex]: { replaceWith: () => carrier } },
  });
  const when = module.decl.when;
  const template = templateForWhen(when);
  const extra = (options.scenarios ?? []).flatMap((scenario): TwinScenario[] => {
    const spec = scenario.template ?? template;
    const axes = scenario.axes ?? {};
    return spec === undefined
      ? []
      : [{ template: spec, axes, label: `${getWhen(when)?.label ?? when}: ${describeAxes(axes)}`, when }];
  });
  const scenarios = [...scenariosFor(module), ...extra];
  const prefix = `${site.abilityId}#${site.attrIndex}`;
  const failures: string[] = [];
  if (scenarios.length === 0) {
    failures.push(`${rowKey}: no scenario reaches the trigger "${when}"; pass one in options.scenarios`);
  }
  const outcomes: TwinOutcome[] = [];
  phaserGame ??= new Phaser.Game({ type: Phaser.HEADLESS });
  registerShadow(shadowId, rebuilt.ability);
  try {
    for (const scenario of scenarios) {
      const raw = await twinById(phaserGame, site.abilityId, shadowId, scenario, {
        // Under the real id: a sibling attr that compares the holder's ability id with its own sees the same id.
        reach: { attrs: [{ attrIndex: site.attrIndex, className: site.className }] },
        realId: true,
      });
      const rebuild = asClassEvents(raw.rebuild, prefix, carrier.constructor.name, site.className);
      const outcome: TwinOutcome = {
        ...raw,
        rebuild,
        differences: [
          ...raw.differences.filter(difference => difference.part !== "attr-events"),
          ...diffTraces(raw.original, rebuild).filter(difference => difference.part === "attr-events"),
        ],
      };
      outcomes.push(outcome);
      if (outcome.differences.length > 0) {
        failures.push(describeTwinFailure(`${original.name} (${rowKey})`, outcome));
      }
    }
  } finally {
    unregisterShadows();
  }
  const classEvent = `${prefix} ${site.className} `;
  const applies = (event: string): boolean => event.startsWith(classEvent) && event.endsWith("!");
  const acted = outcomes.some(outcome => outcome.original.attrEvents.some(e => applies(e) && !e.includes(" sim ")));
  const consumedPreviews = acted ? [] : await previewsConsumed(site.abilityId, site.attrIndex, outcomes, applies);
  if (scenarios.length > 0 && !acted && consumedPreviews.length === 0) {
    failures.push(
      `${original.name} (${rowKey}): the class never acted in any scenario (no apply outside a preview, and no preview apply whose result changed the battle), so the twin proves nothing about its effect; add a scenario in which it acts`,
    );
  }
  return { rowKey, rule, outcomes, failures, consumedPreviews };
}

/**
 * The scenarios whose preview applies of attr `attrIndex` the engine used: each scenario in which the original applied
 * the class in a preview is run again with that attr's apply made a no-op, and kept when the player sees a difference.
 */
async function previewsConsumed(
  abilityId: number,
  attrIndex: number,
  outcomes: readonly TwinOutcome[],
  applies: (event: string) => boolean,
): Promise<ConsumedPreview[]> {
  const previewed = outcomes.filter(outcome =>
    outcome.original.attrEvents.some(event => applies(event) && event.includes(" sim ")),
  );
  if (previewed.length === 0 || phaserGame === undefined) {
    return [];
  }
  const silentId = allocateShadowId();
  const silent = rebuildAbility(liveAbility(abilityId), silentId, {
    registry: NO_DECLARATIONS,
    overrides: { [attrIndex]: { replaceWith: withoutApply } },
  });
  const consumed: ConsumedPreview[] = [];
  registerShadow(silentId, silent.ability);
  try {
    for (const outcome of previewed) {
      const counter = await twinById(phaserGame, abilityId, silentId, outcome.scenario, { realId: true });
      const differences = counter.differences.filter(seenByPlayer);
      if (differences.length > 0) {
        consumed.push({ label: `${outcome.scenario.label} (${outcome.scenario.template.label})`, differences });
      }
    }
  } finally {
    unregisterShadows();
  }
  return consumed;
}

/**
 * The proof of one gates.json row: `await expectUnpackRowMatchesClass("2:0", { scenarios })` inside an `it` (give it a
 * few minutes: two battles per scenario, a third where the class applied only in a preview). Its key may then go into the
 * declaration's `unpackRows`. L0 finds the proof by string search, so the key must be a string literal in the call.
 */
export async function expectUnpackRowMatchesClass(rowKey: string, options: UnpackTwinOptions = {}): Promise<void> {
  const { failures } = await unpackRowTwin(rowKey, options);
  expect(failures, `Unpack of ${rowKey} behaves differently from the class`).toEqual([]);
}
