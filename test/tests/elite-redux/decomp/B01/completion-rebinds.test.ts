/*
 * SPDX-FileCopyrightText: 2024-2026 Pagefault Games
 *
 * SPDX-License-Identifier: AGPL-3.0-only
 */

// Completion pass, B01: the sites that moved from a legacy closure to library atoms. The L1 grid cannot separate most of
// them (its moves hold no powder, ball, wind or whole-side move, its matchup is always 1, its hit result always
// EFFECTIVE and its HP states do not sit on the toDmgValue line), so here the live attr and its rebuild from the binding
// (recomposeAttr) answer canApply for EVERY move of the game, every attacker the class can meet, a sweep of matchup values,
// every hit result and every HP and damage pair around the line. The two NEW stat-stages twins back the settings map of
// PostDefendStatStageChangeAbAttr and PostDefendHpGatedStatStageChangeAbAttr (decl.effect).
import type { AbAttr } from "#abilities/ab-attrs";
import {
  PostDefendHpGatedStatStageChangeAbAttr,
  PostDefendStatStageChangeAbAttr,
  type PostMoveInteractionAbAttrParams,
} from "#abilities/ab-attrs";
import { globalScene } from "#app/global-scene";
import { allAbilities, allMoves } from "#data/data-lists";
import { getBinding } from "#data/elite-redux/ability-studio/bindings";
import { recomposeAttr } from "#data/elite-redux/ability-studio/build-attr";
import { declRegistry } from "#data/elite-redux/ability-studio/decl-registry";
import { compileEffect } from "#data/elite-redux/ability-studio/vocabulary/evaluate/effects";
import { frameFromAttrParams } from "#data/elite-redux/ability-studio/vocabulary/evaluate/frame";
import { BattlerTagType } from "#enums/battler-tag-type";
import { HitResult } from "#enums/hit-result";
import { MoveId } from "#enums/move-id";
import { Stat } from "#enums/stat";
import type { Pokemon } from "#field/pokemon";
import type { Move } from "#moves/move";
import { startWorld } from "#test/tests/elite-redux/decomp/harness/game";
import type { World } from "#test/tests/elite-redux/decomp/harness/world";
import { BooleanHolder, NumberHolder } from "#utils/common";
import Phaser from "phaser";
import { afterEach, beforeAll, describe, expect, it, vi } from "vitest";

type Site = readonly [abilityId: number, attrIndex: number, className: string, slot: string];

interface Pair {
  readonly name: string;
  readonly original: AbAttr;
  readonly rebuilt: AbAttr;
}

/** The live attr and its rebuild from the declaration and the (library) binding of `slot`. */
function pairOf([abilityId, attrIndex, className, slot]: Site): Pair {
  const ability = allAbilities[abilityId];
  const original = ability.attrs[attrIndex];
  const name = `${ability.name} (${abilityId} attr ${attrIndex})`;
  expect(original.constructor.name, name).toBe(className);
  const binding = getBinding(abilityId, attrIndex, slot);
  expect(binding?.spec, `${name} ${slot} is a library binding`).toBeDefined();
  expect(binding?.legacyClosure, name).toBeUndefined();
  const rebuilt = recomposeAttr(declRegistry.get(className)!, original, abilityId, attrIndex);
  expect(rebuilt, name).not.toBe(original);
  return { name, original, rebuilt };
}

const canApply = (attr: AbAttr, params: unknown): boolean =>
  (attr as unknown as { canApply(p: unknown): boolean }).canApply(params);

/** Every move of the game (the data list has holes for unused ids). */
function everyMove(): Move[] {
  return allMoves.filter((move): move is Move => move !== undefined && move !== null);
}

const HIT_RESULTS: readonly HitResult[] = Object.values(HitResult).filter(
  (value): value is HitResult => typeof value === "number",
);

describe("B01 completion: rebound sites answer like the live attrs", () => {
  let phaserGame: Phaser.Game;
  let world: World;
  beforeAll(async () => {
    phaserGame = new Phaser.Game({ type: Phaser.HEADLESS });
    world = await startWorld(phaserGame);
  });
  afterEach(() => {
    vi.restoreAllMocks();
  });

  it("MoveImmunity and Wind Rider closures: every move, the foe, myself and my first ally as the attacker", () => {
    const sites: Site[] = [
      [19, 1, "MoveImmunityAbAttr", "ctor:0"], // Shield Dust
      [142, 1, "MoveImmunityAbAttr", "ctor:0"], // Overcoat
      [5243, 1, "MoveImmunityAbAttr", "ctor:0"], // Powder Burst
      [5539, 2, "MoveImmunityAbAttr", "ctor:0"], // Guardian Coat
      [171, 0, "MoveImmunityAbAttr", "ctor:0"], // Bulletproof
      [5657, 1, "MoveImmunityAbAttr", "ctor:0"], // Chestnut Shield
      [140, 0, "MoveImmunityAbAttr", "ctor:0"], // Telepathy
      [283, 0, "MoveImmunityAbAttr", "ctor:0"], // Good as Gold
      [274, 0, "MoveImmunityStatStageChangeAbAttr", "ctor:0"], // Wind Rider
    ];
    const pairs = sites.map(pairOf);
    const { holder, foe } = world;
    let compared = 0;
    const answers = new Set<string>();
    for (const foeIsMyAlly of [false, true]) {
      vi.restoreAllMocks();
      if (foeIsMyAlly) {
        // Both forms call holder.getAlly() (the closure directly, mon.is-first-ally through the frame).
        vi.spyOn(holder, "getAlly").mockReturnValue(foe);
      }
      for (const attacker of [foe, holder]) {
        for (const move of everyMove()) {
          for (const simulated of [false, true]) {
            for (const { name, original, rebuilt } of pairs) {
              const params = () => ({
                pokemon: holder,
                opponent: attacker,
                move,
                cancelled: new BooleanHolder(false),
                simulated,
              });
              const expected = canApply(original, params());
              expect(canApply(rebuilt, params()), `${name} ${move.name} by ${attacker === holder ? "me" : "foe"}`).toBe(
                expected,
              );
              answers.add(`${name}:${expected}`);
              compared++;
            }
          }
        }
      }
    }
    // Every site answered both yes and no somewhere, so the sweep separates the forms.
    for (const { name } of pairs) {
      expect(answers.has(`${name}:true`), name).toBe(true);
      expect(answers.has(`${name}:false`), name).toBe(true);
    }
    expect(compared).toBeGreaterThan(pairs.length * 4 * 500);
  });

  it("after-hit closures on the plain flag (Gooey, Mucus Membrane, Slime Mold, Toxic Debris, Wind Power): every move", () => {
    const sites: Site[] = [
      [183, 0, "PostDefendStatStageChangeAbAttr", "ctor:0"],
      [5685, 0, "PostDefendStatStageChangeAbAttr", "ctor:0"],
      [5734, 1, "PostDefendStatStageChangeAbAttr", "ctor:0"],
      [295, 0, "PostDefendApplyArenaTrapTagAbAttr", "ctor:0"],
      [277, 0, "PostDefendApplyBattlerTagAbAttr", "ctor:0"],
    ];
    const pairs = sites.map(pairOf);
    const { holder, foe } = world;
    const answers = new Set<string>();
    for (const move of everyMove()) {
      for (const { name, original, rebuilt } of pairs) {
        const params = {
          pokemon: holder,
          opponent: foe,
          move,
          damage: 5,
          hitResult: HitResult.EFFECTIVE,
          simulated: false,
        } as PostMoveInteractionAbAttrParams;
        const expected = canApply(original, params);
        expect(canApply(rebuilt, params), `${name} ${move.name}`).toBe(expected);
        answers.add(`${name}:${expected}`);
      }
    }
    for (const { name } of pairs) {
      expect(answers.has(`${name}:true`) && answers.has(`${name}:false`), name).toBe(true);
    }
  });

  it("FieldPriorityMoveImmunity gates (15 users): every move, both attackers, cancelled or not", () => {
    const users: [number, number][] = [
      [214, 0],
      [219, 0],
      [296, 0],
      [5194, 4],
      [5213, 1],
      [5293, 1],
      [5506, 2],
      [5558, 0],
      [5601, 3],
      [5625, 0],
      [5660, 1],
      [5686, 0],
      [6074, 0],
      [20010, 1],
      [20019, 2],
    ];
    const pairs = users.map(([id, index]) => pairOf([id, index, "FieldPriorityMoveImmunityAbAttr", "gate"]));
    const { holder, foe } = world;
    let yes = 0;
    for (const attacker of [foe, holder]) {
      for (const cancelled of [false, true]) {
        for (const move of everyMove()) {
          for (const { name, original, rebuilt } of pairs) {
            const params = () => ({
              pokemon: holder,
              opponent: attacker,
              move,
              typeMultiplier: new NumberHolder(1),
              cancelled: new BooleanHolder(cancelled),
              simulated: false,
            });
            const expected = canApply(original, params());
            expect(canApply(rebuilt, params()), `${name} ${move.name}`).toBe(expected);
            yes += expected ? 1 : 0;
          }
        }
      }
    }
    expect(yes).toBeGreaterThan(0);
  });

  it("Wonder Guard gate: every move and a sweep of matchup values", () => {
    const { name, original, rebuilt } = pairOf([25, 0, "NonSuperEffectiveImmunityAbAttr", "gate"]);
    const { holder, foe } = world;
    const answers = new Set<boolean>();
    for (const value of [0, 0.125, 0.25, 0.5, 1, 1.5, 1.99, 2, 2.01, 4, 8]) {
      for (const move of everyMove()) {
        const params = () => ({
          pokemon: holder,
          opponent: foe,
          move,
          typeMultiplier: new NumberHolder(value),
          cancelled: new BooleanHolder(false),
          simulated: false,
        });
        const expected = canApply(original, params());
        expect(canApply(rebuilt, params()), `${name} ${move.name} x${value}`).toBe(expected);
        answers.add(expected);
      }
    }
    expect([...answers].sort()).toEqual([false, true]);
  });

  it("Anger Shell and No Turning Back gates: every HP and damage pair around the line (toDmgValue), guard tag or not", () => {
    const pairs = (
      [
        [271, 0],
        [271, 1],
        [5372, 0],
      ] as const
    ).map(([id, index]) => pairOf([id, index, "PostDefendHpGatedStatStageChangeAbAttr", "gate"]));
    const { holder, foe } = world;
    const naturalMaxHp = holder.stats[Stat.HP];
    const savedHp = holder.hp;
    const moves = [allMoves[MoveId.TACKLE], allMoves[MoveId.WATER_GUN], allMoves[MoveId.GROWL]];
    let yes = 0;
    try {
      for (const maxHp of [1, 2, 3, 4, 5, 7, 99, 100, 101, naturalMaxHp]) {
        holder.stats[Stat.HP] = maxHp;
        const line = Math.max(Math.floor(maxHp * 0.5), 1);
        const hps = [...new Set([0, 1, line - 2, line - 1, line, line + 1, line + 2, maxHp])].filter(
          hp => hp >= 0 && hp <= maxHp,
        );
        for (const hp of hps) {
          holder.hp = hp;
          for (const damage of [0, 1, 2, 3, line, maxHp]) {
            for (const guarded of [false, true]) {
              vi.restoreAllMocks();
              if (guarded) {
                const getTag = holder.getTag.bind(holder);
                vi.spyOn(holder, "getTag").mockImplementation(((tag: unknown) =>
                  tag === BattlerTagType.NO_RETREAT ? ({} as never) : getTag(tag as never)) as never);
              }
              for (const move of moves) {
                for (const { name, original, rebuilt } of pairs) {
                  const params = {
                    pokemon: holder,
                    opponent: foe,
                    move,
                    damage,
                    hitResult: HitResult.EFFECTIVE,
                    simulated: false,
                  } as PostMoveInteractionAbAttrParams;
                  const expected = canApply(original, params);
                  expect(
                    canApply(rebuilt, params),
                    `${name} max ${maxHp} hp ${hp} damage ${damage} guarded ${guarded} ${move.name}`,
                  ).toBe(expected);
                  yes += expected ? 1 : 0;
                }
              }
            }
          }
        }
      }
    } finally {
      vi.restoreAllMocks();
      holder.stats[Stat.HP] = naturalMaxHp;
      holder.hp = savedHp;
    }
    expect(yes).toBeGreaterThan(0);
  });

  it("Seed Sower gates (terrain and party heal): every hit result", () => {
    const pairs = [
      pairOf([269, 0, "PostDefendTerrainChangeAbAttr", "gate"]),
      pairOf([269, 1, "PostDefendPartyStatusHealAbAttr", "gate"]),
    ];
    const { holder, foe } = world;
    // A team member with a status, so the party heal's residual does not hide the gate.
    const party: { status: unknown }[] = [{ status: { effect: 1 } }];
    vi.spyOn(globalScene, "getPlayerParty").mockReturnValue(party as never);
    vi.spyOn(globalScene, "getEnemyParty").mockReturnValue(party as never);
    const answers = new Set<string>();
    for (const hitResult of HIT_RESULTS) {
      for (const { name, original, rebuilt } of pairs) {
        const params = {
          pokemon: holder,
          opponent: foe,
          move: allMoves[MoveId.TACKLE],
          damage: 5,
          hitResult,
          simulated: false,
        } as PostMoveInteractionAbAttrParams;
        const expected = canApply(original, params);
        expect(canApply(rebuilt, params), `${name} ${HitResult[hitResult]}`).toBe(expected);
        answers.add(`${name}:${expected}`);
      }
    }
    for (const { name } of pairs) {
      expect(answers.has(`${name}:true`) && answers.has(`${name}:false`), name).toBe(true);
    }
  });
});

describe("B01 completion: stat-stages twins", () => {
  let phaserGame: Phaser.Game;
  let world: World;
  beforeAll(async () => {
    phaserGame = new Phaser.Game({ type: Phaser.HEADLESS });
    world = await startWorld(phaserGame);
  });
  afterEach(() => {
    vi.restoreAllMocks();
  });

  /** The StatStageChangePhase calls of `run`, with the phase queue stubbed. */
  function phasesOf(run: () => void): unknown[][] {
    const calls: unknown[][] = [];
    vi.spyOn(globalScene.phaseManager, "unshiftNew").mockImplementation(((...args: unknown[]) => {
      calls.push(args);
    }) as never);
    run();
    vi.restoreAllMocks();
    return calls;
  }

  function blockRun(settings: Record<string, string | number | boolean>, params: object): void {
    compileEffect({ block: "effect.stat-stages", params: settings }).run({
      frame: frameFromAttrParams("event.after-hit", params),
      params,
    } as never);
  }

  const hitParams = (holder: Pokemon, foe: Pokemon, simulated: boolean): PostMoveInteractionAbAttrParams =>
    ({
      pokemon: holder,
      opponent: foe,
      move: allMoves[MoveId.TACKLE],
      damage: 5,
      hitResult: HitResult.EFFECTIVE,
      simulated,
    }) as PostMoveInteractionAbAttrParams;

  it("stat-stages me twins PostDefendStatStageChangeAbAttr (selfTarget true, simulated both)", () => {
    const { holder, foe } = world;
    for (const simulated of [false, true]) {
      for (const [stat, name, stages] of [
        [Stat.DEF, "DEF", 2],
        [Stat.SPD, "SPD", -1],
        [Stat.ATK, "ATK", 1],
      ] as const) {
        const cls = new PostDefendStatStageChangeAbAttr(() => true, stat, stages, true);
        const theirs = phasesOf(() => cls.apply(hitParams(holder, foe, simulated)));
        const mine = phasesOf(() => blockRun({ target: "me", stats: name, stages }, hitParams(holder, foe, simulated)));
        expect(mine, `${name} ${stages} simulated ${simulated}`).toEqual(theirs);
        expect(theirs.length).toBe(simulated ? 0 : 1);
      }
    }
  });

  it("stat-stages me twins PostDefendHpGatedStatStageChangeAbAttr", () => {
    const { holder, foe } = world;
    for (const simulated of [false, true]) {
      for (const [stats, text, stages] of [
        [[Stat.ATK, Stat.SPATK, Stat.SPD], "Attack, Sp. Atk, Speed", 2],
        [[Stat.DEF, Stat.SPDEF], "Defense, Sp. Def", -1],
        [[Stat.ATK, Stat.DEF, Stat.SPATK, Stat.SPDEF, Stat.SPD], "Attack, Defense, Sp. Atk, Sp. Def, Speed", 1],
      ] as const) {
        const cls = new PostDefendHpGatedStatStageChangeAbAttr(0.5, [...stats], stages, true);
        const theirs = phasesOf(() => cls.apply(hitParams(holder, foe, simulated)));
        const mine = phasesOf(() => blockRun({ target: "me", stats: text, stages }, hitParams(holder, foe, simulated)));
        expect(mine, `${text} ${stages} simulated ${simulated}`).toEqual(theirs);
        expect(theirs.length).toBe(simulated ? 0 : 1);
      }
    }
  });
});
