/*
 * SPDX-FileCopyrightText: 2024-2026 Pagefault Games
 *
 * SPDX-License-Identifier: AGPL-3.0-only
 */

// Proof that the L1 attr differential gives the original and the rebuilt attr their own per-holder memory
// (harness/holder-memory.ts). Aftermath's apply arms a turn memory (a WeakMap keyed by the holder) and adds the Sturdy
// tag; on a shared holder the second attr then takes the "later sub-hit" branch and clamps the damage to hp - 1. The
// rebuild here is an exact copy of the live attr, so every difference the differential reports is the shared memory.
import type { AbAttr } from "#abilities/ab-attrs";
import { declRegistry } from "#data/elite-redux/ability-studio/decl-registry";
import { AbilityId } from "#enums/ability-id";
import { BattlerTagType } from "#enums/battler-tag-type";
import { runAttrDifferential } from "#test/tests/elite-redux/decomp/harness/differential";
import { startWorld } from "#test/tests/elite-redux/decomp/harness/game";
import { allAttrSites } from "#test/tests/elite-redux/decomp/harness/sites";
import { buildStateGrid, GRID_MOVES } from "#test/tests/elite-redux/decomp/harness/world";
import Phaser from "phaser";
import { beforeAll, describe, expect, it } from "vitest";

const copyOf = (attr: AbAttr): AbAttr => Object.assign(Object.create(Object.getPrototypeOf(attr)), attr);

describe("harness self-test: the attr differential isolates per-holder memory", () => {
  let phaserGame: Phaser.Game;
  beforeAll(() => {
    phaserGame = new Phaser.Game({ type: Phaser.HEADLESS });
  });

  it("Aftermath's armed-turn memory leaks from the original into the rebuild only without isolation", async () => {
    const site = allAttrSites().find(s => s.abilityId === AbilityId.AFTERMATH && s.attrIndex === 0)!;
    expect(site.className).toBe("PostFaintDetonateAbAttr");
    expect(declRegistry.get(site.className)?.decl.when).toBe("calc.damage-taken");
    // At 1 HP every grid hit is lethal (the attr arms and applies); at 25% none is.
    const states = buildStateGrid().filter(state => state.name === "holder hp 1" || state.name === "holder hp 25%");
    expect(states).toHaveLength(2);
    const world = await startWorld(phaserGame);
    const rebuild = (s: typeof site): AbAttr => copyOf(s.attr);

    const isolated = runAttrDifferential(world, [site], declRegistry, states, 5, rebuild);
    expect(isolated.evaluations).toBe(states.length * GRID_MOVES.length * 2);
    expect(isolated.mismatches.map(m => m.message)).toEqual([]);
    // The rewind also leaves the world as the grid set it: no Sturdy tag from the arming apply.
    expect(world.holder.getTag(BattlerTagType.STURDY)).toBeUndefined();

    const shared = runAttrDifferential(world, [site], declRegistry, states, 5, rebuild, false);
    expect(shared.evaluations).toBe(isolated.evaluations);
    expect(shared.mismatches.map(m => m.message)).toContainEqual(
      expect.stringMatching(
        /^Aftermath \(attr 0\) in "holder hp 1" with .+: the value apply leaves behind is \{"damage":1\} for the original but \{"damage":0\} for the rebuild$/,
      ),
    );
  });
});
