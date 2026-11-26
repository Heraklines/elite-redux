/*
 * SPDX-FileCopyrightText: 2024-2026 Pagefault Games
 *
 * SPDX-License-Identifier: AGPL-3.0-only
 */

// S1 twins for the two effect.multiply-power-per-count retargets of B13: the block, with the settings the declaration's
// `effect.settings` map derives from the class params, against the class (residual then apply), over several param values.
// Rows: FanFavoritePowerAbAttr 5990:0; HeavyweightPowerAbAttr 5982:0 and 5997:1.
import { initGlobalScene } from "#app/global-scene";
import {
  FanFavoritePowerAbAttr,
  HeavyweightPowerAbAttr,
} from "#data/elite-redux/abilities/newcomer-signature-mechanics";
import FanFavoritePowerDecl from "#data/elite-redux/ability-studio/decl/B13/FanFavoritePowerAbAttr.decl";
import HeavyweightPowerDecl from "#data/elite-redux/ability-studio/decl/B13/HeavyweightPowerAbAttr.decl";
import { effectSettingValues } from "#data/elite-redux/ability-studio/define-decl";
import { compileEffect } from "#data/elite-redux/ability-studio/vocabulary/evaluate/effects";
import { frameFromAttrParams } from "#data/elite-redux/ability-studio/vocabulary/evaluate/frame";
import { NumberHolder } from "#utils/common";
import { describe, expect, it } from "vitest";

type Fake = Record<string, unknown>;

function mon(over: Fake = {}): Fake {
  return {
    id: 1,
    isFainted: () => false,
    isPlayer: () => true,
    isOnField: () => true,
    getAlly: () => undefined,
    ...over,
  };
}

function compiled(decl: { decl: { effect?: unknown } }, params: Record<string, number>) {
  const effect = decl.decl.effect as Parameters<typeof effectSettingValues>[0];
  const { settings, misfits } = effectSettingValues(effect, params);
  expect(misfits).toEqual([]);
  return { settings, block: compileEffect({ block: effect.id, params: settings as never }) };
}

describe("B13 multiply-power-per-count settings twins", () => {
  it("FanFavoritePowerAbAttr with mapped settings equals the class (bench 0 to 6, percent 0/5/37, max 1/3/5)", () => {
    for (const bonusPercentPerBenched of [0, 5, 37]) {
      for (const maxBenched of [1, 3, 5]) {
        const { settings, block } = compiled(FanFavoritePowerDecl, { bonusPercentPerBenched, maxBenched });
        expect(settings).toEqual({ counter: "benched-teammates", percent: bonusPercentPerBenched, max: maxBenched });
        for (let benched = 0; benched <= 6; benched++) {
          const run = (useClass: boolean) => {
            const holder = mon();
            const bench = Array.from({ length: benched }, (_, i) => mon({ id: 10 + i, isOnField: () => false }));
            initGlobalScene({ getPlayerParty: () => [holder, ...bench] } as never);
            const power = new NumberHolder(80);
            const params = { pokemon: holder, opponent: mon({ id: 2 }), power, simulated: false };
            let fired = false;
            if (useClass) {
              const cls = new FanFavoritePowerAbAttr(bonusPercentPerBenched, maxBenched);
              if (cls.residual(params as never)) {
                fired = true;
                cls.apply(params as never);
              }
            } else {
              const frame = frameFromAttrParams("calc.move-power", params);
              if (block.feasible?.({ frame, params }) !== false) {
                fired = true;
                block.run({ frame, params });
              }
            }
            return [fired, power.value];
          };
          expect(run(false), `${bonusPercentPerBenched}% max ${maxBenched} bench ${benched}`).toEqual(run(true));
        }
      }
    }
  });

  it("HeavyweightPowerAbAttr with mapped settings equals the class (weight pairs, percent 0/10/25, max 0/2/5)", () => {
    for (const percentPerClass of [0, 10, 25]) {
      for (const maxClasses of [0, 2, 5]) {
        const { settings, block } = compiled(HeavyweightPowerDecl, { percentPerClass, maxClasses });
        expect(settings).toEqual({ counter: "weight-classes", percent: percentPerClass, max: maxClasses });
        for (const [mine, theirs] of [
          [200, 10],
          [10, 200],
          [25, 24.9],
          [1000, 1],
          [50, 50],
        ]) {
          const run = (useClass: boolean) => {
            const user = mon({ getWeight: () => mine });
            const target = mon({ id: 2, getWeight: () => theirs });
            const power = new NumberHolder(100);
            const params = { pokemon: user, opponent: target, power, simulated: false };
            if (useClass) {
              new HeavyweightPowerAbAttr(percentPerClass, maxClasses).apply(params as never);
            } else {
              const frame = frameFromAttrParams("calc.move-power", params);
              expect(block.feasible?.({ frame, params }) ?? true).toBe(true);
              block.run({ frame, params });
            }
            return power.value;
          };
          expect(run(false), `${percentPerClass}% max ${maxClasses}: ${mine} vs ${theirs}`).toBe(run(true));
        }
      }
    }
  });
});
