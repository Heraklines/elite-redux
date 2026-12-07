/*
 * SPDX-FileCopyrightText: 2024-2026 Pagefault Games
 *
 * SPDX-License-Identifier: AGPL-3.0-only
 */

// B02 completion wave 3: why the Defiant family (PostStatStageChangeStatStageChangeAbAttr ctor:0) stays a legacy closure.
// The S2 stat-change context hands the library frame `stat: stats[0]`. StatStageChangePhase dispatches
// PostStatStageChangeAbAttr with `stats: filteredStats`, which is EMPTY when Mist (or Clear Body and friends) cancels every
// drop. The closure `stages < 0` still answers true there (Defiant fires), while stage.just-changed needs `frame.stat` and
// answers false. This file shows both halves: the empty dispatch happens in a real battle and Defiant acts on it, and the
// library spec disagrees with every user's closure on it.
import type { PostStatStageChangeStatStageChangeAbAttr } from "#abilities/ab-attrs";
import { globalScene } from "#app/global-scene";
import {
  asStatChangeCondition,
  compileCondition,
} from "#data/elite-redux/ability-studio/vocabulary/evaluate/conditions";
import { AbilityId } from "#enums/ability-id";
import { ArenaTagSide } from "#enums/arena-tag-side";
import { ArenaTagType } from "#enums/arena-tag-type";
import { MoveId } from "#enums/move-id";
import { SpeciesId } from "#enums/species-id";
import { Stat } from "#enums/stat";
import { freshGame } from "#test/tests/elite-redux/decomp/harness/game";
import { allAttrSites } from "#test/tests/elite-redux/decomp/harness/sites";
import Phaser from "phaser";
import { afterEach, beforeAll, describe, expect, it, vi } from "vitest";

describe("B02 wave 3: Defiant family on a stat drop that Mist cancels completely", () => {
  let phaserGame: Phaser.Game;
  beforeAll(() => {
    phaserGame = new Phaser.Game({ type: Phaser.HEADLESS });
  });
  afterEach(() => {
    vi.restoreAllMocks();
  });

  /** One turn of the foe's Growl on a Defiant holder, with or without Mist on the holder's side. */
  async function growlOnDefiant(mist: boolean) {
    const game = freshGame(phaserGame);
    game.override
      .battleStyle("single")
      .enemySpecies(SpeciesId.MAGIKARP)
      .enemyMoveset(MoveId.GROWL)
      .enemyAbility(AbilityId.BALL_FETCH)
      .enemyHasPassiveAbility(false)
      .hasPassiveAbility(false)
      .startingLevel(50)
      .enemyLevel(50)
      .moveset([MoveId.SPLASH])
      .ability(AbilityId.DEFIANT);
    await game.classicMode.startBattle(SpeciesId.BLISSEY);
    const player = game.field.getPlayerPokemon();
    if (mist) {
      globalScene.arena.addTag(ArenaTagType.MIST, 5, MoveId.MIST, player.id, ArenaTagSide.PLAYER, true);
    }

    const seen: { stats: number[]; stages: number; selfTarget: boolean }[] = [];
    const defiant = allAttrSites().find(site => site.abilityId === AbilityId.DEFIANT && site.attrIndex === 0)!;
    const proto: PostStatStageChangeStatStageChangeAbAttr = Object.getPrototypeOf(defiant.attr);
    const canApply = proto.canApply;
    vi.spyOn(proto, "canApply").mockImplementation(function (this: PostStatStageChangeStatStageChangeAbAttr, params) {
      seen.push({ stats: [...params.stats], stages: params.stages, selfTarget: !!params.selfTarget });
      return canApply.call(this, params);
    });

    game.move.select(MoveId.SPLASH);
    await game.phaseInterceptor.to("TurnInitPhase");
    const atk = player.getStatStage(Stat.ATK);
    vi.restoreAllMocks();
    return { seen, atk };
  }

  it("the engine dispatches the class with no stats and Defiant still raises Attack", async () => {
    // Without Mist: Growl lowers Attack by 1 and Defiant raises it by 2.
    const plain = await growlOnDefiant(false);
    expect(
      plain.seen.map(call => call.stats),
      JSON.stringify(plain.seen),
    ).toContainEqual([Stat.ATK]);
    expect(plain.atk).toBe(1);
    // With Mist: the drop is cancelled, the class is still asked with an empty stat list, and Defiant acts on it.
    const misted = await growlOnDefiant(true);
    expect(
      misted.seen.some(call => call.stats.length === 0 && call.stages < 0 && !call.selfTarget),
      JSON.stringify(misted.seen),
    ).toBe(true);
    expect(misted.atk).toBe(2);
  });

  it("stage.just-changed (lowered) through the stat-change context disagrees with every user's closure on no stats", () => {
    const sites = allAttrSites().filter(site => site.className === "PostStatStageChangeStatStageChangeAbAttr");
    expect(sites).toHaveLength(6);
    const library = asStatChangeCondition(
      compileCondition({ block: "stage.just-changed", params: { direction: "lowered" } }),
    );
    for (const site of sites) {
      // the class keeps its constructor closure in a private field
      const closure: (...args: unknown[]) => boolean = Reflect.get(site.attr, "condition");
      const holder = {} as never;
      // one stat: equal
      expect(library(holder, [Stat.ATK], -1)).toBe(closure(holder, [Stat.ATK], -1));
      // no stat (every drop cancelled): the closure says yes, the library says no
      expect(closure(holder, [], -1), site.abilityName).toBe(true);
      expect(library(holder, [], -1), site.abilityName).toBe(false);
    }
  });
});
