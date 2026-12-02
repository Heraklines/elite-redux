/*
 * SPDX-FileCopyrightText: 2024-2026 Pagefault Games
 *
 * SPDX-License-Identifier: AGPL-3.0-only
 */

// B08 completion twins (completion plan sections 1b and 1f, S0). Unpack twins: the rule the editor's Unpack builds from a
// declaration ({ when, if: the bound gate, do: the effect block with the settings map }) is compiled and compared with the live
// class; a declaration names such a title in `effect.unpackTwin` (L0 checks the title exists). Effect twins: the block a
// declaration's effect names, filled through its settings map, does what the class's apply does.
import { type AbAttr, ReceivedMoveDamageMultiplierAbAttr } from "#abilities/ab-attrs";
import { getBinding } from "#data/elite-redux/ability-studio/bindings";
import { readDeclParams } from "#data/elite-redux/ability-studio/build-attr";
import { declRegistry } from "#data/elite-redux/ability-studio/decl-registry";
import { type DeclModule, effectSettingValues } from "#data/elite-redux/ability-studio/define-decl";
import type { CompositionRuleV2, ConditionNode } from "#data/elite-redux/ability-studio/vocabulary/composition-types";
import { compileCompositionRule } from "#data/elite-redux/ability-studio/vocabulary/evaluate/compile-composition";
import { compileEffect } from "#data/elite-redux/ability-studio/vocabulary/evaluate/effects";
import { frameFromAttrParams } from "#data/elite-redux/ability-studio/vocabulary/evaluate/frame";
import { scaleTimeout } from "#test/constants";
import { runAttrDifferential } from "#test/tests/elite-redux/decomp/harness/differential";
import { startWorld } from "#test/tests/elite-redux/decomp/harness/game";
import { type AttrSite, allAttrSites } from "#test/tests/elite-redux/decomp/harness/sites";
import { buildStateGrid } from "#test/tests/elite-redux/decomp/harness/world";
import { NumberHolder } from "#utils/common";
import Phaser from "phaser";
import { beforeAll, describe, expect, it } from "vitest";

type Any = any;

/** The block a declaration's effect names, with the settings its map gives for one live attr. */
function declaredEffect(module: DeclModule, site: AttrSite) {
  const effect = module.decl.effect!;
  const { settings, misfits } = effectSettingValues(
    effect,
    readDeclParams(module, site.attr) as Record<string, unknown>,
  );
  expect(misfits, site.abilityName).toEqual([]);
  return compileEffect({ block: effect.id, params: settings });
}

/** The rule Unpack offers for one attr, built the way the gates.json dump builds it (no gateParams on these classes). */
function unpackedRule(module: DeclModule, site: AttrSite): CompositionRuleV2 {
  const effect = module.decl.effect!;
  const params = readDeclParams(module, site.attr) as Record<string, unknown>;
  const ifList = module.decl.conditions.map(slot => {
    const spec = getBinding(site.abilityId, site.attrIndex, slot.slot)?.spec;
    expect(spec, `${site.abilityName} attr ${site.attrIndex} ${slot.slot}`).toBeDefined();
    return spec as ConditionNode;
  });
  const { settings, misfits } = effectSettingValues(effect, params);
  expect(misfits, site.abilityName).toEqual([]);
  return {
    key: "unpack-twin",
    when: { block: module.decl.when },
    if: ifList,
    do: [{ block: effect.id, params: settings }],
    chance: 100,
  } as CompositionRuleV2;
}

describe("B08 Unpack twins", () => {
  let phaserGame: Phaser.Game;
  beforeAll(() => {
    phaserGame = new Phaser.Game({ type: Phaser.HEADLESS });
  });

  it(
    "multiply-damage-taken with multiplier 1 - reduction twins DamageReductionAbAttr for every user (bound gate, damage, fixed damage, banner)",
    async () => {
      const world = await startWorld(phaserGame);
      const module = declRegistry.get("DamageReductionAbAttr")!;
      expect(module.decl.gateParams).toBeUndefined();
      // Jungle's Guard 5194:3 also carries an attr-level condition (grassy terrain); the dump never offers an attr with one, so it
      // is not an Unpack row and the compiled rule would rightly lack the condition.
      const all = allAttrSites().filter(site => site.className === "DamageReductionAbAttr");
      expect(all).toHaveLength(66);
      const sites = all.filter(site => (site.attr as Any).extraCondition === undefined);
      expect(all.filter(site => !sites.includes(site)).map(site => `${site.abilityId}:${site.attrIndex}`)).toEqual([
        "5194:3",
      ]);
      const compiled = new Map<AbAttr, AbAttr>();
      for (const site of sites) {
        const attr = site.attr as Any;
        const carrier = compileCompositionRule(unpackedRule(module, site)) as Any;
        compiled.set(site.attr, carrier);
        const label = `${site.abilityName} (attr ${site.attrIndex}, reduction ${attr.getReduction()})`;
        // The engine finds both by the parent class, reads appliesToFixedDamage() for fixed damage and the banner flag.
        expect(carrier, label).toBeInstanceOf(ReceivedMoveDamageMultiplierAbAttr);
        expect(carrier.appliesToFixedDamage(), label).toBe(attr.appliesToFixedDamage());
        expect(carrier.showAbility, label).toBe(attr.showAbility);
        // The damage the two leave behind, for every whole damage value a hit can carry here. The mapped multiplier is
        // Number((-r + 1).toPrecision(12)), which for Dead Bark's 0.176 is 0.824 where the class holds 1 - 0.176 =
        // 0.8240000000000001; floor(d * m) is the same for every d below.
        for (let damage = 1; damage <= 20_000; damage++) {
          const theirs = new NumberHolder(damage);
          const mine = new NumberHolder(damage);
          attr.apply({ damage: theirs } as never);
          carrier.apply({ damage: mine } as never);
          if (theirs.value !== mine.value) {
            throw new Error(`${label}: damage ${damage} becomes ${theirs.value} for the class, ${mine.value} unpacked`);
          }
        }
      }
      expect(new Set(sites.map(site => (site.attr as Any).getReduction())).size).toBeGreaterThan(5);
      // Gulp Missile is the one user that also reduces fixed damage, so both answers of appliesToFixedDamage() were compared.
      expect(sites.some(site => (site.attr as Any).appliesToFixedDamage())).toBe(true);
      // The gate (every kind of filter) over the shared grid: canApply, draws, getCondition and the damage apply leaves behind. The
      // grid holds no critical-hit record, so the crit kind (Bad Omen, the holder's own record) is run again with one.
      const states = buildStateGrid();
      const rebuildOf = (site: AttrSite): AbAttr => compiled.get(site.attr)!;
      const plain = runAttrDifferential(world, sites, declRegistry, states, 25, rebuildOf);
      expect(plain.noBuilder).toEqual([]);
      expect(plain.mismatches.map(m => m.message)).toEqual([]);
      const turnData = world.holder.turnData as Any;
      const saved = turnData.attacksReceived;
      try {
        for (const critical of [true, false]) {
          turnData.attacksReceived = [{ critical }];
          const withRecord = runAttrDifferential(world, sites, declRegistry, states.slice(0, 12), 25, rebuildOf);
          expect(withRecord.mismatches.map(m => `critical ${critical}: ${m.message}`)).toEqual([]);
        }
      } finally {
        turnData.attacksReceived = saved;
      }
      expect(plain.evaluations).toBeGreaterThan(sites.length * states.length);
    },
    scaleTimeout(10 * 60 * 1000),
  );
});

describe("B08 effect twins", () => {
  let phaserGame: Phaser.Game;
  beforeAll(() => {
    phaserGame = new Phaser.Game({ type: Phaser.HEADLESS });
  });

  it("raise-crit-stage with stages = bonus twins CritStageBonusAbAttr.apply for every user", async () => {
    const { holder } = await startWorld(phaserGame);
    const module = declRegistry.get("CritStageBonusAbAttr")!;
    const sites = allAttrSites().filter(site => site.className === "CritStageBonusAbAttr");
    expect(sites).toHaveLength(8);
    const bonuses = new Set<number>();
    for (const site of sites) {
      const block = declaredEffect(module, site);
      bonuses.add((site.attr as Any).getBonus());
      for (const start of [0, 1, 3]) {
        const theirs = { pokemon: holder, critStage: new NumberHolder(start), simulated: false };
        const mine = { pokemon: holder, critStage: new NumberHolder(start), simulated: false };
        site.attr.apply(theirs as never);
        block.run({ frame: frameFromAttrParams("calc.crit-stage", mine), params: mine });
        expect(mine.critStage.value, `${site.abilityName} from ${start}`).toBe(theirs.critStage.value);
      }
    }
    expect([...bonuses].sort()).toEqual([1, 2]);
  });
});
