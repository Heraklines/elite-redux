/*
 * SPDX-FileCopyrightText: 2024-2026 Pagefault Games
 *
 * SPDX-License-Identifier: AGPL-3.0-only
 */

// The Unpack twin of PostTurnDrainAbAttr (completion pass, section 1b/1f): the block the declaration names
// (effect.drain-adjacent-foes), filled with the settings the declaration's `settings` map gives for each LIVE user (Life Steal
// 5439:0 share 10 -> 0.1, Poseidon's Dominion 5485:3 share 16.6667 -> exactly 1/6 and trapped foes only, Soul Tap 5521:0 share 10
// -> 0.1), against the live attr of that user (its residual, then its apply) on the same real battle. The weather gate is not part of
// the comparison: Unpack keeps the bound gate as the IF (proven by L1). Compared: whether it fires, the HP the foe is left with, and
// every phase queued (the indirect damage and the heal or the Liquid Ooze reversal), in order.
import { globalScene } from "#app/global-scene";
import { readDeclParams } from "#data/elite-redux/ability-studio/build-attr";
import { declRegistry } from "#data/elite-redux/ability-studio/decl-registry";
import { effectSettingValues } from "#data/elite-redux/ability-studio/define-decl";
import { compileEffect } from "#data/elite-redux/ability-studio/vocabulary/evaluate/effects";
import { frameFromAttrParams } from "#data/elite-redux/ability-studio/vocabulary/evaluate/frame";
import type { PostTurnDrainAbAttr } from "#data/elite-redux/archetypes/post-turn-drain";
import { AbilityId } from "#enums/ability-id";
import type { Pokemon } from "#field/pokemon";
import { startWorld } from "#test/tests/elite-redux/decomp/harness/game";
import { liveAbility } from "#test/tests/elite-redux/decomp/harness/twin";
import Phaser from "phaser";
import { afterEach, beforeAll, describe, expect, it, vi } from "vitest";

/** A queued phase with every Pokemon reduced to its battler index, so two runs compare by value. */
function describeCall(args: readonly unknown[]): unknown[] {
  return args.map(arg => {
    if (
      typeof arg === "object"
      && arg !== null
      && "getBattlerIndex" in arg
      && typeof arg.getBattlerIndex === "function"
    ) {
      return `mon#${String(arg.getBattlerIndex())}`;
    }
    return typeof arg === "object" ? JSON.stringify(arg) : arg;
  });
}

describe("B10 PostTurnDrainAbAttr: Unpack twin", () => {
  let phaserGame: Phaser.Game;
  beforeAll(() => {
    phaserGame = new Phaser.Game({ type: Phaser.HEADLESS });
  });
  afterEach(() => {
    vi.restoreAllMocks();
  });

  it("drain-adjacent-foes with the mapped settings twins every live PostTurnDrainAbAttr (shares, trapped-only, low HP, fainted, Liquid Ooze, previews)", async () => {
    const { game, holder, foe } = await startWorld(phaserGame);
    const module = declRegistry.get("PostTurnDrainAbAttr");
    expect(module).toBeDefined();
    const decl = module!.decl;
    expect(decl.effect?.id).toBe("effect.drain-adjacent-foes");
    const unshift = vi.spyOn(globalScene.phaseManager, "unshiftNew").mockImplementation(() => undefined as never);
    const push = vi.spyOn(globalScene.phaseManager, "pushNew").mockImplementation(() => undefined as never);
    const trappedSpy = vi.spyOn(foe, "isTrapped");
    const expectedSettings: Record<string, Record<string, number | boolean>> = {
      "5439:0": { fraction: 0.1, onlyTrapped: false },
      "5485:3": { fraction: 1 / 6, onlyTrapped: true },
      "5521:0": { fraction: 0.1, onlyTrapped: false },
    };
    let fired = 0;
    let silent = 0;
    for (const [abilityId, attrIndex] of [
      [5439, 0],
      [5485, 3],
      [5521, 0],
    ] as const) {
      const original = liveAbility(abilityId).attrs[attrIndex] as PostTurnDrainAbAttr;
      expect(original.constructor.name).toBe("PostTurnDrainAbAttr");
      const { settings, misfits } = effectSettingValues(decl.effect!, readDeclParams(module!, original));
      expect(misfits, `${abilityId}:${attrIndex}`).toEqual([]);
      expect(settings, `${abilityId}:${attrIndex}`).toEqual(expectedSettings[`${abilityId}:${attrIndex}`]);
      const block = compileEffect({ block: decl.effect!.id, params: settings });
      for (const ooze of [false, true]) {
        game.override.enemyAbility(ooze ? AbilityId.LIQUID_OOZE : AbilityId.BALL_FETCH);
        for (const trapped of [false, true]) {
          trappedSpy.mockReturnValue(trapped);
          for (const foeHp of ["max", 3, 0] as const) {
            for (const simulated of [false, true]) {
              const run = (useClass: boolean) => {
                foe.hp = foeHp === "max" ? foe.getMaxHp() : foeHp;
                holder.hp = Math.max(1, Math.floor(holder.getMaxHp() / 2));
                unshift.mockClear();
                push.mockClear();
                const params = { pokemon: holder, simulated };
                let applied: boolean;
                if (useClass) {
                  applied = original.residual(params as never);
                  if (applied) {
                    original.apply(params as never);
                  }
                } else {
                  const frame = frameFromAttrParams("event.end-of-turn", params);
                  applied = block.feasible?.({ frame, params }) ?? true;
                  if (applied) {
                    block.run({ frame, params });
                  }
                }
                return {
                  applied,
                  foeHp: (foe as Pokemon).hp,
                  holderHp: holder.hp,
                  unshifted: unshift.mock.calls.map(describeCall),
                  pushed: push.mock.calls.map(describeCall),
                };
              };
              const label = `${abilityId}:${attrIndex} ooze ${ooze} trapped ${trapped} foe hp ${foeHp} simulated ${simulated}`;
              const fromClass = run(true);
              expect(run(false), label).toEqual(fromClass);
              if (fromClass.applied && !simulated && fromClass.foeHp !== (foeHp === "max" ? foe.getMaxHp() : foeHp)) {
                fired++;
              } else {
                silent++;
              }
            }
          }
        }
      }
    }
    // Not vacuous: some cases drain, some do not.
    expect(fired).toBeGreaterThan(0);
    expect(silent).toBeGreaterThan(0);
  });
});
