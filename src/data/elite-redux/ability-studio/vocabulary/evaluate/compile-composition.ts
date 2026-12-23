/*
 * SPDX-FileCopyrightText: 2024-2026 Pagefault Games
 *
 * SPDX-License-Identifier: AGPL-3.0-only
 */

// EVALUATE (game) side: compiles the V2 `composition` blueprint field into AbAttrs.
// It runs after includes / mechanics / componentRules and before modifiers / rules (see
// compile-ability-blueprint.ts), so the attr order of every V1 blueprint stays exactly as it was.
//
// Each rule becomes ONE carrier attr: an instance whose prototype is the WHEN's dispatch class
// (so instanceof, getAttrs() and constructor.name keep working for the engine and for the Endless
// Avalanche hook) but whose own constructor body never ran: the AbAttr base constructor is run with
// the dispatch class as `new.target`. Only `canApply`, `apply` and `getTriggerMessage` are replaced,
// the same technique the componentRules runtime uses. Conditions are compiled once; the rule chance
// is rolled after every IF, exactly where componentRules roll it.

import { AbAttr, AbilityAttrs, ReceivedMoveDamageMultiplierAbAttr } from "#abilities/ab-attrs";
import { getPokemonNameWithAffix } from "#app/messages";
import { allMoves } from "#data/data-lists";
import { HitResult } from "#enums/hit-result";
import type { Pokemon } from "#field/pokemon";
import type { AbAttrBaseParams } from "#types/ability-types";
import {
  getCustomConditionCatalogSnapshot,
  hasAnyCustomConditions,
} from "../../../condition-studio/condition-registry";
import { augmentVocabularyWithCustomConditions } from "../../../condition-studio/validate-condition";
import { type CompositionRuleV2, type ConditionNode, isBlockRef, isGroupAll, isGroupAny } from "../composition-types";
import { validateComposition } from "../validate-composition";
import { getVocabularyJson } from "../vocabulary-json";
import { getWhen } from "../when-registry";
import { compileConditionList } from "./conditions";
import { compileEffect } from "./effects";
import { type Frame, frameFromAttrParams } from "./frame";
import { guardsPass } from "./guards";

type CarrierBase = new (...args: never[]) => AbAttr;

interface Carrier extends AbAttr {
  apply: (params: AbAttrBaseParams) => void;
  canApply: (params: AbAttrBaseParams) => boolean;
  getTriggerMessage: () => null;
}

type RawParams = Record<string, unknown>;

/**
 * Engine-level preconditions the V1 rule attrs (rule-ab-attrs.ts) apply before any user condition,
 * kept identical so "after I am hit" means the same thing in V1 and V2.
 */
const MOMENT_GATES: Readonly<Record<string, (params: RawParams) => boolean>> = {
  "event.after-hit": p => (p.damage as number) > 0 && (p.hitResult as number) < HitResult.NO_EFFECT,
  "event.after-my-hit": p => (p.hitResult as number) < HitResult.NO_EFFECT,
  "event.on-ko": p =>
    p.victim !== p.pokemon
    && (p.victim as Pokemon).turnData?.attacksReceived?.[0]?.sourceId === (p.pokemon as Pokemon).id,
  "event.end-of-turn": p => !(p.pokemon as Pokemon).isFainted(),
};

/**
 * Instance fields that a dispatch class's own constructor sets and that the ENGINE reads outside
 * canApply/apply. The carrier never runs that constructor, so they are set here, to the same values
 * the V1 rule attrs (rule-ab-attrs.ts) pass: for example PostSummonAbAttr.activateOnGain is read by
 * shouldActivateOnGain() when an ability is gained mid-battle (Skill Swap, Trace, Entrain).
 * A test compares every composable WHEN's carrier against the V1 rule attr to keep this complete.
 */
/**
 * WHENs whose original attrs flash the ability banner when they act although the WHEN is a calculation (a type
 * immunity shows "Levitate" when it blocks a move). Event WHENs always show it.
 */
const SHOWS_ABILITY: ReadonlySet<string> = new Set(["calc.move-immunity"]);

const ENGINE_FIELDS: Readonly<Record<string, Readonly<Record<string, unknown>>>> = {
  PostSummonAbAttr: { activateOnGain: true },
};

/** What a cancel.move-selection rule refuses, read from its IF list to pick the text the player sees. */
type DenialKind = "locked" | "status" | "other";

function denialKindOf(nodes: readonly ConditionNode[]): DenialKind {
  for (const node of nodes) {
    if (isBlockRef(node)) {
      if (node.block === "move.not-last-used") {
        return "locked";
      }
      if (node.block === "move.category" && node.params?.category === "STATUS") {
        return "status";
      }
    } else if (isGroupAll(node) || isGroupAny(node)) {
      const inner = denialKindOf(isGroupAll(node) ? node.all : node.any);
      if (inner !== "other") {
        return inner;
      }
    }
  }
  return "other";
}

function moveSelectionDenial(kind: DenialKind, frame: Frame): string {
  const name = getPokemonNameWithAffix(frame.holder);
  if (kind === "locked") {
    const last = frame.holder.getLastNonVirtualMove(true);
    if (last !== undefined) {
      return `${name} is locked into ${allMoves[last.move].name}!`;
    }
  }
  if (kind === "status") {
    return `${name} can't use status moves!`;
  }
  return frame.move === undefined
    ? `${name} can't use that move right now!`
    : `${name} can't use ${frame.move.name} right now!`;
}

export function compileCompositionRule(rule: CompositionRuleV2): AbAttr {
  const vocab = hasAnyCustomConditions()
    ? augmentVocabularyWithCustomConditions(getVocabularyJson(), getCustomConditionCatalogSnapshot())
    : getVocabularyJson();
  const problems = validateComposition([rule], vocab);
  if (problems.length > 0) {
    throw new Error(problems.join("; "));
  }
  const when = getWhen(rule.when.block);
  if (when === undefined || when.dispatchKey === null) {
    throw new Error(`there is no trigger called "${rule.when.block}"`);
  }
  const base = (AbilityAttrs as unknown as Record<string, CarrierBase | undefined>)[when.dispatchKey];
  if (base === undefined) {
    throw new Error(`the trigger "${when.label}" has no game class to hang a rule on`);
  }
  const conditions = compileConditionList(rule.if ?? []);
  const compiledEffects = rule.do.map(compileEffect);
  const effects = compiledEffects.map(effect => effect.run);
  // Safety rules and "also requires" checks that the effects bundle: guards run before the IF list, the
  // feasibility checks after it and before the chance roll, the original clause order of the classes.
  const guardNames = [...new Set(compiledEffects.flatMap(effect => effect.guards))];
  const feasibility = compiledEffects.flatMap(effect => (effect.feasible === undefined ? [] : [effect.feasible]));
  const whenId = when.id;
  const momentGate = MOMENT_GATES[whenId];
  const denialKind = whenId === "cancel.move-selection" ? denialKindOf(rule.if ?? []) : undefined;
  const carrier = Reflect.construct(
    AbAttr as unknown as new (
      show?: boolean,
    ) => AbAttr,
    [when.kind === "event" || SHOWS_ABILITY.has(whenId)],
    base,
  ) as Carrier;
  Object.assign(carrier, ENGINE_FIELDS[when.dispatchKey] ?? {});
  for (const effect of compiledEffects) {
    Object.assign(carrier, effect.carrierFields ?? {});
  }
  const frames = new WeakMap<object, Frame>();
  const frameOf = (params: AbAttrBaseParams): Frame => {
    let frame = frames.get(params);
    if (frame === undefined) {
      frame = frameFromAttrParams(whenId, params);
      frames.set(params, frame);
    }
    return frame;
  };
  carrier.canApply = params => {
    if (momentGate !== undefined && !momentGate(params as unknown as RawParams)) {
      return false;
    }
    const frame = frameOf(params);
    if (guardNames.length > 0 && !guardsPass(guardNames, frame)) {
      return false;
    }
    // One sequential pass: every atom answers its real value at its own position, so RNG draws and
    // short-circuiting match compileConditionList. Memory writes wait for the outcome.
    frame.commits = [];
    frame.counts = [];
    const passed = conditions(frame);
    const counts = frame.counts;
    frame.counts = undefined;
    // nth-use is "++counter === n" at its own position: it counts every occasion on which evaluation reached it.
    for (const count of counts) {
      count();
    }
    if (!passed) {
      frame.commits = undefined;
      return false;
    }
    const raw = params as unknown as RawParams;
    if (!feasibility.every(feasible => feasible({ frame, params: raw }))) {
      frame.commits = undefined;
      return false;
    }
    return frame.simulated || rule.chance >= 100 || frame.holder.randBattleSeedInt(100) < rule.chance;
  };
  carrier.apply = params => {
    const frame = frameOf(params);
    const commits = frame.commits;
    frame.commits = undefined;
    for (const commit of commits ?? []) {
      commit();
    }
    for (const run of effects) {
      run({ frame, params: params as unknown as RawParams });
    }
    if (denialKind !== undefined) {
      const { cancelled, denial } = params as unknown as { cancelled: { value: boolean }; denial?: { value: string } };
      if (cancelled.value && denial !== undefined && denial.value === "") {
        denial.value = moveSelectionDenial(denialKind, frame);
      }
    }
  };
  carrier.getTriggerMessage = () => null;
  if (carrier instanceof ReceivedMoveDamageMultiplierAbAttr) {
    // The engine reads this through appliesToFixedDamage(); the constructor that sets it never ran.
    (carrier as unknown as { affectsFixedDamage: boolean }).affectsFixedDamage = rule.do.some(
      effect =>
        (effect.block === "effect.multiply-damage-taken" || effect.block === "effect.multiply-damage")
        && effect.params?.affectsFixedDamage === true,
    );
  }
  return carrier;
}

export function compileComposition(rules: readonly CompositionRuleV2[] | undefined): AbAttr[] {
  return (rules ?? []).map(compileCompositionRule);
}
