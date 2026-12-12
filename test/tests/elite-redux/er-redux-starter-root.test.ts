/*
 * SPDX-FileCopyrightText: 2024-2026 Pagefault Games
 *
 * SPDX-License-Identifier: AGPL-3.0-only
 */

// A redux-form mon's run progress (friendship candy, ribbons, innate unlocks, egg moves) belongs to
// its RDX line root, a normal mon's to the vanilla root; stray starterData buckets keep their egg
// moves and black shiny when they fold into the root. Gated behind ER_SCENARIO=1.

import { allSpecies } from "#data/data-lists";
import { bargainSinAvailable, bargainWipeCandy, LUST_CANDY_COST } from "#data/elite-redux/er-bargain-sins";
import { getErStarterDataRootId } from "#data/elite-redux/er-redux-dex-redirect";
import { AbilityId } from "#enums/ability-id";
import { MoveId } from "#enums/move-id";
import { SpeciesId } from "#enums/species-id";
import { GameManager } from "#test/framework/game-manager";
import { getPokemonSpecies } from "#utils/pokemon-utils";
import Phaser from "phaser";
import { beforeAll, beforeEach, describe, expect, it } from "vitest";

const RUN = process.env.ER_SCENARIO === "1";

describe.skipIf(!RUN)("ER redux-form starter-data root", () => {
  let phaserGame: Phaser.Game;
  let game: GameManager;

  beforeAll(() => {
    phaserGame = new Phaser.Game({ type: Phaser.HEADLESS });
  });

  beforeEach(() => {
    game = new GameManager(phaserGame);
    game.override
      .battleStyle("single")
      .enemySpecies(SpeciesId.MAGIKARP)
      .enemyAbility(AbilityId.BALL_FETCH)
      .enemyMoveset(MoveId.SPLASH)
      .moveset([MoveId.SPLASH]);
  });

  const rdxRootId = () => allSpecies.find(sp => sp.speciesId >= 10000 && sp.name === "Spearow Redux")!.speciesId;
  const reduxIndex = () => getPokemonSpecies(SpeciesId.SPEAROW).forms.findIndex(f => f.formKey === "redux");

  async function spearowMon(redux: boolean) {
    await game.classicMode.startBattle(SpeciesId.SNORLAX);
    const mon = game.scene.getPlayerPokemon()!;
    mon.species = getPokemonSpecies(SpeciesId.SPEAROW);
    mon.formIndex = redux ? reduxIndex() : 0;
    const { starterData } = game.scene.gameData;
    for (const id of [SpeciesId.SPEAROW, rdxRootId()]) {
      Object.assign(starterData[id], { friendship: 0, candyCount: 0, classicWinCount: 0, passiveAttr: 0, eggMoves: 0 });
    }
    return mon;
  }

  it("getErStarterDataRootId picks the RDX root only for the redux form", () => {
    const spearow = getPokemonSpecies(SpeciesId.SPEAROW);
    expect(getErStarterDataRootId(spearow, "redux")).toBe(rdxRootId());
    expect(getErStarterDataRootId(spearow, "")).toBe(SpeciesId.SPEAROW);
    expect(getErStarterDataRootId(spearow, null)).toBe(SpeciesId.SPEAROW);
  });

  it("a redux-form Spearow gaining friendship credits the RDX root, not vanilla", async () => {
    const mon = await spearowMon(true);
    mon.addFriendship(10);
    const { starterData } = game.scene.gameData;
    expect(starterData[rdxRootId()].friendship).toBeGreaterThan(0);
    expect(starterData[SpeciesId.SPEAROW].friendship).toBe(0);
  });

  it("a redux-form Doublade gaining friendship credits the Honedge Redux root, not Honedge", async () => {
    await game.classicMode.startBattle(SpeciesId.SNORLAX);
    const mon = game.scene.getPlayerPokemon()!;
    mon.species = getPokemonSpecies(SpeciesId.DOUBLADE);
    mon.formIndex = getPokemonSpecies(SpeciesId.DOUBLADE).forms.findIndex(f => f.formKey === "redux");
    const honedgeRedux = allSpecies.find(sp => sp.speciesId >= 10000 && sp.name === "Honedge Redux")!.speciesId;
    const { starterData } = game.scene.gameData;
    for (const id of [SpeciesId.HONEDGE, honedgeRedux]) {
      Object.assign(starterData[id], { friendship: 0, candyCount: 0 });
    }
    mon.addFriendship(10);
    expect(starterData[honedgeRedux].friendship).toBeGreaterThan(0);
    expect(starterData[SpeciesId.HONEDGE].friendship).toBe(0);
  });

  it("a normal Spearow gaining friendship still credits vanilla", async () => {
    const mon = await spearowMon(false);
    mon.addFriendship(10);
    const { starterData } = game.scene.gameData;
    expect(starterData[SpeciesId.SPEAROW].friendship).toBeGreaterThan(0);
    expect(starterData[rdxRootId()].friendship).toBe(0);
  });

  it("a redux-form ribbon credits the RDX root; without the form key it credits vanilla", async () => {
    await spearowMon(true);
    const { gameData } = game.scene;
    const spearow = getPokemonSpecies(SpeciesId.SPEAROW);
    expect(gameData.incrementRibbonCount(spearow, true, "redux")).toBe(1);
    expect(gameData.starterData[rdxRootId()].classicWinCount).toBe(1);
    expect(gameData.starterData[SpeciesId.SPEAROW].classicWinCount).toBe(0);
    expect(gameData.incrementRibbonCount(spearow, true)).toBe(1);
    expect(gameData.starterData[SpeciesId.SPEAROW].classicWinCount).toBe(1);
  });

  it("a redux-form mon reads its innate unlocks from the RDX root", async () => {
    const mon = await spearowMon(true);
    const { starterData } = game.scene.gameData;
    starterData[rdxRootId()].passiveAttr = 0b11;
    expect(mon.innateSlotPassiveAttr(0)).toBe(0b11);
    expect(mon.innateUnlockOwner(0).starterRootId).toBe(rdxRootId());
    mon.formIndex = 0;
    expect(mon.innateSlotPassiveAttr(0)).toBe(0);
  });

  it("a redux-form Doublade with candy on the Honedge Redux root is Lust-eligible and the wipe zeroes only that root", async () => {
    await game.classicMode.startBattle(SpeciesId.SNORLAX);
    const mon = game.scene.getPlayerPokemon()!;
    mon.species = getPokemonSpecies(SpeciesId.DOUBLADE);
    mon.formIndex = getPokemonSpecies(SpeciesId.DOUBLADE).forms.findIndex(f => f.formKey === "redux");
    const honedgeRedux = allSpecies.find(sp => sp.speciesId >= 10000 && sp.name === "Honedge Redux")!.speciesId;
    const { starterData } = game.scene.gameData;
    starterData[SpeciesId.HONEDGE].candyCount = 0;
    starterData[honedgeRedux].candyCount = LUST_CANDY_COST;
    expect(bargainSinAvailable("lust")).toBe(true);
    bargainWipeCandy(mon);
    expect(starterData[honedgeRedux].candyCount).toBe(0);
    starterData[SpeciesId.HONEDGE].candyCount = 7;
    bargainWipeCandy(mon);
    expect(starterData[SpeciesId.HONEDGE].candyCount).toBe(7);
  });

  it("catching a redux Spearow updates the RDX dex IVs, not vanilla", async () => {
    const mon = await spearowMon(true);
    const { gameData } = game.scene;
    const ivs = [31, 31, 31, 31, 31, 31];
    gameData.dexData[SpeciesId.SPEAROW].ivs = [0, 0, 0, 0, 0, 0];
    gameData.dexData[rdxRootId()].ivs = [0, 0, 0, 0, 0, 0];
    mon.ivs = ivs;
    gameData.updateSpeciesDexIvs(getErStarterDataRootId(mon.species, mon.getFormKey(), true), mon.ivs);
    expect(gameData.dexData[rdxRootId()].ivs).toEqual(ivs);
    expect(gameData.dexData[SpeciesId.SPEAROW].ivs).toEqual([0, 0, 0, 0, 0, 0]);
  });

  it("folding a stray starterData bucket into its root keeps egg moves and black shiny", async () => {
    await game.runToTitle();
    const { gameData } = game.scene;
    gameData.starterData[SpeciesId.PICHU].eggMoves = 0b1;
    gameData.starterData[SpeciesId.PICHU].erBlackShiny = false;
    gameData.starterData[SpeciesId.PIKACHU] = {
      ...gameData.starterData[SpeciesId.PICHU],
      eggMoves: 0b110,
      erBlackShiny: true,
    };

    (gameData as unknown as { consolidateStarterDataToRoots(): void }).consolidateStarterDataToRoots();

    expect(gameData.starterData[SpeciesId.PIKACHU]).toBeUndefined();
    expect(gameData.starterData[SpeciesId.PICHU].eggMoves).toBe(0b111);
    expect(gameData.starterData[SpeciesId.PICHU].erBlackShiny).toBe(true);
  });
});
