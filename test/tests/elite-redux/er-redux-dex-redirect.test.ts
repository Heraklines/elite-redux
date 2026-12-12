/*
 * SPDX-FileCopyrightText: 2024-2026 Pagefault Games
 *
 * SPDX-License-Identifier: AGPL-3.0-only
 */

// =============================================================================
// Redux dex redirect (#410): catching a vanilla mon wearing the REDUX form
// must register the RDX custom species ("Spearow Redux"), NOT stamp the
// vanilla species' gen slot (the live "Spearow Redux replaced gen 1 Spearow"
// hijack). Already-hijacked saves are migrated on load: the redux unlock moves
// to the RDX entry, the vanilla slot reverts, candies follow when redux was
// the only caught form. Gated behind ER_SCENARIO=1.
// =============================================================================

import { speciesEggMoves } from "#balance/moves/egg-moves";
import { getStarterValueFriendshipCap, speciesStarterCosts } from "#balance/starters";
import { allSpecies } from "#data/data-lists";
import {
  getErReduxCounterpartId,
  getErStarterLuckAttr,
  migrateErReduxDexHijack,
  migrateErReduxStrandedProgress,
} from "#data/elite-redux/er-redux-dex-redirect";
import { AbilityId } from "#enums/ability-id";
import { DexAttr } from "#enums/dex-attr";
import { MoveId } from "#enums/move-id";
import { SpeciesId } from "#enums/species-id";
import { UiMode } from "#enums/ui-mode";
import { GameManager } from "#test/framework/game-manager";
import type { StarterSelectUiHandler } from "#ui/starter-select-ui-handler";
import { getPokemonSpecies } from "#utils/pokemon-utils";
import Phaser from "phaser";
import { beforeAll, beforeEach, describe, expect, it, vi } from "vitest";

const RUN = process.env.ER_SCENARIO === "1";

describe.skipIf(!RUN)("ER redux-form dex redirect (#410)", () => {
  let phaserGame: Phaser.Game;
  let game: GameManager;

  beforeAll(() => {
    phaserGame = new Phaser.Game({ type: Phaser.HEADLESS });
  });

  beforeEach(() => {
    game = new GameManager(phaserGame);
  });

  const spearowReduxId = () => allSpecies.find(sp => sp.speciesId >= 10000 && sp.name === "Spearow Redux")!.speciesId;
  const spearowReduxFormIndex = () => getPokemonSpecies(SpeciesId.SPEAROW).forms.findIndex(f => f.formKey === "redux");

  it("maps vanilla+redux-form to the RDX counterpart, and nothing else", () => {
    expect(spearowReduxFormIndex()).toBeGreaterThan(0);
    expect(getErReduxCounterpartId(SpeciesId.SPEAROW, "redux")).toBe(spearowReduxId());
    // The vanilla DEFAULT form and species without a redux line never redirect.
    expect(getErReduxCounterpartId(SpeciesId.SPEAROW, "")).toBeUndefined();
    expect(getErReduxCounterpartId(SpeciesId.MEW, "redux")).toBeUndefined();
  });

  it("starter Luck for a redux form reads the RDX entry, not the vanilla species' shiny", () => {
    const customId = spearowReduxId();
    const vanillaShiny = DexAttr.NON_SHINY | DexAttr.SHINY | DexAttr.VARIANT_3 | DexAttr.DEFAULT_FORM;
    const dexData = { [customId]: { caughtAttr: DexAttr.NON_SHINY | DexAttr.DEFAULT_FORM } };
    // Base form keeps the vanilla luck; the redux form has no shiny of its own.
    expect(getErStarterLuckAttr(SpeciesId.SPEAROW, "", vanillaShiny, dexData)).toBe(vanillaShiny);
    expect(
      game.scene.gameData.getDexAttrLuck(getErStarterLuckAttr(SpeciesId.SPEAROW, "redux", vanillaShiny, dexData)),
    ).toBe(0);
  });

  it("catching a redux-form Spearow registers Spearow Redux, NOT vanilla Spearow", async () => {
    game.override
      .battleStyle("single")
      .enemySpecies(SpeciesId.MAGIKARP)
      .enemyAbility(AbilityId.BALL_FETCH)
      .enemyMoveset(MoveId.SPLASH)
      .moveset([MoveId.SPLASH]);
    await game.classicMode.startBattle(SpeciesId.SNORLAX);
    const gameData = game.scene.gameData;
    const customId = spearowReduxId();
    gameData.dexData[SpeciesId.SPEAROW].caughtAttr = 0n;
    gameData.dexData[customId].caughtAttr = 0n;

    // Retarget the live battle mon to a redux-form Spearow (constructing or
    // starter-loading a fresh Spearow hangs headless on its asset chain).
    const mon = game.scene.getPlayerPokemon()!;
    mon.species = getPokemonSpecies(SpeciesId.SPEAROW);
    mon.formIndex = spearowReduxFormIndex();
    await gameData.setPokemonCaught(mon, true, false, false);

    expect(gameData.dexData[customId].caughtAttr).not.toBe(0n);
    expect(gameData.dexData[customId].caughtAttr & DexAttr.DEFAULT_FORM).toBe(DexAttr.DEFAULT_FORM);
    expect(gameData.dexData[SpeciesId.SPEAROW].caughtAttr).toBe(0n);
  });

  it("migrates an already-hijacked save: redux-only vanilla entry reverts, RDX entry + candies take over", () => {
    const gameData = game.scene.gameData;
    const customId = spearowReduxId();
    const reduxBit = DexAttr.DEFAULT_FORM << BigInt(spearowReduxFormIndex());

    // Hijacked state: ONLY the redux form caught on vanilla Spearow, red shiny.
    gameData.dexData[SpeciesId.SPEAROW].caughtAttr = DexAttr.MALE | DexAttr.SHINY | DexAttr.VARIANT_3 | reduxBit;
    gameData.dexData[SpeciesId.SPEAROW].seenAttr = gameData.dexData[SpeciesId.SPEAROW].caughtAttr;
    gameData.dexData[customId].caughtAttr = 0n;
    gameData.starterData[SpeciesId.SPEAROW].candyCount = 9;
    gameData.starterData[customId].candyCount = 0;
    gameData.starterData[SpeciesId.SPEAROW].abilityAttr = 0b110;
    gameData.starterData[customId].abilityAttr = 0b1;

    migrateErReduxDexHijack(gameData);

    // The RDX entry absorbed the red shiny + candies...
    const dest = gameData.dexData[customId];
    expect(dest.caughtAttr & DexAttr.SHINY).toBe(DexAttr.SHINY);
    expect(dest.caughtAttr & DexAttr.VARIANT_3).toBe(DexAttr.VARIANT_3);
    expect(gameData.starterData[customId].candyCount).toBe(9);
    // ...and the vanilla gen slot reverted to uncaught.
    expect(gameData.dexData[SpeciesId.SPEAROW].caughtAttr).toBe(0n);
    expect(gameData.starterData[SpeciesId.SPEAROW].candyCount).toBe(0);
    // Ability unlocks earned on redux move too, so a later vanilla Spearow does not start unlocked.
    expect(gameData.starterData[customId].abilityAttr).toBe(0b111);
    expect(gameData.starterData[SpeciesId.SPEAROW].abilityAttr).toBe(0);

    // Re-running is a no-op (keyed on the removed redux bit): every touched entry is unchanged.
    const snapshot = () =>
      JSON.stringify(
        [SpeciesId.SPEAROW, customId].map(id => [gameData.dexData[id], gameData.starterData[id]]),
        (_k, v) => (typeof v === "bigint" ? v.toString() : v),
      );
    const before = snapshot();
    migrateErReduxDexHijack(gameData);
    expect(snapshot()).toBe(before);
  });

  it("a redux-only NON-root stage (Clawitzer) reverts its vanilla slot without draining its line root's starter data", () => {
    const gameData = game.scene.gameData;
    const customId = getErReduxCounterpartId(SpeciesId.CLAWITZER, "redux")!;
    const reduxBit =
      DexAttr.DEFAULT_FORM
      << BigInt(getPokemonSpecies(SpeciesId.CLAWITZER).forms.findIndex(f => f.formKey === "redux"));
    gameData.dexData[SpeciesId.CLAWITZER].caughtAttr =
      DexAttr.MALE | DexAttr.NON_SHINY | DexAttr.DEFAULT_VARIANT | reduxBit;
    gameData.dexData[customId].caughtAttr = 0n;
    gameData.starterData[SpeciesId.CLAUNCHER].candyCount = 7;

    migrateErReduxDexHijack(gameData);

    expect(gameData.dexData[customId].caughtAttr & DexAttr.DEFAULT_FORM).toBe(DexAttr.DEFAULT_FORM);
    expect(gameData.dexData[SpeciesId.CLAWITZER].caughtAttr).toBe(0n);
    expect(gameData.starterData[SpeciesId.CLAUNCHER].candyCount).toBe(7);
  });

  it("a save that caught BOTH forms keeps the vanilla slot and only sheds the redux bit", () => {
    const gameData = game.scene.gameData;
    const customId = spearowReduxId();
    const reduxBit = DexAttr.DEFAULT_FORM << BigInt(spearowReduxFormIndex());

    gameData.dexData[SpeciesId.SPEAROW].caughtAttr =
      DexAttr.MALE | DexAttr.NON_SHINY | DexAttr.DEFAULT_VARIANT | DexAttr.DEFAULT_FORM | reduxBit;
    gameData.dexData[customId].caughtAttr = 0n;
    gameData.starterData[SpeciesId.SPEAROW].candyCount = 5;
    gameData.starterData[customId].candyCount = 0;

    migrateErReduxDexHijack(gameData);

    // Vanilla keeps its genuine catch (default form), candies stay put.
    const vanilla = gameData.dexData[SpeciesId.SPEAROW];
    expect(vanilla.caughtAttr & DexAttr.DEFAULT_FORM).toBe(DexAttr.DEFAULT_FORM);
    expect(vanilla.caughtAttr & reduxBit).toBe(0n);
    expect(gameData.starterData[SpeciesId.SPEAROW].candyCount).toBe(5);
    // The RDX entry still gains the unlock.
    expect(gameData.dexData[customId].caughtAttr).not.toBe(0n);
  });
  // Tester report: a black shiny Sawk Redux from the live game vanished from starter select after
  // import. The migration moves it onto the RDX entry, and the starter grid keeps all 10xxx Redux
  // entries directly in the RDX tab/grid (gated only by the standard Caught/Uncaught filter).
  it("a migrated redux-only black shiny shows up in starter select alongside all 10xxx Redux starters", async () => {
    await game.runToTitle();
    const gameData = game.scene.gameData;
    const sawkReduxId = allSpecies.find(sp => sp.speciesId >= 10000 && sp.name === "Sawk Redux")!.speciesId;
    const chimcharReduxId = allSpecies.find(sp => sp.speciesId >= 10000 && sp.name === "Chimchar Redux")!.speciesId;
    const reduxBit =
      DexAttr.DEFAULT_FORM << BigInt(getPokemonSpecies(SpeciesId.SAWK).forms.findIndex(f => f.formKey === "redux"));
    gameData.dexData[SpeciesId.SAWK].caughtAttr = DexAttr.MALE | DexAttr.SHINY | DexAttr.DEFAULT_VARIANT | reduxBit;
    gameData.dexData[sawkReduxId].caughtAttr = 0n;
    gameData.dexData[chimcharReduxId].caughtAttr = 0n;
    gameData.starterData[SpeciesId.SAWK].erBlackShiny = true;
    gameData.starterData[SpeciesId.SAWK].abilityAttr = 1;

    migrateErReduxDexHijack(gameData);
    expect(gameData.starterData[sawkReduxId].erBlackShiny).toBe(true);

    const handler = game.scene.ui.handlers[UiMode.STARTER_SELECT] as StarterSelectUiHandler;
    expect(handler.show([() => {}])).toBe(true);
    const internals = handler as unknown as {
      allSpecies: { speciesId: number }[];
      filteredStarterContainers: { species: { speciesId: number } }[];
    };
    const inGrid = new Set(internals.allSpecies.map(sp => sp.speciesId));
    const shown = new Set(internals.filteredStarterContainers.map(c => c.species.speciesId));
    expect(inGrid.has(sawkReduxId), "Sawk Redux stays in starter grid").toBe(true);
    expect(inGrid.has(chimcharReduxId), "Chimchar Redux stays in starter grid").toBe(true);
    expect(shown.has(sawkReduxId), "caught Sawk Redux tile appears").toBe(true);
  }, 60000);

  it("reopening starter select puts unseen tiles back to a silhouette after their tint was cleared (Sandbox)", async () => {
    await game.runToTitle();
    const handler = game.scene.ui.handlers[UiMode.STARTER_SELECT] as StarterSelectUiHandler;
    expect(handler.show([() => {}])).toBe(true);
    const internals = handler as unknown as {
      starterContainers: { species: { speciesId: number }; icon: Phaser.GameObjects.Sprite }[];
    };
    const gameData = game.scene.gameData;
    const unseen = internals.starterContainers.find(
      c => !gameData.dexData[c.species.speciesId]?.seenAttr && !gameData.dexData[c.species.speciesId]?.caughtAttr,
    )!;
    expect(unseen, "the test save has an unseen starter").toBeDefined();
    unseen.icon.clearTint(); // what a Sandbox visit leaves behind
    const setTint = vi.spyOn(unseen.icon, "setTint");
    handler.clear();
    expect(handler.show([() => {}])).toBe(true);
    expect(setTint, "unseen tile is set back to a silhouette").toHaveBeenCalledWith(0);
  }, 60000);

  it("every vanilla species with a redux form maps to its RDX species, even when the custom name differs", () => {
    const unmapped = allSpecies
      .filter(sp => sp.speciesId < 10000 && sp.forms?.some(f => f.formKey === "redux"))
      .filter(sp => getErReduxCounterpartId(sp.speciesId, "redux") === undefined)
      .map(sp => sp.name);
    expect(unmapped).toEqual([]);
    // Clawitzer Redux is named "Clawtificer" in Elite Redux.
    expect(getErReduxCounterpartId(SpeciesId.CLAWITZER, "redux")).toBe(10689);
  });

  it("seeing a redux-form Spearow marks Spearow Redux seen, NOT vanilla Spearow", async () => {
    game.override
      .battleStyle("single")
      .enemySpecies(SpeciesId.MAGIKARP)
      .enemyAbility(AbilityId.BALL_FETCH)
      .enemyMoveset(MoveId.SPLASH)
      .moveset([MoveId.SPLASH]);
    await game.classicMode.startBattle(SpeciesId.SNORLAX);
    const gameData = game.scene.gameData;
    const customId = spearowReduxId();
    gameData.dexData[SpeciesId.SPEAROW].seenAttr = 0n;
    gameData.dexData[customId].seenAttr = 0n;

    const mon = game.scene.getPlayerPokemon()!;
    mon.species = getPokemonSpecies(SpeciesId.SPEAROW);
    mon.formIndex = spearowReduxFormIndex();
    const customCount = gameData.dexData[customId].seenCount;
    const vanillaCount = gameData.dexData[SpeciesId.SPEAROW].seenCount;
    const totalSeen = gameData.gameStats.pokemonSeen;
    gameData.setPokemonSeen(mon, true);

    expect(gameData.dexData[customId].seenAttr & DexAttr.DEFAULT_FORM).toBe(DexAttr.DEFAULT_FORM);
    expect(gameData.dexData[SpeciesId.SPEAROW].seenAttr).toBe(0n);
    expect(gameData.dexData[customId].seenCount).toBe(customCount + 1);
    expect(gameData.dexData[SpeciesId.SPEAROW].seenCount).toBe(vanillaCount);
    expect(gameData.gameStats.pokemonSeen).toBe(totalSeen + 1);
  });

  it("repair: a migrated redux-only save gets its purchases, progress and seen bits back on the RDX line, once", () => {
    const gameData = game.scene.gameData;
    gameData.erReduxRepairDone = false;
    const customId = spearowReduxId();
    const reduxBit = DexAttr.DEFAULT_FORM << BigInt(spearowReduxFormIndex());
    const vanilla = gameData.starterData[SpeciesId.SPEAROW];
    const rdx = gameData.starterData[customId];
    // State the first migration left behind: vanilla uncaught, purchases still on it, redux seen bit stale.
    gameData.dexData[SpeciesId.SPEAROW].caughtAttr = 0n;
    gameData.dexData[SpeciesId.SPEAROW].seenAttr =
      DexAttr.MALE | DexAttr.NON_SHINY | DexAttr.DEFAULT_VARIANT | reduxBit;
    gameData.dexData[customId].seenAttr = 0n;
    const cap = getStarterValueFriendshipCap(speciesStarterCosts[customId]);
    Object.assign(vanilla, {
      passiveAttr: 0b11,
      abilityAttr: 0b100,
      valueReduction: 2,
      eggMoves: 0b1101,
      classicWinCount: 3,
      candyCount: 4,
      friendship: cap - 5,
    });
    vanilla.erShinyLab = { t: 2 };
    Object.assign(rdx, {
      passiveAttr: 0,
      abilityAttr: 0b1,
      valueReduction: 1,
      eggMoves: 0,
      classicWinCount: 1,
      candyCount: 10,
      friendship: 15,
    });
    delete rdx.erShinyLab;

    migrateErReduxStrandedProgress(gameData);

    expect(gameData.erReduxRepairDone).toBe(true);
    expect(rdx.passiveAttr).toBe(0b11);
    expect(rdx.abilityAttr).toBe(0b101);
    expect(rdx.valueReduction).toBe(2);
    // Counts add up; a full candy bar becomes a candy.
    expect(rdx.classicWinCount).toBe(4);
    expect(rdx.candyCount).toBe(15);
    expect(rdx.friendship).toBe(10);
    expect((rdx.erShinyLab as { t?: number } | undefined)?.t).toBe(2);
    // A bought egg move lands on the same move in the RDX list; one the RDX list lacks stays bought on vanilla.
    // Spearow's list is [731, 887, 14, 843]; Spearow Redux's is [14, 389, 441, 444]: only move 14 (index 2 -> 0) is shared.
    expect(speciesEggMoves[SpeciesId.SPEAROW]).toEqual([731, 887, 14, 843]);
    expect((speciesEggMoves as Record<number, number[]>)[customId]).toEqual([14, 389, 441, 444]);
    expect(rdx.eggMoves).toBe(0b1);
    expect(vanilla.eggMoves).toBe(0b1001);
    // Seen only as redux: RDX is seen, the vanilla tile goes fully dark.
    expect(gameData.dexData[customId].seenAttr & DexAttr.DEFAULT_FORM).toBe(DexAttr.DEFAULT_FORM);
    expect(gameData.dexData[SpeciesId.SPEAROW].seenAttr).toBe(0n);
    expect([
      vanilla.passiveAttr,
      vanilla.abilityAttr,
      vanilla.valueReduction,
      vanilla.classicWinCount,
      vanilla.candyCount,
      vanilla.friendship,
      vanilla.erShinyLab,
    ]).toEqual([0, 0, 0, 0, 0, 0, undefined]);

    // New progress written to vanilla afterwards is never drained again (the repair is one-time).
    vanilla.friendship = 20;
    vanilla.classicWinCount = 1;
    const snapshot = JSON.stringify([rdx, vanilla]);
    migrateErReduxStrandedProgress(gameData);
    expect(JSON.stringify([rdx, vanilla])).toBe(snapshot);
  });

  it("repair leaves a CAUGHT vanilla starter's purchases alone", () => {
    const gameData = game.scene.gameData;
    gameData.erReduxRepairDone = false;
    const customId = spearowReduxId();
    gameData.dexData[SpeciesId.SPEAROW].caughtAttr =
      DexAttr.MALE | DexAttr.NON_SHINY | DexAttr.DEFAULT_VARIANT | DexAttr.DEFAULT_FORM;
    gameData.starterData[SpeciesId.SPEAROW].passiveAttr = 0b11;
    gameData.starterData[customId].passiveAttr = 0;

    migrateErReduxStrandedProgress(gameData);

    expect(gameData.starterData[SpeciesId.SPEAROW].passiveAttr).toBe(0b11);
    expect(gameData.starterData[customId].passiveAttr).toBe(0);
  });
});
