/*
 * SPDX-FileCopyrightText: 2024-2026 Pagefault Games
 *
 * SPDX-License-Identifier: AGPL-3.0-only
 */

// Proof that the predicate differential calls each closure context the way its engine consumer does
// (form-gate, stat-change, holder-move): for every context a faithful library spec passes against an
// original closure of that engine signature, and a deliberately wrong spec is caught.
import { adaptCondition } from "#data/elite-redux/ability-studio/build-attr";
import type { ConditionNode } from "#data/elite-redux/ability-studio/vocabulary/composition-types";
import { compileCondition } from "#data/elite-redux/ability-studio/vocabulary/evaluate/conditions";
import { MoveFlags } from "#enums/move-flags";
import type { Pokemon } from "#field/pokemon";
import type { Move } from "#moves/move";
import {
  type BindingCase,
  type CaseContext,
  runPredicateDifferential,
} from "#test/tests/elite-redux/decomp/harness/differential";
import { startWorld } from "#test/tests/elite-redux/decomp/harness/game";
import { allAttrSites } from "#test/tests/elite-redux/decomp/harness/sites";
import { buildStateGrid, type World } from "#test/tests/elite-redux/decomp/harness/world";
import Phaser from "phaser";
import { beforeAll, describe, expect, it } from "vitest";

function caseOf(ctx: CaseContext, original: unknown, spec: ConditionNode): BindingCase {
  return {
    // Any declared site: the case only borrows it for the mismatch message.
    site: allAttrSites()[0],
    module: undefined as never,
    slot: "ctor:0",
    ctx,
    spec,
    original: original as never,
    library: adaptCondition(ctx, compileCondition(spec)),
  };
}

interface ContextProof {
  readonly ctx: CaseContext;
  /** An original closure in the engine signature of the context. */
  readonly original: unknown;
  readonly right: ConditionNode;
  readonly wrong: ConditionNode;
}

const PROOFS: readonly ContextProof[] = [
  {
    // Zen Mode style: form 1 at full HP, else form 0; the holder starts in form 0, so "changes" = full HP.
    ctx: "form-gate",
    original: (p: Pokemon) => (p.isFullHp() ? p.formIndex + 1 : p.formIndex),
    right: { block: "hp.full", params: { who: "holder" } },
    wrong: { block: "hp.at-least", params: { who: "holder", pct: 99, rounding: "exact" } },
  },
  {
    // Defiant style: any fall.
    ctx: "stat-change",
    original: (_t: Pokemon, _stats: readonly number[], stages: number) => stages < 0,
    right: { block: "stage.just-changed", params: { direction: "lowered" } },
    wrong: { block: "stage.just-changed", params: { direction: "any" } },
  },
  {
    // Long Reach style move test on the holder's own move.
    ctx: "holder-move",
    original: (_p: Pokemon, move: Move) => move.hasFlag(MoveFlags.MAKES_CONTACT),
    right: { block: "move.flag", params: { flag: "MAKES_CONTACT" } },
    wrong: { block: "move.flag", params: { flag: "SOUND_BASED" } },
  },
];

describe("harness self-test: every closure context is called like its engine consumer", () => {
  let phaserGame: Phaser.Game;
  let world: World;
  beforeAll(async () => {
    phaserGame = new Phaser.Game({ type: Phaser.HEADLESS });
    world = await startWorld(phaserGame);
  });

  for (const proof of PROOFS) {
    it(`${proof.ctx}: the faithful spec passes and a wrong spec is caught`, () => {
      expect(world.holder.formIndex).toBe(0);
      const states = buildStateGrid(["max-1"]);
      const right = runPredicateDifferential(world, [caseOf(proof.ctx, proof.original, proof.right)], states);
      expect(right.mismatches).toEqual([]);
      expect(right.evaluations).toBeGreaterThan(states.length - 1);
      const wrong = runPredicateDifferential(world, [caseOf(proof.ctx, proof.original, proof.wrong)], states);
      expect(wrong.mismatches.length).toBeGreaterThan(0);
    });
  }
});
