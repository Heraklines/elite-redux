/*
 * SPDX-FileCopyrightText: 2024-2026 Pagefault Games
 *
 * SPDX-License-Identifier: AGPL-3.0-only
 */

// Completion pass, B03: twins for the settings maps (decl.effect.settings) of the B03 entry classes. Each one runs the
// class (canApply, then apply) and the library block with the mapped settings (feasible, then run) on the same real
// Pokemon, preview and real call, and compares what reaches the phase queue. The wave-bc twins cover one value each;
// these cover every value the map accepts for the shipped users.
import {
  PostSummonAllyHealAbAttr,
  PostSummonMessageAbAttr,
  PostSummonStatStageChangeAbAttr,
  PostSummonUnnamedMessageAbAttr,
} from "#abilities/ab-attrs";
import { globalScene } from "#app/global-scene";
import { ANNOUNCEMENTS } from "#data/elite-redux/ability-studio/decl/B03/codecs";
import { compileEffect } from "#data/elite-redux/ability-studio/vocabulary/evaluate/effects";
import { frameFromAttrParams } from "#data/elite-redux/ability-studio/vocabulary/evaluate/frame";
import { BattlerTagType } from "#enums/battler-tag-type";
import { type BattleStat, Stat } from "#enums/stat";
import type { Pokemon } from "#field/pokemon";
import { startWorld } from "#test/tests/elite-redux/decomp/harness/game";
import type { World } from "#test/tests/elite-redux/decomp/harness/world";
import Phaser from "phaser";
import { afterEach, beforeAll, describe, expect, it, vi } from "vitest";

interface Attr {
  canApply(params: never): boolean;
  apply(params: never): void;
}

/** What the class and the block put on the phase queue (unshiftNew) and the message queue, with both stubbed. */
function queuedBy(run: () => void): { phases: unknown[][]; messages: unknown[][] } {
  const phases: unknown[][] = [];
  const messages: unknown[][] = [];
  vi.spyOn(globalScene.phaseManager, "unshiftNew").mockImplementation(((...args: unknown[]) => {
    phases.push(args);
  }) as never);
  vi.spyOn(globalScene.phaseManager, "queueMessage").mockImplementation(((...args: unknown[]) => {
    messages.push(args);
  }) as never);
  run();
  vi.restoreAllMocks();
  return { phases, messages };
}

function runClass(attr: Attr, holder: Pokemon, simulated: boolean): void {
  const params = { pokemon: holder, simulated } as never;
  if (attr.canApply(params)) {
    attr.apply(params);
  }
}

function runBlock(
  block: string,
  settings: Record<string, string | number | boolean>,
  holder: Pokemon,
  simulated: boolean,
) {
  const params = { pokemon: holder, simulated };
  const frame = frameFromAttrParams("event.on-entry", params);
  const compiled = compileEffect({ block, params: settings });
  if (compiled.feasible === undefined || compiled.feasible({ frame, params })) {
    compiled.run({ frame, params });
  }
}

describe("B03 completion: settings-map twins", () => {
  let phaserGame: Phaser.Game;
  let world: World;
  beforeAll(async () => {
    phaserGame = new Phaser.Game({ type: Phaser.HEADLESS });
    world = await startWorld(phaserGame);
  });
  afterEach(() => {
    vi.restoreAllMocks();
  });

  it("message announcement twins PostSummonMessageAbAttr for every built-in announcement", () => {
    const { holder } = world;
    for (const key of Object.keys(ANNOUNCEMENTS)) {
      for (const simulated of [false, true]) {
        const theirs = queuedBy(() =>
          runClass(new PostSummonMessageAbAttr(ANNOUNCEMENTS[key].build()), holder, simulated),
        );
        const mine = queuedBy(() => runBlock("effect.message", { announcement: key }, holder, simulated));
        expect(mine, `${key} simulated ${simulated}`).toEqual(theirs);
        expect(theirs.messages.length).toBe(simulated ? 0 : 1);
      }
    }
  });

  it("message text twins PostSummonUnnamedMessageAbAttr (Air Lock's text and free text)", () => {
    const { holder } = world;
    for (const text of ["The effects of the weather disappeared.", "Hello there"]) {
      for (const simulated of [false, true]) {
        const theirs = queuedBy(() => runClass(new PostSummonUnnamedMessageAbAttr(text), holder, simulated));
        const mine = queuedBy(() => runBlock("effect.message", { text }, holder, simulated));
        expect(mine, `${text} simulated ${simulated}`).toEqual(theirs);
      }
    }
  });

  it("stat-stages twins PostSummonStatStageChangeAbAttr (me, foes with and without the Intimidate rules, no follow-up)", () => {
    const { holder, foe } = world;
    const cases: [stats: BattleStat[], text: string, stages: number][] = [
      [[Stat.ATK], "ATK", -1],
      [[Stat.SPATK], "SPATK", -2],
      [[Stat.ATK, Stat.DEF], "ATK,DEF", 1],
      [[Stat.SPD], "SPD", 2],
    ];
    for (const [stats, text, stages] of cases) {
      for (const [selfTarget, target] of [
        [true, "me"],
        [false, "every adjacent foe"],
      ] as const) {
        for (const intimidate of [false, true]) {
          for (const substitute of [false, true]) {
            for (const simulated of [false, true]) {
              const run = (useClass: boolean) =>
                queuedBy(() => {
                  const getTag = foe.getTag.bind(foe);
                  vi.spyOn(foe, "getTag").mockImplementation(((tag: unknown) =>
                    tag === BattlerTagType.SUBSTITUTE
                      ? substitute
                        ? ({} as never)
                        : undefined
                      : getTag(tag as never)) as never);
                  if (useClass) {
                    runClass(
                      new PostSummonStatStageChangeAbAttr(stats, stages, selfTarget, intimidate),
                      holder,
                      simulated,
                    );
                  } else {
                    runBlock(
                      "effect.stat-stages",
                      { stats: text, stages, target, intimidateRules: intimidate },
                      holder,
                      simulated,
                    );
                  }
                });
              const theirs = run(true);
              expect(
                run(false),
                `${text} ${stages} ${target} intimidate ${intimidate} sub ${substitute} sim ${simulated}`,
              ).toEqual(theirs);
            }
          }
        }
      }
    }
  });

  it("heal-fraction-of-max-hp twins PostSummonAllyHealAbAttr for every ratio from 2 to 16 (active and inactive ally)", () => {
    const { holder, foe } = world;
    for (const healRatio of [2, 3, 4, 5, 6, 8, 10, 16]) {
      for (const showAnim of [false, true]) {
        for (const active of [true, false]) {
          for (const simulated of [false, true]) {
            const run = (useClass: boolean) =>
              queuedBy(() => {
                // The foe stands in as my adjacent ally (the single battle has none).
                vi.spyOn(holder, "getAdjacentAllies").mockReturnValue([foe]);
                vi.spyOn(foe, "isActive").mockReturnValue(active);
                if (useClass) {
                  runClass(new PostSummonAllyHealAbAttr(healRatio, showAnim), holder, simulated);
                } else {
                  runBlock(
                    "effect.heal-fraction-of-max-hp",
                    { denominator: healRatio, showAnimation: showAnim, target: "adjacent-allies", basedOn: "holder" },
                    holder,
                    simulated,
                  );
                }
              });
            const theirs = run(true);
            expect(run(false), `1/${healRatio} anim ${showAnim} active ${active} sim ${simulated}`).toEqual(theirs);
            expect(theirs.phases.length).toBe(active && !simulated ? 1 : 0);
          }
        }
      }
    }
  });
});
