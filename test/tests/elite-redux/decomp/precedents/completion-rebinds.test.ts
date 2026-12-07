/*
 * SPDX-FileCopyrightText: 2024-2026 Pagefault Games
 *
 * SPDX-License-Identifier: AGPL-3.0-only
 */

// Completion pass, precedents: Madness Enhancement (5518 attr 0) and Oracle (6047 attr 3) moved from a legacy closure
// to library atoms. The L1 grid has no fog and no Oracle marker, so here the live attr and its rebuild from the binding
// answer canApply for the enrage tag on and off under every fog and a plain weather, and for the switch-in markers
// "oracle:guard:<n>", none and an unrelated "oracle:first-entry".
import type { AbAttr } from "#abilities/ab-attrs";
import { globalScene } from "#app/global-scene";
import { allAbilities, allMoves } from "#data/data-lists";
import { getBinding } from "#data/elite-redux/ability-studio/bindings";
import { recomposeAttr } from "#data/elite-redux/ability-studio/build-attr";
import { declRegistry } from "#data/elite-redux/ability-studio/decl-registry";
import { BattlerTagType } from "#enums/battler-tag-type";
import { MoveId } from "#enums/move-id";
import { WeatherType } from "#enums/weather-type";
import { startWorld } from "#test/tests/elite-redux/decomp/harness/game";
import { NumberHolder } from "#utils/common";
import Phaser from "phaser";
import { afterEach, beforeAll, describe, expect, it, vi } from "vitest";

function pairOf(abilityId: number, attrIndex: number): { original: AbAttr; rebuilt: AbAttr } {
  const original = allAbilities[abilityId].attrs[attrIndex];
  expect(original.constructor.name).toBe("ReceivedMoveDamageMultiplierAbAttr");
  expect(getBinding(abilityId, attrIndex, "ctor:0")?.spec).toBeDefined();
  const rebuilt = recomposeAttr(
    declRegistry.get("ReceivedMoveDamageMultiplierAbAttr")!,
    original,
    abilityId,
    attrIndex,
  );
  expect(rebuilt).not.toBe(original);
  return { original, rebuilt };
}

const canApply = (attr: AbAttr, params: unknown): boolean =>
  (attr as unknown as { canApply(p: unknown): boolean }).canApply(params);

describe("precedents completion: Madness Enhancement and Oracle", () => {
  let phaserGame: Phaser.Game;
  beforeAll(() => {
    phaserGame = new Phaser.Game({ type: Phaser.HEADLESS });
  });
  afterEach(() => {
    vi.restoreAllMocks();
  });

  it("Madness Enhancement: tag.has ER_ENRAGE or field.weather-fog answers like the closure", async () => {
    const { holder, foe } = await startWorld(phaserGame);
    const { original, rebuilt } = pairOf(5518, 0);
    const arena = globalScene.arena as unknown as { weather: unknown };
    const savedWeather = arena.weather;
    const answers: boolean[] = [];
    try {
      for (const weather of [undefined, WeatherType.FOG, WeatherType.EERIE_FOG, WeatherType.RAIN, WeatherType.NONE]) {
        arena.weather = weather === undefined ? undefined : { weatherType: weather };
        for (const enraged of [false, true]) {
          vi.restoreAllMocks();
          const getTag = holder.getTag.bind(holder);
          vi.spyOn(holder, "getTag").mockImplementation(((tag: unknown) =>
            tag === BattlerTagType.ER_ENRAGE ? (enraged ? ({} as never) : undefined) : getTag(tag as never)) as never);
          const params = {
            pokemon: holder,
            opponent: foe,
            move: allMoves[MoveId.TACKLE],
            damage: new NumberHolder(10),
            simulated: false,
          };
          const expected = canApply(original, params);
          expect(canApply(rebuilt, params), `weather ${weather} enraged ${enraged}`).toBe(expected);
          answers.push(expected);
        }
      }
    } finally {
      arena.weather = savedWeather;
    }
    expect(answers).toContain(true);
    expect(answers).toContain(false);
  });

  it("Oracle: time.marker-set switch-in prefix 'oracle:guard:' answers like oracleGuardActive", async () => {
    const { holder, foe } = await startWorld(phaserGame);
    const { original, rebuilt } = pairOf(6047, 3);
    const markers = holder.summonData.erAbilityProvenance;
    const saved = [...markers];
    const answers: boolean[] = [];
    for (const list of [[], ["oracle:guard:3"], ["oracle:first-entry"], ["x", "oracle:guard:"], ["oracle:guar"]]) {
      markers.splice(0, markers.length, ...list);
      // A marker of the whole battle or of this turn is not the switch-in memory.
      holder.battleData.erAbilityProvenance.push("oracle:guard:9");
      const params = {
        pokemon: holder,
        opponent: foe,
        move: allMoves[MoveId.TACKLE],
        damage: new NumberHolder(10),
        simulated: false,
      };
      const expected = canApply(original, params);
      expect(canApply(rebuilt, params), JSON.stringify(list)).toBe(expected);
      answers.push(expected);
      holder.battleData.erAbilityProvenance.pop();
    }
    markers.splice(0, markers.length, ...saved);
    expect(answers).toEqual([false, true, false, true, false]);
  });
});
