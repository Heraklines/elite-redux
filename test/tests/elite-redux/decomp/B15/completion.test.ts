/*
 * SPDX-FileCopyrightText: 2024-2026 Pagefault Games
 *
 * SPDX-License-Identifier: AGPL-3.0-only
 */

// B15, completion pass (wave 1): the rebound gates and the one settings map, against the class, over states the shared L1 grid
// does not reach (its moves have no slicing or pulse flag, it never suppresses the weather, never sets a turn order, never passes a
// Defense or Sp. Def stat and never puts a Poison Heal Pokemon or an ally in reach of a chip). Every test drives the ORIGINAL live
// attr and its REBUILD from the bindings (recomposeAttr, no override) on the same Pokemon.
//   - Crosscut (both attrs): gate and canApply over every move of the game, single and multi hit.
//   - Pressure Vessel: the stat gate for every stat.
//   - Rain Pump: the weather gate for every weather, suppressed or not.
//   - Relativity (damage reduction): the constructor condition over the turn orders.
//   - PostTurnHurtNonTyped: the block effect.hurt-percent-of-max-hp with the settings the declaration maps from each live attr
//     equals the class (residual = feasibility, apply = run), for all seven users.
import type { AbAttr } from "#abilities/ab-attrs";
import { globalScene } from "#app/global-scene";
import { allMoves } from "#data/data-lists";
import { readDeclParams, recomposeAttr } from "#data/elite-redux/ability-studio/build-attr";
import { declRegistry } from "#data/elite-redux/ability-studio/decl-registry";
import { effectSettingValues } from "#data/elite-redux/ability-studio/define-decl";
import { compileEffect } from "#data/elite-redux/ability-studio/vocabulary/evaluate/effects";
import { frameFromAttrParams } from "#data/elite-redux/ability-studio/vocabulary/evaluate/frame";
import { AbilityId } from "#enums/ability-id";
import { MoveId } from "#enums/move-id";
import { PokemonType } from "#enums/pokemon-type";
import { SpeciesId } from "#enums/species-id";
import { Stat } from "#enums/stat";
import { WeatherType } from "#enums/weather-type";
import type { Pokemon } from "#field/pokemon";
import { freshGame, startWorld } from "#test/tests/elite-redux/decomp/harness/game";
import { liveAbility } from "#test/tests/elite-redux/decomp/harness/twin";
import { setTypesOf, setWeatherOf } from "#test/tests/elite-redux/decomp/harness/world";
import { NumberHolder } from "#utils/common";
import Phaser from "phaser";
import { afterEach, beforeAll, describe, expect, it, vi } from "vitest";

const CROSSCUT = 5908;
const RELATIVITY = 5911;
const PRESSURE_VESSEL = 5914;
const RAIN_PUMP = 5915;
/** The seven PostTurnHurtNonTyped users: ability id and attr index. */
const CHIP_USERS: readonly [number, number][] = [
  [5314, 0], // Parasitic Spores
  [5367, 0], // Funeral Pyre
  [5427, 2], // Trash Heap (whole field, Poison Heal recovers)
  [5476, 0], // Flame Coat
  [5575, 0], // Winter Throne
  [5643, 0], // Christmas Nightmare
  [5945, 0], // Decomposer
];

/** A Tier B attr: the class's own gate and the compiled one a rebuild carries. */
type Gated = AbAttr & { gate: (p: never) => boolean; gateOverride: (p: never) => boolean };

function rebuiltFromBindings(className: string, abilityId: number, attrIndex: number) {
  const module = declRegistry.get(className);
  expect(module, `${className} must be declared`).toBeDefined();
  const original = liveAbility(abilityId).attrs[attrIndex];
  expect(original.constructor.name).toBe(className);
  const rebuilt = recomposeAttr(module!, original, abilityId, attrIndex);
  expect(rebuilt).not.toBe(original);
  return { module: module!, original, rebuilt };
}

describe("B15 completion pass: rebound gates and the chip-damage settings map", () => {
  let phaserGame: Phaser.Game;
  beforeAll(() => {
    phaserGame = new Phaser.Game({ type: Phaser.HEADLESS });
  });
  afterEach(() => {
    vi.restoreAllMocks();
  });

  it("Crosscut: the bound gates (not move.multi-hit, move.damaging, printed slicing or pulse flag) answer like the class over every move", async () => {
    const { holder, foe } = await startWorld(phaserGame);
    const second = rebuiltFromBindings("CrosscutSecondStrikeAbAttr", CROSSCUT, 0);
    const power = rebuiltFromBindings("CrosscutPowerAbAttr", CROSSCUT, 1);
    const secondOriginal = second.original as Gated;
    const secondRebuilt = second.rebuilt as Gated;
    const powerOriginal = power.original as Gated;
    const powerRebuilt = power.rebuilt as Gated;
    let opened = 0;
    for (const move of allMoves) {
      if (move === undefined) {
        continue;
      }
      for (const hits of [1, 2, 3]) {
        const strike = () =>
          ({ pokemon: holder, opponent: foe, move, hitCount: new NumberHolder(hits), simulated: false }) as never;
        const gate = secondOriginal.gate(strike());
        opened += gate ? 1 : 0;
        expect(secondRebuilt.gateOverride(strike()), `second strike gate ${move.name} x${hits}`).toBe(gate);
        expect(secondRebuilt.canApply(strike()), `second strike ${move.name} x${hits}`).toBe(
          secondOriginal.canApply(strike()),
        );
      }
      const boost = () =>
        ({ pokemon: holder, opponent: foe, move, power: new NumberHolder(100), simulated: false }) as never;
      expect(powerRebuilt.gateOverride(boost()), `power gate ${move.name}`).toBe(powerOriginal.gate(boost()));
      expect(powerRebuilt.canApply(boost()), `power ${move.name}`).toBe(powerOriginal.canApply(boost()));
    }
    // Both answers are reached (a slicing or pulse damaging move hitting once opens the gate).
    expect(opened).toBeGreaterThan(10);
  });

  it("Pressure Vessel: the bound gate (stat.is DEF, SPDEF) answers like the class for every stat", async () => {
    const { holder } = await startWorld(phaserGame);
    const { original, rebuilt } = rebuiltFromBindings("PressureVesselAbAttr", PRESSURE_VESSEL, 0);
    const answers: boolean[] = [];
    for (let stat = Stat.HP; stat <= Stat.EVA; stat++) {
      const params = () =>
        ({
          pokemon: holder,
          stat,
          statVal: new NumberHolder(100),
          move: allMoves[MoveId.TACKLE],
          simulated: false,
        }) as never;
      const gate = (original as Gated).gate(params());
      answers.push(gate);
      expect((rebuilt as Gated).gateOverride(params()), `gate ${Stat[stat]}`).toBe(gate);
      expect(rebuilt.canApply(params()), `canApply ${Stat[stat]}`).toBe(original.canApply(params()));
    }
    expect(answers.filter(Boolean)).toHaveLength(2);
  });

  it("Rain Pump: the bound gate (field.weather-in-effect RAIN, HEAVY_RAIN) answers like the class for every weather, suppressed or not", async () => {
    const { game, holder } = await startWorld(phaserGame);
    game.move.changeMoveset(holder, [MoveId.SPLASH, MoveId.TACKLE]);
    holder.moveset[1].ppUsed = 2;
    const { original, rebuilt } = rebuiltFromBindings("RainPumpAbAttr", RAIN_PUMP, 0);
    const params = { pokemon: holder, simulated: false } as never;
    const weathers = Object.values(WeatherType).filter((value): value is WeatherType => typeof value === "number");
    const answers: boolean[] = [];
    for (const weather of weathers) {
      for (const suppressed of [false, true]) {
        setWeatherOf(game, weather);
        if (globalScene.arena.weather !== null) {
          vi.spyOn(globalScene.arena.weather, "isEffectSuppressed").mockReturnValue(suppressed);
        }
        const label = `${WeatherType[weather]} suppressed ${suppressed}`;
        const gate = (original as Gated).gate(params);
        answers.push(gate);
        expect((rebuilt as Gated).gateOverride(params), `gate ${label}`).toBe(gate);
        expect(rebuilt.canApply(params), `canApply ${label}`).toBe(original.canApply(params));
        vi.restoreAllMocks();
      }
    }
    // Rain and heavy rain, not suppressed.
    expect(answers.filter(Boolean)).toHaveLength(2);
    setWeatherOf(game, WeatherType.NONE);
  });

  it("Relativity: the bound defence condition (time.acted-before other-first) answers like the closure over the turn orders", async () => {
    const { holder, foe } = await startWorld(phaserGame);
    const { original, rebuilt } = rebuiltFromBindings("RelativityDefenseReductionAbAttr", RELATIVITY, 1);
    type Condition = (holder: Pokemon, attacker: Pokemon, move: unknown) => boolean;
    const closure = (original as unknown as { condition: Condition }).condition;
    const bound = (rebuilt as unknown as { condition: Condition }).condition;
    expect(bound).not.toBe(closure);
    const move = allMoves[MoveId.TACKLE];
    const answers: boolean[] = [];
    for (const order of [[], [foe], [holder], [foe, holder], [holder, foe]]) {
      vi.spyOn(globalScene.phaseManager.dynamicQueueManager, "getLastTurnOrder").mockReturnValue(order as never);
      const label = `order of ${order.length}, holder first ${order[0] === holder}`;
      const expected = closure(holder, foe, move);
      answers.push(expected);
      expect(bound(holder, foe, move), label).toBe(expected);
      const hit = () =>
        ({ pokemon: holder, opponent: foe, move, damage: new NumberHolder(100), simulated: false }) as never;
      expect(rebuilt.canApply(hit()), `canApply ${label}`).toBe(original.canApply(hit()));
      vi.restoreAllMocks();
    }
    expect(answers).toEqual([false, true, false, true, false]);
  });

  it("hurt-percent-of-max-hp with the settings mapped from each live attr twins PostTurnHurtNonTypedAbAttr for all seven users (foes or the whole field, spared types, Poison Heal, fainted, preview)", async () => {
    const game = freshGame(phaserGame);
    game.override
      .battleStyle("single")
      .moveset([MoveId.SPLASH])
      .ability(AbilityId.BALL_FETCH)
      .startingLevel(100)
      .enemySpecies(SpeciesId.MAGIKARP)
      .enemyLevel(30)
      .enemyAbility(AbilityId.BALL_FETCH)
      .enemyMoveset(MoveId.SPLASH);
    await game.classicMode.startBattle(SpeciesId.BLISSEY, SpeciesId.CHANSEY);
    const [holder, ally] = game.scene.getPlayerParty();
    const foe = game.field.getEnemyPokemon();
    const module = declRegistry.get("PostTurnHurtNonTypedAbAttr")!;
    expect(module.decl.effect?.id).toBe("effect.hurt-percent-of-max-hp");
    let damaged = 0;
    let healed = 0;
    let allyHit = 0;
    for (const [abilityId, attrIndex] of CHIP_USERS) {
      const attr = liveAbility(abilityId).attrs[attrIndex] as AbAttr & { residual: (p: never) => boolean };
      expect(attr.constructor.name).toBe("PostTurnHurtNonTypedAbAttr");
      const params = readDeclParams(module, attr);
      const { settings, misfits } = effectSettingValues(module.decl.effect!, params);
      expect(misfits, `ability ${abilityId}`).toEqual([]);
      const block = compileEffect({ block: "effect.hurt-percent-of-max-hp", params: settings as never });
      const spared = String(params.safeTypes)
        .split(",")
        .filter(name => name.length > 0)
        .map(name => PokemonType[name as keyof typeof PokemonType]);
      const typeChoices = [
        [PokemonType.NORMAL],
        [spared[0] ?? PokemonType.WATER],
        [PokemonType.WATER, spared.at(-1) ?? PokemonType.GRASS],
      ];
      for (const foeTypes of typeChoices) {
        for (const allyTypes of typeChoices) {
          for (const allyPoisonHeal of [false, true]) {
            for (const allyHurt of [false, true]) {
              for (const foeFainted of [false, true]) {
                for (const simulated of [false, true]) {
                  const label = `ability ${abilityId}: foe ${foeTypes} fainted ${foeFainted}, ally ${allyTypes} Poison Heal ${allyPoisonHeal} hurt ${allyHurt}, preview ${simulated}`;
                  const run = (useClass: boolean) => {
                    vi.restoreAllMocks();
                    setTypesOf(foe, foeTypes);
                    setTypesOf(ally, allyTypes);
                    foe.hp = foeFainted ? 0 : foe.getMaxHp();
                    ally.hp = allyHurt ? Math.max(1, ally.getMaxHp() - 10) : ally.getMaxHp();
                    // A two-Pokemon side: the benched ally stands on the field for this check.
                    vi.spyOn(globalScene, "getField").mockReturnValue([holder, ally, foe] as never);
                    vi.spyOn(holder, "getOpponents").mockReturnValue([foe] as never);
                    vi.spyOn(ally, "hasAbility").mockImplementation(
                      ((id: AbilityId) => allyPoisonHeal && id === AbilityId.POISON_HEAL) as never,
                    );
                    const damage: unknown[] = [];
                    for (const [who, mon] of [
                      ["foe", foe],
                      ["ally", ally],
                    ] as const) {
                      vi.spyOn(mon, "damageAndUpdate").mockImplementation(((amount: number, options: unknown) => {
                        damage.push([who, amount, options]);
                        return amount;
                      }) as never);
                    }
                    const unshifted: unknown[] = [];
                    vi.spyOn(globalScene.phaseManager, "unshiftNew").mockImplementation(((...args: unknown[]) => {
                      unshifted.push(args);
                    }) as never);
                    const messages: unknown[] = [];
                    vi.spyOn(globalScene.phaseManager, "queueMessage").mockImplementation(((...args: unknown[]) => {
                      messages.push(args);
                    }) as never);
                    const attrParams = { pokemon: holder, simulated } as never;
                    let feasible: boolean;
                    if (useClass) {
                      feasible = attr.residual(attrParams);
                      attr.apply(attrParams);
                    } else {
                      const frame = frameFromAttrParams("event.end-of-turn", attrParams);
                      feasible = block.feasible?.({ frame, params: attrParams }) ?? true;
                      block.run({ frame, params: attrParams });
                    }
                    vi.restoreAllMocks();
                    return { feasible, damage, unshifted, messages };
                  };
                  const fromClass = run(true);
                  expect(run(false), label).toEqual(fromClass);
                  damaged += fromClass.damage.length;
                  healed += fromClass.unshifted.length;
                  allyHit += fromClass.damage.filter(entry => (entry as unknown[])[0] === "ally").length;
                }
              }
            }
          }
        }
      }
    }
    foe.hp = foe.getMaxHp();
    ally.hp = ally.getMaxHp();
    setTypesOf(foe, undefined);
    setTypesOf(ally, undefined);
    // The proof reaches every branch: damage, a Poison Heal recovery (Trash Heap) and the whole-field ally (Trash Heap).
    expect(damaged).toBeGreaterThan(0);
    expect(healed).toBeGreaterThan(0);
    expect(allyHit).toBeGreaterThan(0);
  });
});
