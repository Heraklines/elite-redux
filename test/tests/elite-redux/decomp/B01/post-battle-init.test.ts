/*
 * SPDX-FileCopyrightText: 2024-2026 Pagefault Games
 *
 * SPDX-License-Identifier: AGPL-3.0-only
 */

// B01 probe for PostBattleInitFormChangeAbAttr. Every user passes a form function that returns a NUMBER; the class only
// asks whether it differs from the current form, so nine users are bound to a library rule through the "form-gate"
// slot and Revelation (its form number is found at start-up) stays a legacy closure. Proven here: every bound site and
// its rebuild from the binding (recomposeAttr) answer canApply alike over every form index and every simulated value;
// a fresh attr built through the declaration with each user's real function behaves like the original in canApply
// (the order "form function first, then the simulated test") and apply (the one form-change trigger).
import type { PostBattleInitFormChangeAbAttr } from "#abilities/ab-attrs";
import { globalScene } from "#app/global-scene";
import { getBinding } from "#data/elite-redux/ability-studio/bindings";
import { buildAttr, recomposeAttr } from "#data/elite-redux/ability-studio/build-attr";
import { declRegistry } from "#data/elite-redux/ability-studio/decl-registry";
import type { Pokemon } from "#field/pokemon";
import { startWorld } from "#test/tests/elite-redux/decomp/harness/game";
import { allAttrSites } from "#test/tests/elite-redux/decomp/harness/sites";
import Phaser from "phaser";
import { beforeAll, describe, expect, it, vi } from "vitest";

type Params = { pokemon: Pokemon; simulated?: boolean };

describe("B01 PostBattleInitFormChangeAbAttr", () => {
  let phaserGame: Phaser.Game;
  beforeAll(() => {
    phaserGame = new Phaser.Game({ type: Phaser.HEADLESS });
  });

  const sites = () => allAttrSites().filter(site => site.className === "PostBattleInitFormChangeAbAttr");

  it("nine users carry a library rule and Revelation a written legacy-closure reason", () => {
    const list = sites();
    expect(list).toHaveLength(10);
    const legacy: number[] = [];
    for (const site of list) {
      const binding = getBinding(site.abilityId, site.attrIndex, "ctor:0");
      if (binding?.spec === undefined) {
        expect(binding?.legacyClosure?.reason.length, `${site.abilityName} attr ${site.attrIndex}`).toBeGreaterThan(40);
        legacy.push(site.abilityId);
      }
    }
    expect(legacy).toEqual([5586]);
  });

  it("every bound site and its rebuild from the binding answer canApply alike over every form index and simulated value", async () => {
    const world = await startWorld(phaserGame);
    const mon = world.holder;
    const module = declRegistry.get("PostBattleInitFormChangeAbAttr")!;
    const answers = new Map<string, Set<boolean>>();
    let compared = 0;
    for (const site of sites().filter(entry => entry.abilityId !== 5586)) {
      const original = site.attr as PostBattleInitFormChangeAbAttr;
      const rebuilt = recomposeAttr(module, original, site.abilityId, site.attrIndex) as PostBattleInitFormChangeAbAttr;
      expect(rebuilt).not.toBe(original);
      expect(rebuilt.showAbility).toBe(original.showAbility);
      const seen = new Set<boolean>();
      for (let formIndex = 0; formIndex < 16; formIndex++) {
        mon.formIndex = formIndex;
        for (const simulated of [false, true, undefined]) {
          const params: Params = simulated === undefined ? { pokemon: mon } : { pokemon: mon, simulated };
          const expected = original.canApply(params as never);
          expect(rebuilt.canApply(params as never), `${site.abilityName} form ${formIndex} sim ${simulated}`).toBe(
            expected,
          );
          seen.add(expected);
          compared++;
        }
      }
      answers.set(`${site.abilityName} attr ${site.attrIndex}`, seen);
    }
    mon.formIndex = 0;
    expect(compared).toBe(9 * 16 * 3);
    // Every bound site answers yes somewhere (its form must change) and no somewhere (the preview flag at least).
    for (const [name, seen] of answers) {
      expect([...seen].sort(), name).toEqual([false, true]);
    }
  });

  it("a fresh attr built from the declaration around each user's own function agrees with the original over every form index and both simulated values", async () => {
    const world = await startWorld(phaserGame);
    const mon = world.holder;
    const module = declRegistry.get("PostBattleInitFormChangeAbAttr");
    expect(module).toBeDefined();
    let compared = 0;
    for (const site of sites()) {
      const original = site.attr as PostBattleInitFormChangeAbAttr;
      const formFunc = (original as unknown as { formFunc: unknown }).formFunc;
      expect(typeof formFunc).toBe("function");
      const fresh = buildAttr(module!, {}, { "ctor:0": formFunc as never }) as PostBattleInitFormChangeAbAttr;
      expect(fresh.constructor.name).toBe("PostBattleInitFormChangeAbAttr");
      expect(fresh.showAbility).toBe(original.showAbility);
      for (let formIndex = 0; formIndex < 9; formIndex++) {
        mon.formIndex = formIndex;
        for (const simulated of [false, true, undefined]) {
          const params: Params = simulated === undefined ? { pokemon: mon } : { pokemon: mon, simulated };
          expect(fresh.canApply(params as never), `${site.abilityName} form ${formIndex} sim ${simulated}`).toBe(
            original.canApply(params as never),
          );
          compared++;
        }
      }
    }
    expect(compared).toBe(10 * 9 * 3);
  });

  it("apply triggers exactly one form change of the ability kind, with no extra argument", async () => {
    const world = await startWorld(phaserGame);
    const mon = world.holder;
    const module = declRegistry.get("PostBattleInitFormChangeAbAttr")!;
    const spy = vi.spyOn(globalScene, "triggerPokemonFormChange").mockImplementation(() => true);
    try {
      const fresh = buildAttr(module, {}, { "ctor:0": () => 0 });
      fresh.apply({ pokemon: mon } as never);
      expect(spy).toHaveBeenCalledTimes(1);
      expect(spy.mock.calls[0][0]).toBe(mon);
      expect(spy.mock.calls[0][2]).toBe(false);
    } finally {
      spy.mockRestore();
    }
  });
});
