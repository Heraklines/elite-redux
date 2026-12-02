/*
 * SPDX-FileCopyrightText: 2024-2026 Pagefault Games
 *
 * SPDX-License-Identifier: AGPL-3.0-only
 */

// B18 completion twins (completion plan section 1b, S0): the rule the editor's Unpack builds from a declaration
// ({ when, if: the bound gate, do: the effect block with the settings map }) is compiled and compared with the live class. A
// declaration names such a title in `effect.unpackTwin`; L0 checks the title exists.
import { type AbAttr, MovePowerBoostAbAttr } from "#abilities/ab-attrs";
import { allMoves } from "#data/data-lists";
import { getBinding } from "#data/elite-redux/ability-studio/bindings";
import { readDeclParams } from "#data/elite-redux/ability-studio/build-attr";
import { declRegistry } from "#data/elite-redux/ability-studio/decl-registry";
import { effectSettingValues } from "#data/elite-redux/ability-studio/define-decl";
import type { CompositionRuleV2, ConditionNode } from "#data/elite-redux/ability-studio/vocabulary/composition-types";
import { compileCompositionRule } from "#data/elite-redux/ability-studio/vocabulary/evaluate/compile-composition";
import { MoveId } from "#enums/move-id";
import { PokemonType } from "#enums/pokemon-type";
import { scaleTimeout } from "#test/constants";
import { runAttrDifferential } from "#test/tests/elite-redux/decomp/harness/differential";
import { startWorld } from "#test/tests/elite-redux/decomp/harness/game";
import { allAttrSites } from "#test/tests/elite-redux/decomp/harness/sites";
import { buildStateGrid, setTypesOf } from "#test/tests/elite-redux/decomp/harness/world";
import { NumberHolder } from "#utils/common";
import Phaser from "phaser";
import { beforeAll, describe, expect, it } from "vitest";

type Any = any;

describe("B18 Unpack twins", () => {
  let phaserGame: Phaser.Game;
  beforeAll(() => {
    phaserGame = new Phaser.Game({ type: Phaser.HEADLESS });
  });

  it(
    "multiply-power with multiplier = fallbackMultiplier twins SameTypeStabOtherwiseBoostAbAttr (Fossilized, Raw Wood: bound gate, power, banner)",
    async () => {
      const world = await startWorld(phaserGame);
      const { holder, foe } = world;
      const module = declRegistry.get("SameTypeStabOtherwiseBoostAbAttr")!;
      const effect = module.decl.effect!;
      const sites = allAttrSites().filter(site => site.className === "SameTypeStabOtherwiseBoostAbAttr");
      expect(sites.map(site => `${site.abilityId}:${site.attrIndex}`).sort()).toEqual(["5041:0", "5075:0"]);
      const compiled = new Map<AbAttr, AbAttr>();
      for (const site of sites) {
        const attr = site.attr as Any;
        expect(attr.extraCondition).toBeUndefined();
        const params = readDeclParams(module, site.attr) as Record<string, unknown>;
        const spec = getBinding(site.abilityId, site.attrIndex, "gate")?.spec as ConditionNode;
        // The gateParams write the class's type into both atoms; the binding already holds the live type in both.
        expect(JSON.stringify(spec).match(new RegExp(`"${String(params.type)}"`, "g"))).toHaveLength(2);
        const { settings, misfits } = effectSettingValues(effect, params);
        expect(misfits).toEqual([]);
        expect(settings).toEqual({ multiplier: attr.fallbackMultiplier });
        const rule = {
          key: "unpack-twin",
          when: { block: module.decl.when },
          if: [spec],
          do: [{ block: effect.id, params: settings }],
          chance: 100,
        } as CompositionRuleV2;
        const carrier = compileCompositionRule(rule) as Any;
        compiled.set(site.attr, carrier);
        expect(carrier).toBeInstanceOf(MovePowerBoostAbAttr);
        expect(carrier.showAbility).toBe(attr.showAbility);
        // The holder's own type and the move's type are what the gate reads: every pairing of Rock, Grass and neither.
        for (const holderTypes of [
          undefined,
          [PokemonType.ROCK],
          [PokemonType.GRASS],
          [PokemonType.GRASS, PokemonType.ROCK],
        ]) {
          setTypesOf(holder, holderTypes);
          for (const moveId of [MoveId.ROCK_SLIDE, MoveId.ROCK_THROW, MoveId.VINE_WHIP, MoveId.TACKLE, MoveId.EMBER]) {
            const make = () => ({
              pokemon: holder,
              opponent: foe,
              move: allMoves[moveId],
              power: new NumberHolder(allMoves[moveId].power),
              simulated: false,
            });
            const theirs = make();
            const mine = make();
            const label = `${site.abilityName} ${MoveId[moveId]} holder ${JSON.stringify(holderTypes)}`;
            const can = attr.canApply(theirs);
            expect(carrier.canApply(mine), label).toBe(can);
            if (can) {
              attr.apply(theirs);
              carrier.apply(mine);
            }
            expect(mine.power.value, label).toBe(theirs.power.value);
          }
        }
        setTypesOf(holder, undefined);
      }
      // The shared grid as well: canApply, draws, getCondition and the power apply leaves behind.
      const result = runAttrDifferential(
        world,
        sites,
        declRegistry,
        buildStateGrid(),
        25,
        site => compiled.get(site.attr)!,
      );
      expect(result.noBuilder).toEqual([]);
      expect(result.mismatches.map(m => m.message)).toEqual([]);
    },
    scaleTimeout(120_000),
  );
});
