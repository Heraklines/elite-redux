/*
 * SPDX-FileCopyrightText: 2024-2026 Pagefault Games
 *
 * SPDX-License-Identifier: AGPL-3.0-only
 */

// Completion pass, B03: the sites that moved from a legacy closure to library atoms. The L1 grid holds no biting,
// slicing, kicking, punching or Ice move, no Explosion and no Flying Press, never puts up a Substitute and never traps the
// foe, so here the live attr and its rebuild from the binding (recomposeAttr) answer canApply for every move of the game
// and the rolls around each chance, with the random draws counted, and the trapped-foe closure for trapped and free foes.
// Synchronize stays legacy (L1 has no parameter builder for event.got-status); its ready library form is compared with
// the class here for every status, so the rebind is a one-line change once the builder exists. Download's gate (read in
// apply) is driven in chunk3.test.ts on the rebuilt attr.
import type { AbAttr } from "#abilities/ab-attrs";
import { allAbilities, allMoves } from "#data/data-lists";
import { getBinding, normalizeBindingSpec } from "#data/elite-redux/ability-studio/bindings";
import { recomposeAttr } from "#data/elite-redux/ability-studio/build-attr";
import { declRegistry } from "#data/elite-redux/ability-studio/decl-registry";
import { BattlerTagType } from "#enums/battler-tag-type";
import { HitResult } from "#enums/hit-result";
import { Stat } from "#enums/stat";
import { StatusEffect } from "#enums/status-effect";
import type { Pokemon } from "#field/pokemon";
import { Move } from "#moves/move";
import { startWorld } from "#test/tests/elite-redux/decomp/harness/game";
import type { World } from "#test/tests/elite-redux/decomp/harness/world";
import { BooleanHolder } from "#utils/common";
import Phaser from "phaser";
import { afterEach, beforeAll, describe, expect, it, vi } from "vitest";

interface Pair {
  readonly name: string;
  readonly original: AbAttr;
  readonly rebuilt: AbAttr;
}

/** The live attr and its rebuild from the declaration and the (library) binding of `slot`. */
function pairOf(abilityId: number, attrIndex: number, className: string, slot: string): Pair {
  const ability = allAbilities[abilityId];
  const original = ability.attrs[attrIndex];
  const name = `${ability.name} (${abilityId} attr ${attrIndex})`;
  expect(original.constructor.name, name).toBe(className);
  const binding = getBinding(abilityId, attrIndex, slot);
  expect(binding?.spec, `${name} ${slot} is a library binding`).toBeDefined();
  const rebuilt = recomposeAttr(declRegistry.get(className)!, original, abilityId, attrIndex);
  expect(rebuilt, name).not.toBe(original);
  return { name, original, rebuilt };
}

const canApply = (attr: AbAttr, params: unknown): boolean =>
  (attr as unknown as { canApply(p: unknown): boolean }).canApply(params);

describe("B03 completion: rebound sites answer like the live attrs", () => {
  let phaserGame: Phaser.Game;
  let world: World;
  beforeAll(async () => {
    phaserGame = new Phaser.Game({ type: Phaser.HEADLESS });
    world = await startWorld(phaserGame);
  });
  afterEach(() => {
    vi.restoreAllMocks();
  });

  it("PostAttackApplyBattlerTag gates (10 users): every move, the rolls around each chance, a Substitute or not, draws counted", () => {
    const users: [number, number][] = [
      [1, 0], // Stench
      [6085, 0], // Pungency
      [5318, 2], // Balloon Bomb
      [5680, 0], // Hollow Ice Zone
      [5663, 1], // Wrestle Showman
      [5395, 0], // Frostmaw
      [5438, 0], // Deep Cuts
      [5942, 0], // Puncture
      [5651, 0], // Sharp Talons
      [5718, 1], // Icicle Fist
    ];
    const pairs = users.map(([id, index]) => pairOf(id, index, "PostAttackApplyBattlerTagAbAttr", "gate"));
    const { game, holder, foe } = world;
    let roll = 0;
    let draws = 0;
    vi.spyOn(game.scene, "randBattleSeedInt").mockImplementation((_range: number, min = 0) => {
      draws++;
      return min + roll;
    });
    // The two forms must ask hitsSubstitute about the same user and target: answer yes only for (holder, foe).
    let substitute = false;
    vi.spyOn(Move.prototype, "hitsSubstitute").mockImplementation(
      (user: Pokemon, target?: Pokemon) => substitute && user === holder && target === foe,
    );
    const moves = allMoves.filter((move): move is Move => move !== undefined && move !== null);
    const answers = new Set<string>();
    for (const sub of [false, true]) {
      substitute = sub;
      for (const move of moves) {
        for (roll of [0, 9, 10, 29, 30, 49, 50, 99]) {
          for (const { name, original, rebuilt } of pairs) {
            const params = {
              pokemon: holder,
              opponent: foe,
              move,
              damage: 5,
              hitResult: HitResult.EFFECTIVE,
              simulated: false,
            };
            draws = 0;
            const expected = canApply(original, params);
            const expectedDraws = draws;
            draws = 0;
            const actual = canApply(rebuilt, params);
            const where = `${name} ${move.name} roll ${roll} substitute ${sub}`;
            expect(actual, where).toBe(expected);
            expect(draws, `${where} draws`).toBe(expectedDraws);
            answers.add(`${name}:${expected}`);
          }
        }
      }
    }
    for (const { name } of pairs) {
      expect(answers.has(`${name}:true`) && answers.has(`${name}:false`), name).toBe(true);
    }
  }, 300_000); // about 290k canApply calls: every move x 8 rolls x 2 Substitute states x 10 users, twice

  it("Grip Pincer and Venoblaze Pincers (tag.trapped): a trapped foe, a free foe and no foe, every stat", () => {
    const pairs = [
      pairOf(5110, 1, "IgnoreOpponentStatStagesAbAttr", "ctor:1"),
      pairOf(5354, 3, "IgnoreOpponentStatStagesAbAttr", "ctor:1"),
    ];
    const { holder, foe } = world;
    const answers = new Set<boolean>();
    for (const trap of [undefined, BattlerTagType.TRAPPED, BattlerTagType.INGRAIN, BattlerTagType.WRAP]) {
      if (trap !== undefined) {
        foe.addTag(trap, 5, undefined, holder.id);
      }
      for (const opponent of [foe, undefined]) {
        for (const stat of [Stat.ATK, Stat.DEF, Stat.SPATK, Stat.SPDEF, Stat.SPD, Stat.ACC, Stat.EVA] as const) {
          for (const { name, original, rebuilt } of pairs) {
            const params = () => ({ pokemon: holder, stat, ignored: new BooleanHolder(false), opponent });
            const expected = canApply(original, params());
            expect(canApply(rebuilt, params()), `${name} ${trap} ${Stat[stat]} foe=${opponent !== undefined}`).toBe(
              expected,
            );
            answers.add(expected);
          }
        }
      }
      if (trap !== undefined) {
        foe.removeTag(trap);
      }
    }
    expect([...answers].sort()).toEqual([false, true]);
  });

  it("Synchronize gate: status.just-set { BURN, PARALYSIS, POISON, TOXIC } answers like the class for every status, with and without a source", () => {
    const original = allAbilities[28].attrs[1];
    expect(original.constructor.name).toBe("SynchronizeStatusAbAttr");
    const spec = normalizeBindingSpec({ id: "status.just-set", statuses: "BURN,PARALYSIS,POISON,TOXIC" });
    const rebuilt = recomposeAttr(declRegistry.get("SynchronizeStatusAbAttr")!, original, 28, 1, {
      conds: { gate: spec as never },
    });
    const name = "Synchronize";
    const { holder, foe } = world;
    const answers = new Set<boolean>();
    const statuses = [
      ...Object.values(StatusEffect).filter((value): value is StatusEffect => typeof value === "number"),
      undefined,
    ];
    for (const effect of statuses) {
      for (const sourcePokemon of [foe, undefined, holder]) {
        const params = { pokemon: holder, effect, sourcePokemon, simulated: false };
        const expected = canApply(original, params);
        expect(canApply(rebuilt, params), `${name} ${effect} source ${sourcePokemon?.name}`).toBe(expected);
        answers.add(expected);
      }
    }
    expect([...answers].sort()).toEqual([false, true]);
  });
});
