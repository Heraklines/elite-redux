/*
 * SPDX-FileCopyrightText: 2024-2026 Pagefault Games
 *
 * SPDX-License-Identifier: AGPL-3.0-only
 */

// Completion pass, B04: Flower Veil and Jungle's Guard attrs 1 and 2 moved from a legacy closure to
// `mon.has-type { who: holder, GRASS, originalIfStellar }` once the two declarations changed the slot ctx to "holder".
// The L1 grid has no Stellar Tera Pokemon, so here the original closure and the rebuilt attr's closure (compiled from the
// binding) answer for plain types and for a Stellar Tera Pokemon whose original types do or do not hold Grass.
import type { AbAttr } from "#abilities/ab-attrs";
import { allAbilities } from "#data/data-lists";
import { getBinding } from "#data/elite-redux/ability-studio/bindings";
import { recomposeAttr } from "#data/elite-redux/ability-studio/build-attr";
import { declRegistry } from "#data/elite-redux/ability-studio/decl-registry";
import { PokemonType } from "#enums/pokemon-type";
import type { Pokemon } from "#field/pokemon";
import { startWorld } from "#test/tests/elite-redux/decomp/harness/game";
import Phaser from "phaser";
import { afterEach, beforeAll, describe, expect, it, vi } from "vitest";

type GrassCheck = (target: Pokemon) => boolean;

describe("B04 completion: the Grass closures of Flower Veil and Jungle's Guard", () => {
  let phaserGame: Phaser.Game;
  beforeAll(() => {
    phaserGame = new Phaser.Game({ type: Phaser.HEADLESS });
  });
  afterEach(() => {
    vi.restoreAllMocks();
  });

  it("mon.has-type with originalIfStellar answers like `isOfType(GRASS, true, true)` for plain and Stellar Tera Pokemon", async () => {
    const { holder, foe } = await startWorld(phaserGame);
    const sites: [number, number, string][] = [
      [166, 1, "ConditionalUserFieldBattlerTagImmunityAbAttr"],
      [5194, 1, "ConditionalUserFieldBattlerTagImmunityAbAttr"],
      [166, 2, "ConditionalUserFieldProtectStatAbAttr"],
      [5194, 2, "ConditionalUserFieldProtectStatAbAttr"],
    ];
    // [types with the Tera type, original types]: a Stellar Tera Pokemon shows STELLAR unless asked for its originals.
    const typings: [PokemonType[], PokemonType[]][] = [
      [[PokemonType.GRASS], [PokemonType.GRASS]],
      [[PokemonType.WATER], [PokemonType.WATER]],
      [
        [PokemonType.GRASS, PokemonType.POISON],
        [PokemonType.GRASS, PokemonType.POISON],
      ],
      [[PokemonType.STELLAR], [PokemonType.GRASS]],
      [[PokemonType.STELLAR], [PokemonType.FIRE]],
      [[PokemonType.GRASS], [PokemonType.WATER]],
    ];
    let compared = 0;
    const answers = new Set<boolean>();
    for (const [abilityId, attrIndex, className] of sites) {
      const original = allAbilities[abilityId].attrs[attrIndex];
      expect(original.constructor.name).toBe(className);
      expect(getBinding(abilityId, attrIndex, "ctor:0")?.spec).toBeDefined();
      const rebuilt: AbAttr = recomposeAttr(declRegistry.get(className)!, original, abilityId, attrIndex);
      const theirs = (original as unknown as { condition: GrassCheck }).condition;
      const mine = (rebuilt as unknown as { condition: GrassCheck }).condition;
      expect(mine).not.toBe(theirs);
      for (const target of [holder, foe]) {
        for (const [withTera, originals] of typings) {
          vi.spyOn(target, "getTypes").mockImplementation(((_includeTera?: boolean, originalIfStellar?: boolean) =>
            originalIfStellar ? [...originals] : [...withTera]) as never);
          const expected = theirs(target);
          expect(mine(target), `${abilityId}:${attrIndex} ${withTera}/${originals}`).toBe(expected);
          answers.add(expected);
          compared++;
          vi.restoreAllMocks();
        }
      }
    }
    expect(compared).toBe(4 * 2 * typings.length);
    expect([...answers].sort()).toEqual([false, true]);
  });
});
