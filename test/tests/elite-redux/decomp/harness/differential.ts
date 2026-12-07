/*
 * SPDX-FileCopyrightText: 2024-2026 Pagefault Games
 *
 * SPDX-License-Identifier: AGPL-3.0-only
 */

// L1 (spec section 4): structural identity and the predicate differential.
//
//  * Identity: for every (abilityId, attrIndex) with a declaration, decompose -> recompose -> compare
//    a fingerprint (runtime configuration, method owners, serialised condition specs, ability-level
//    conditions).
//  * Predicate differential: for every binding, the ORIGINAL constructor closure and the compiled
//    library form are evaluated over the deterministic state grid with real Pokemon. Results AND
//    random-number draws must be equal.
//  * Attr differential: for every declared attr whose WHEN has an engine-parameter builder, the
//    original attr and the rebuilt attr must agree on `canApply`, `getCondition()` and (for calc
//    moments) on the value `apply` leaves in every NumberHolder.

import type { AbAttr } from "#abilities/ab-attrs";
import type { Ability } from "#abilities/ability";
import { getBinding } from "#data/elite-redux/ability-studio/bindings";
import {
  adaptCondition,
  type CondInput,
  readDeclParams,
  recomposeAttr,
} from "#data/elite-redux/ability-studio/build-attr";
import type { DeclRegistry } from "#data/elite-redux/ability-studio/decl-registry";
import type { ConditionContext, DeclModule } from "#data/elite-redux/ability-studio/define-decl";
import type { ConditionNode } from "#data/elite-redux/ability-studio/vocabulary/composition-types";
import { compileCondition } from "#data/elite-redux/ability-studio/vocabulary/evaluate/conditions";
import type { ParamValues } from "#data/elite-redux/ability-studio/vocabulary/params";
import { Stat } from "#enums/stat";
import type { GameManager } from "#test/framework/game-manager";
import { abilityFingerprint, attrFingerprint } from "#test/tests/elite-redux/decomp/fingerprint";
import { BooleanHolder, NumberHolder } from "#utils/common";
import Phaser from "phaser";
import { type MockInstance, vi } from "vitest";
import { seededGenerator } from "./battle-trace";
import { HolderMemory } from "./holder-memory";
import type { AttrSite } from "./sites";
import { applyGridState, type GridState, gridMoves, PARAM_BUILDERS, type ParamContext, type World } from "./world";

// ---------------------------------------------------------------------------------------------
// Identity

export interface IdentityResult {
  readonly site: AttrSite;
  readonly outcome: "identical" | "not-rebuilt" | "different";
  readonly why: readonly string[];
}

function stableJson(value: unknown): string {
  return JSON.stringify(value);
}

/** Everything about an attr that a recompose must preserve. */
export function identityOf(module: DeclModule, attr: AbAttr, abilityId: number, attrIndex: number): unknown {
  return {
    fingerprint: attrFingerprint(attr),
    params: readDeclParams(module, attr),
    specs: module.decl.conditions.map(slot => {
      const binding = getBinding(abilityId, attrIndex, slot.slot);
      return { slot: slot.slot, spec: binding?.spec ?? null, legacy: binding?.legacyClosure !== undefined };
    }),
  };
}

export function checkIdentity(
  site: AttrSite,
  module: DeclModule,
  overrides: { readonly params?: ParamValues; readonly conds?: Readonly<Record<string, CondInput>> } = {},
): IdentityResult {
  let rebuilt: AbAttr;
  try {
    rebuilt = recomposeAttr(module, site.attr, site.abilityId, site.attrIndex, overrides);
  } catch (error) {
    return { site, outcome: "not-rebuilt", why: [(error as Error).message] };
  }
  const before = identityOf(module, site.attr, site.abilityId, site.attrIndex) as Record<string, unknown>;
  const after = identityOf(module, rebuilt, site.abilityId, site.attrIndex) as Record<string, unknown>;
  const why: string[] = [];
  for (const key of Object.keys(before)) {
    if (stableJson(before[key]) !== stableJson(after[key])) {
      why.push(`${key} differs: original ${stableJson(before[key])} vs rebuilt ${stableJson(after[key])}`);
    }
  }
  return { site, outcome: why.length === 0 ? "identical" : "different", why };
}

/** Ability-level identity: flags, ability-level conditions and the attr list of A against its rebuild A'. */
export function abilityIdentityProblems(original: Ability, rebuilt: Ability): string[] {
  const strip = (ability: Ability): unknown => {
    const { id: _id, name: _name, ...rest } = abilityFingerprint(ability);
    return rest;
  };
  const a = strip(original) as Record<string, unknown>;
  const b = strip(rebuilt) as Record<string, unknown>;
  return Object.keys(a)
    .filter(key => stableJson(a[key]) !== stableJson(b[key]))
    .map(key => `${original.name}: ${key} differs between the ability and its rebuild`);
}

// ---------------------------------------------------------------------------------------------
// RNG probe

/** Counts and pins randBattleSeedInt for one side of a comparison. */
export class RngProbe {
  count = 0;
  private next = seededGenerator("l1");
  private readonly spy: MockInstance;
  private readonly rndSpy: MockInstance;

  constructor(game: GameManager) {
    this.spy = vi.spyOn(game.scene, "randBattleSeedInt").mockImplementation((range: number, min = 0) => {
      this.count++;
      return range <= 1 ? min : min + Math.floor(this.next() * range);
    });
    // randSeedInt (src/utils/common.ts) draws from Phaser's seeded generator directly. Attr-level chance conditions
    // (Shed Skin, Wonder Scale: `!randSeedInt(3)`) use it, so both sides of a comparison must see the same draws.
    this.rndSpy = vi.spyOn(Phaser.Math.RND, "integerInRange").mockImplementation((min: number, max: number) => {
      this.count++;
      return max <= min ? min : min + Math.floor(this.next() * (max - min + 1));
    });
  }

  reset(): void {
    // The spy records every call's arguments; over millions of evaluations that is gigabytes, and nobody reads it.
    this.spy.mockClear();
    this.rndSpy.mockClear();
    this.count = 0;
    this.next = seededGenerator("l1");
  }

  restore(): void {
    this.spy.mockRestore();
    this.rndSpy.mockRestore();
  }
}

// ---------------------------------------------------------------------------------------------
// Predicate differential

type Closure = (...args: never[]) => boolean;

/** The condition contexts the predicate differential can call (every ctx with a library adapter except `params`). */
export type CaseContext = Exclude<ConditionContext, "params" | "none">;

export interface BindingCase {
  readonly site: AttrSite;
  readonly module: DeclModule;
  readonly slot: string;
  readonly ctx: CaseContext;
  readonly spec: ConditionNode;
  readonly original: Closure;
  readonly library: Closure;
}

export interface CaseProblem {
  readonly site: AttrSite;
  readonly message: string;
}

export function bindingCases(
  sites: readonly AttrSite[],
  registry: DeclRegistry,
): { cases: BindingCase[]; problems: CaseProblem[] } {
  const cases: BindingCase[] = [];
  const problems: CaseProblem[] = [];
  for (const site of sites) {
    const module = registry.get(site.className);
    if (module === undefined) {
      continue;
    }
    for (const slot of module.decl.conditions) {
      if (!slot.slot.startsWith("ctor:")) {
        continue;
      }
      const binding = getBinding(site.abilityId, site.attrIndex, slot.slot);
      if (binding?.spec === undefined) {
        continue;
      }
      const original = (site.attr as unknown as Record<string, unknown>)[slot.path ?? "condition"];
      if (typeof original !== "function") {
        problems.push({
          site,
          message: `${site.abilityName} attr ${site.attrIndex}: cannot find the original closure for ${slot.slot} on the instance (declare condition "path")`,
        });
        continue;
      }
      if (slot.ctx === "none" || slot.ctx === "params") {
        continue;
      }
      cases.push({
        site,
        module,
        slot: slot.slot,
        ctx: slot.ctx,
        spec: binding.spec,
        original: original as Closure,
        library: adaptCondition(slot.ctx, compileCondition(binding.spec)),
      });
    }
  }
  return { cases, problems };
}

export interface Mismatch {
  readonly site: AttrSite;
  readonly slot: string;
  readonly state: string;
  readonly move: string;
  readonly original: boolean;
  readonly library: boolean;
  readonly originalDraws: number;
  readonly libraryDraws: number;
  readonly message: string;
}

/** One way to call a closure of a given context in the current world; `label` names it in mismatches. */
interface Probe {
  readonly label: string;
  readonly call: (fn: Closure, world: World) => boolean;
}

/** The (stats, stages) pairs a stat-change closure is asked about: falls and rises, single and multi-stat. */
const STAT_CHANGE_INPUTS: readonly (readonly [readonly number[], number])[] = [
  [[Stat.ATK], -1],
  [[Stat.ATK], 1],
  [[Stat.DEF], -2],
  [[Stat.SPATK], -1],
  [[Stat.SPDEF], 2],
  [[Stat.SPD], -1],
  [[Stat.ACC], -1],
  [[Stat.EVA], 1],
  [[Stat.ATK, Stat.DEF], -1],
];

/** Every call a case of context `ctx` gets in one world state. */
export function probesFor(ctx: CaseContext): Probe[] {
  const loose = (fn: Closure) => fn as unknown as (...a: unknown[]) => unknown;
  switch (ctx) {
    case "holder":
      return [{ label: "-", call: (fn, world) => loose(fn)(world.holder) as boolean }];
    case "form-gate":
      // The consumers only test `formFunc(p) !== p.formIndex`, so that is the observable answer.
      return [{ label: "form changes", call: (fn, world) => loose(fn)(world.holder) !== world.holder.formIndex }];
    case "stat-change":
      return STAT_CHANGE_INPUTS.map(([stats, stages]) => ({
        label: `${stats.map(s => Stat[s]).join("+")} ${stages > 0 ? "+" : ""}${stages}`,
        call: (fn, world) => loose(fn)(world.holder, stats, stages) as boolean,
      }));
    case "holder-move":
      return gridMoves().map(move => ({
        label: move.name,
        call: (fn, world) => loose(fn)(world.holder, move) as boolean,
      }));
    default:
      return gridMoves().map(move => ({
        label: move.name,
        call: (fn, world) => loose(fn)(world.holder, world.foe, move) as boolean,
      }));
  }
}

/** Evaluates every case in the CURRENT world state with every grid move. */
export function evaluateCasesInState(
  world: World,
  cases: readonly BindingCase[],
  stateName: string,
  rng: RngProbe,
  limit: { remaining: number },
): Mismatch[] {
  const mismatches: Mismatch[] = [];
  for (const testCase of cases) {
    for (const probe of probesFor(testCase.ctx)) {
      rng.reset();
      const original = probe.call(testCase.original, world);
      const originalDraws = rng.count;
      rng.reset();
      const library = probe.call(testCase.library, world);
      const libraryDraws = rng.count;
      if ((original !== library || originalDraws !== libraryDraws) && limit.remaining-- > 0) {
        mismatches.push({
          site: testCase.site,
          slot: testCase.slot,
          state: stateName,
          move: probe.label,
          original,
          library,
          originalDraws,
          libraryDraws,
          message:
            `${testCase.site.abilityName} (attr ${testCase.site.attrIndex}, ${testCase.slot}) in "${stateName}" with ${probe.label}: `
            + `the original answers ${original} after ${originalDraws} random draws, the library form ${library} after ${libraryDraws}`,
        });
      }
    }
  }
  return mismatches;
}

export function runPredicateDifferential(
  world: World,
  cases: readonly BindingCase[],
  states: readonly GridState[],
  maxMismatches = 25,
): { mismatches: Mismatch[]; evaluations: number } {
  const rng = new RngProbe(world.game);
  const limit = { remaining: maxMismatches };
  const all: Mismatch[] = [];
  try {
    for (const state of states) {
      applyGridState(world, state);
      all.push(...evaluateCasesInState(world, cases, state.name, rng, limit));
    }
  } finally {
    rng.restore();
  }
  const perCase = cases.reduce((sum, c) => sum + probesFor(c.ctx).length, 0);
  return { mismatches: all, evaluations: perCase * states.length };
}

// ---------------------------------------------------------------------------------------------
// Attr differential

export interface AttrMismatch {
  readonly site: AttrSite;
  readonly message: string;
}

function numberHolderValues(params: Record<string, unknown>): Record<string, number | boolean> {
  const out: Record<string, number | boolean> = {};
  for (const [key, value] of Object.entries(params)) {
    if (value instanceof NumberHolder || value instanceof BooleanHolder) {
      out[key] = value.value;
    }
  }
  return out;
}

/** The stats a stat-value attr is asked about: every battle stat it may multiply or add to. */
const STAT_VALUE_STATS: readonly number[] = [Stat.ATK, Stat.DEF, Stat.SPATK, Stat.SPDEF, Stat.SPD];

export interface AttrCaseResult {
  readonly mismatches: AttrMismatch[];
  /** Sites skipped because no engine-parameter builder exists for their WHEN. */
  readonly noBuilder: AttrSite[];
  readonly evaluations: number;
}

export function runAttrDifferential(
  world: World,
  sites: readonly AttrSite[],
  registry: DeclRegistry,
  states: readonly GridState[],
  maxMismatches = 25,
  /** How the rebuild is made; the default is the real recompose. Self-tests inject an altered one. */
  rebuildOf: (site: AttrSite, module: DeclModule) => AbAttr = (site, module) =>
    recomposeAttr(module, site.attr, site.abilityId, site.attrIndex),
  /**
   * Each side starts from the memory the grid state left (harness/holder-memory.ts), so what the original writes about the
   * holder is never read by the rebuild. Only the self-test that shows the shared-memory failure turns it off.
   */
  isolateMemory = true,
): AttrCaseResult {
  const rng = new RngProbe(world.game);
  const mismatches: AttrMismatch[] = [];
  const noBuilder: AttrSite[] = [];
  const pairs: {
    site: AttrSite;
    module: DeclModule;
    rebuilt: AbAttr;
    build: (ctx: ParamContext) => Record<string, unknown>;
    calc: boolean;
    /** The stat being calculated (stat-value moments are tried once per battle stat). */
    stat?: number;
  }[] = [];
  for (const site of sites) {
    const module = registry.get(site.className);
    if (module === undefined) {
      continue;
    }
    let rebuilt: AbAttr;
    try {
      rebuilt = rebuildOf(site, module);
    } catch {
      continue;
    }
    const build = PARAM_BUILDERS[module.decl.when];
    if (build === undefined) {
      noBuilder.push(site);
      continue;
    }
    const calc = module.decl.when.startsWith("calc.");
    if (module.decl.when === "calc.stat-value") {
      for (const stat of STAT_VALUE_STATS) {
        pairs.push({ site, module, rebuilt, build, calc, stat });
      }
    } else {
      pairs.push({ site, module, rebuilt, build, calc });
    }
  }
  let evaluations = 0;
  const memory = isolateMemory ? new HolderMemory([world.holder, world.foe]) : undefined;
  memory?.open();
  try {
    for (const state of states) {
      applyGridState(world, state);
      memory?.mark();
      for (const move of gridMoves()) {
        for (const damage of [1, Math.max(1, Math.floor(world.holder.getMaxHp() / 10))]) {
          for (const pair of pairs) {
            if (pair.module.decl.when === "calc.always-hit-check" && damage !== 1) {
              // The damage amount does not enter the accuracy question: one pass per state and move.
              continue;
            }
            const ctx: ParamContext = {
              holder: world.holder,
              foe: world.foe,
              move,
              damage,
              ...(pair.stat === undefined ? {} : { stat: pair.stat }),
            };
            evaluations++;
            const say = (what: string, a: unknown, b: unknown): void => {
              if (mismatches.length < maxMismatches) {
                mismatches.push({
                  site: pair.site,
                  message:
                    `${pair.site.abilityName} (attr ${pair.site.attrIndex}) in "${state.name}" with ${move.name} and ${damage} damage: `
                    + `${what} is ${String(a)} for the original but ${String(b)} for the rebuild`,
                });
              }
            };
            // One side: its own engine parameters, then every question the engine may ask, then the memory is rewound.
            const evaluate = (attr: AbAttr) => {
              const params = pair.build(ctx);
              rng.reset();
              const can = attr.canApply(params as never);
              const draws = rng.count;
              let match: boolean | undefined;
              let matchDraws = 0;
              if (pair.module.decl.when === "calc.always-hit-check") {
                // canApply of this class is always true; the rule lives in matches(move, user, target), which is what the engine asks.
                type Asker = { matches(move: unknown, user: unknown, target: unknown): boolean };
                rng.reset();
                match = (attr as unknown as Asker).matches(move, world.holder, world.foe);
                matchDraws = rng.count;
              }
              const cond = attr.getCondition();
              rng.reset();
              const condValue = cond === null ? null : cond(world.holder);
              let left: string | undefined;
              if (pair.calc && can) {
                // Both sides start from the same random stream, otherwise an apply that draws (Unrelenting) would
                // compare two different draws.
                rng.reset();
                attr.apply(params as never);
                left = stableJson(numberHolderValues(params));
              }
              memory?.rewind();
              return { can, draws, match, matchDraws, condValue, left };
            };
            const orig = evaluate(pair.site.attr);
            const rebuilt = evaluate(pair.rebuilt);
            if (orig.can !== rebuilt.can) {
              say("canApply", orig.can, rebuilt.can);
            }
            if (orig.draws !== rebuilt.draws) {
              say("the number of random draws in canApply", orig.draws, rebuilt.draws);
            }
            if (orig.match !== rebuilt.match) {
              say("matches (the always-hit question)", orig.match, rebuilt.match);
            }
            if (orig.matchDraws !== rebuilt.matchDraws) {
              say("the number of random draws in matches", orig.matchDraws, rebuilt.matchDraws);
            }
            if (orig.condValue !== rebuilt.condValue) {
              say("getCondition", orig.condValue, rebuilt.condValue);
            }
            if (orig.left !== undefined && rebuilt.left !== undefined && orig.left !== rebuilt.left) {
              say("the value apply leaves behind", orig.left, rebuilt.left);
            }
          }
        }
      }
    }
  } finally {
    memory?.close();
    rng.restore();
  }
  return { mismatches, noBuilder, evaluations };
}
