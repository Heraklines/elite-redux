/*
 * SPDX-FileCopyrightText: 2024-2026 Pagefault Games
 * SPDX-License-Identifier: AGPL-3.0-only
 */

// Discord report: in Fun Mode Debug, egg moves show as unlocked on the starter screen
// but "can't be used". They could be swapped in and used in battle; they were just
// appended after 80+ legal moves in the picker, so players didn't find them. The picker
// is now alphabetical. These tests
// drive the real starter-select handler and run start with an account that owns NO egg
// moves (Debug overlays them).

import { getGameMode } from "#app/game-mode";
import { speciesEggMoves } from "#balance/moves/egg-moves";
import { allMoves } from "#data/data-lists";
import { DEFAULT_FUN_MODE_CONFIG, setFunModeConfig } from "#data/elite-redux/er-fun-mode";
import { DexAttr } from "#enums/dex-attr";
import { GameModes } from "#enums/game-modes";
import { MoveId } from "#enums/move-id";
import { SpeciesId } from "#enums/species-id";
import { UiMode } from "#enums/ui-mode";
import { getLuckString, getPartyLuckValue } from "#modifiers/modifier-type";
import { SelectStarterPhase } from "#phases/select-starter-phase";
import { GameManager } from "#test/framework/game-manager";
import { generateStarters } from "#test/utils/game-manager-utils";
import type { StarterSelectUiHandler } from "#ui/starter-select-ui-handler";
import { getPokemonSpecies } from "#utils/pokemon-utils";
import Phaser from "phaser";
import { afterAll, afterEach, beforeAll, describe, expect, it } from "vitest";

const CAUGHT = DexAttr.NON_SHINY | DexAttr.MALE | DexAttr.DEFAULT_VARIANT | DexAttr.DEFAULT_FORM;

type HandlerInternals = {
  lastSpecies: ReturnType<typeof getPokemonSpecies>;
  speciesStarterDexEntry: { caughtAttr: bigint; seenAttr: bigint };
  starterMoveset: number[] | null;
  dexAttrCursor: bigint;
  abilityCursor: number;
  natureCursor: number;
  teraCursor: number;
  starters: { moveset?: number[] }[];
  setSpeciesDetails(species: unknown, options?: object, save?: boolean): void;
  addToParty(
    species: unknown,
    dexAttr: bigint,
    abilityIndex: number,
    nature: number,
    moveset: number[],
    teraType: number,
  ): boolean;
  switchMoveHandler(targetIndex: number, newMove: number, previousMove: number): void;
  selectedStageLegalMovePool(rootId?: number): number[];
};

describe("Fun Debug starter egg moves (Discord report)", () => {
  let phaserGame: Phaser.Game;

  beforeAll(() => {
    phaserGame = new Phaser.Game({ type: Phaser.HEADLESS });
  });
  afterAll(() => {
    phaserGame.destroy(true);
  });
  afterEach(() => {
    setFunModeConfig({ ...DEFAULT_FUN_MODE_CONFIG });
  });

  it("an egg move the account doesn't own can be swapped in and reaches the party in Debug", () => {
    const game = new GameManager(phaserGame);
    const SEEL = SpeciesId.SEEL;
    const egg = MoveId.STEAM_ERUPTION;
    expect(speciesEggMoves[SEEL]).toContain(egg);

    const dex = game.scene.gameData.dexData[SEEL];
    const starterData = game.scene.gameData.starterData[SEEL];
    dex.caughtAttr = CAUGHT;
    dex.seenAttr = CAUGHT;
    starterData.abilityAttr = 1;
    starterData.eggMoves = 0; // the real account owns none; Debug must overlay them
    starterData.moveset = null;

    game.scene.gameMode = getGameMode(GameModes.FUN);
    setFunModeConfig({ ...DEFAULT_FUN_MODE_CONFIG, debugMode: true });

    const registered = game.scene.ui.handlers[UiMode.STARTER_SELECT] as StarterSelectUiHandler;
    const handler = new (registered.constructor as new () => StarterSelectUiHandler)();
    handler.setup();
    handler.show([() => {}]);
    try {
      const species = getPokemonSpecies(SEEL);
      const h = handler as unknown as HandlerInternals;
      h.lastSpecies = species;
      h.speciesStarterDexEntry = dex;
      h.setSpeciesDetails(species, {}, false);

      // The picker lists every legal move alphabetically, egg moves included, instead of
      // appending the egg moves after 80+ other moves (Steam Eruption used to be last).
      const pool = h.selectedStageLegalMovePool(SEEL);
      const names = pool.map(m => allMoves[m].name);
      expect(names, "picker is alphabetical").toEqual([...names].sort((a, b) => a.localeCompare(b)));
      for (const em of speciesEggMoves[SEEL]) {
        expect(pool, `picker offers egg move ${allMoves[em].name}`).toContain(em);
      }
      expect(new Set(pool).size, "no duplicates").toBe(pool.length);

      const initial = h.starterMoveset?.slice() ?? [];
      expect(initial.length).toBeGreaterThan(0);
      expect(
        h.addToParty(species, h.dexAttrCursor, h.abilityCursor, h.natureCursor, initial.slice(), h.teraCursor),
      ).toBe(true);

      h.switchMoveHandler(0, egg, initial[0]);

      expect(h.starterMoveset, "detail panel keeps the egg move").toContain(egg);
      expect(h.starters[0].moveset, "party starter keeps the egg move").toContain(egg);
    } finally {
      // show() starts looping sprite timers; leaving them running crashes later tests in this worker.
      handler.clear();
    }
  });

  it("a Debug starter fielded with an unowned egg move keeps it in battle and can use it", async () => {
    const game = new GameManager(phaserGame);
    game.override.battleStyle("single").enemyMoveset(MoveId.CELEBRATE).startingWave(2);
    const SEEL = SpeciesId.SEEL;
    const egg = MoveId.STEAM_ERUPTION;
    game.scene.gameData.starterData[SEEL].eggMoves = 0;

    await game.runToTitle();
    game.onNextPrompt("TitlePhase", UiMode.TITLE, () => {
      game.scene.gameMode = getGameMode(GameModes.FUN);
      setFunModeConfig({ ...DEFAULT_FUN_MODE_CONFIG, debugMode: true });
      const starters = generateStarters(game.scene, [SEEL]);
      const moveset = [...(starters[0].moveset ?? [])];
      moveset[0] = egg;
      starters[0].moveset = moveset as (typeof starters)[0]["moveset"];
      game.scene.phaseManager.pushNew("EncounterPhase", false);
      new SelectStarterPhase().initBattleFromCurrentPhase(starters);
    });
    await game.phaseInterceptor.to("CommandPhase");

    const seel = game.scene.getPlayerPokemon()!;
    expect(
      seel.getMoveset().map(m => m.moveId),
      "fielded moveset keeps the egg move",
    ).toContain(egg);
    const slot = seel.getMoveset().findIndex(m => m.moveId === egg);
    expect(seel.trySelectMove(slot)[0], "the egg move is usable").toBe(true);
  });

  it("a saved moveset with egg moves the account doesn't own keeps a full legal moveset (no empty slots)", async () => {
    // Reported on mobile: Psyduck started with only Bubble Beam and three empty slots after
    // egg moves had been equipped. Starters begin with no moves; an illegal saved moveset used
    // to be rejected whole, leaving just the damaging-move guard's single move.
    const game = new GameManager(phaserGame);
    game.override.battleStyle("single").enemyMoveset(MoveId.CELEBRATE).startingWave(2);
    const PSYDUCK = SpeciesId.PSYDUCK;
    game.scene.gameData.starterData[PSYDUCK].eggMoves = 0; // the account owns none of them

    await game.runToTitle();
    game.onNextPrompt("TitlePhase", UiMode.TITLE, () => {
      game.scene.gameMode = getGameMode(GameModes.CLASSIC);
      const starters = generateStarters(game.scene, [PSYDUCK]);
      const moveset = [...speciesEggMoves[PSYDUCK]];
      starters[0].moveset = moveset as (typeof starters)[0]["moveset"];
      game.scene.phaseManager.pushNew("EncounterPhase", false);
      new SelectStarterPhase().initBattleFromCurrentPhase(starters);
    });
    await game.phaseInterceptor.to("CommandPhase");

    const ids = game.scene.getPlayerPokemon()!.getMoveset().map(m => m.moveId);
    expect(ids, "four moves, no empty slots").toHaveLength(4);
    for (const egg of speciesEggMoves[PSYDUCK]) {
      expect(ids, "unowned egg moves are dropped").not.toContain(egg);
    }
  });

  it.each([0, 1, 2])("a shiny picked in Debug counts for luck at its tier (variant %i) without a real catch", async variant => {
    // Reported alongside the egg moves: Debug shows every shiny as unlocked, but luck read the
    // account's real catches, so a picked shiny stayed at luck 0 (rank D).
    const game = new GameManager(phaserGame);
    game.override.battleStyle("single").enemyMoveset(MoveId.CELEBRATE).startingWave(2);
    const PSYDUCK = SpeciesId.PSYDUCK;
    game.scene.gameData.dexData[PSYDUCK].caughtAttr = CAUGHT; // no shiny caught on the real save
    game.scene.gameData.starterData[PSYDUCK].erBlackShiny = false;

    await game.runToTitle();
    game.onNextPrompt("TitlePhase", UiMode.TITLE, () => {
      game.scene.gameMode = getGameMode(GameModes.FUN);
      setFunModeConfig({ ...DEFAULT_FUN_MODE_CONFIG, debugMode: true });
      const starters = generateStarters(game.scene, [PSYDUCK]);
      starters[0].shiny = true;
      starters[0].variant = variant as 0 | 1 | 2;
      game.scene.phaseManager.pushNew("EncounterPhase", false);
      new SelectStarterPhase().initBattleFromCurrentPhase(starters);
    });
    await game.phaseInterceptor.to("CommandPhase");

    expect(game.scene.getPlayerPokemon()!.getLuck()).toBe(variant + 1);
    const party = getPartyLuckValue(game.scene.getPlayerParty());
    expect(getLuckString(party)).not.toBe("D");
    expect(game.scene.gameData.dexData[PSYDUCK].caughtAttr & DexAttr.SHINY, "real save unchanged").toBe(0n);
  });
});
