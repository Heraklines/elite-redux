/*
 * SPDX-FileCopyrightText: 2024-2026 Pagefault Games
 *
 * SPDX-License-Identifier: AGPL-3.0-only
 */

import { getDailyRunStarter } from "#data/daily-seed/daily-seed-utils";
import { BattleType } from "#enums/battle-type";
import { Challenges } from "#enums/challenges";
import { DexAttr } from "#enums/dex-attr";
import { PokemonType } from "#enums/pokemon-type";
import { SpeciesId } from "#enums/species-id";
import { TrainerType } from "#enums/trainer-type";
import { UiMode } from "#enums/ui-mode";
import { GameOverPhase } from "#phases/game-over-phase";
import * as RibbonMethods from "#system/ribbons/ribbon-methods";
import type { ModifierSelectUiHandler } from "#ui/handlers/modifier-select-ui-handler";
import type { StarterSelectUiHandler } from "#ui/handlers/starter-select-ui-handler";
import { GameManager } from "#test/framework/game-manager";
import { getPokemonSpecies } from "#utils/pokemon-utils";
import Phaser from "phaser";
import { afterEach, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";

describe("PokeRogue Group 12 UI & cleanup ports", () => {
  let phaserGame: Phaser.Game;
  let game: GameManager;

  beforeAll(() => {
    phaserGame = new Phaser.Game({ type: Phaser.HEADLESS });
  });

  beforeEach(() => {
    game = new GameManager(phaserGame);
  });

  afterEach(() => {
    vi.restoreAllMocks();
  });

  it("shows prevolutions on default formIndex 0 for Silvally, Cherrim, Aegislash, and Palafin (2bdee9cb6)", async () => {
    await game.classicMode.startBattle(SpeciesId.MAGIKARP);
    const handler = game.scene.ui.handlers[UiMode.POKEDEX_PAGE] as unknown as {
      species: ReturnType<typeof getPokemonSpecies>;
      formIndex: number;
      starterId: SpeciesId;
      starterSetup: () => void;
      preEvolutions: { speciesId: SpeciesId }[];
    };

    for (const speciesId of [SpeciesId.SILVALLY, SpeciesId.CHERRIM, SpeciesId.AEGISLASH, SpeciesId.PALAFIN]) {
      const species = getPokemonSpecies(speciesId);
      handler.species = species;
      handler.formIndex = 0;
      handler.starterId = species.getRootSpeciesId();
      handler.starterSetup();
      expect(handler.preEvolutions.length, `Species ${species.name} should list its prevolution`).toBeGreaterThanOrEqual(
        1,
      );
      expect(handler.preEvolutions[0].speciesId).toBe(speciesId);
    }
  });

  it("falls back to unlocked opposite gender in Starter Select when preferred gender is restricted (bd370ec42)", async () => {
    await game.classicMode.startBattle(SpeciesId.MAGIKARP);
    const ssui = game.scene.ui.handlers[UiMode.STARTER_SELECT] as StarterSelectUiHandler;
    const snorunt = getPokemonSpecies(SpeciesId.SNORUNT);
    const dexEntry = game.scene.gameData.dexData[SpeciesId.SNORUNT];
    const origCaught = dexEntry.caughtAttr;
    dexEntry.caughtAttr = BigInt(DexAttr.NON_SHINY | DexAttr.FEMALE | DexAttr.DEFAULT_VARIANT);

    try {
      const prefs = { [SpeciesId.SNORUNT]: { female: false } };
      const sanitized = ssui.initStarterPrefs(snorunt, prefs, true);
      expect(sanitized.female).toBe(true);
    } finally {
      dexEntry.caughtAttr = origCaught;
    }
  });

  it("destroys current and previous trainers in BattleScene.reset() (b47a4b8b7)", async () => {
    game.override.battleType(BattleType.TRAINER).randomTrainer({ trainerType: TrainerType.ACE_TRAINER });
    await game.classicMode.startBattle(SpeciesId.MAGIKARP);

    const trainer = game.scene.currentBattle.trainer!;
    game.scene.lastEnemyTrainer = trainer;
    const destroySpy = vi.spyOn(trainer, "destroy");

    game.scene.reset();

    expect(destroySpy).toHaveBeenCalled();
    expect(game.scene.lastEnemyTrainer).toBeNull();
  });

  it("clears message name text when ModifierSelectUiHandler clears after reward selection (918bc3140)", async () => {
    await game.classicMode.startBattle(SpeciesId.MAGIKARP);
    const modUi = game.scene.ui.handlers[UiMode.MODIFIER_SELECT] as ModifierSelectUiHandler;
    const hideSpy = vi.spyOn(game.scene.ui.getMessageHandler(), "hideNameText");

    modUi.clear();

    expect(hideSpy).toHaveBeenCalled();
  });

  it("allows Daily Run starters without fixed variant to roll shiny (3bf045960)", async () => {
    await game.classicMode.startBattle(SpeciesId.MAGIKARP);
    const addSpy = vi.spyOn(game.scene, "addPlayerPokemon");

    getDailyRunStarter(getPokemonSpecies(SpeciesId.PIKACHU));

    // 6th arg (index 5) is `shiny` — must be `undefined` (roll naturally), NOT forced `false`.
    expect(addSpy).toHaveBeenCalled();
    expect(addSpy.mock.calls[0][5]).toBeUndefined();
  });

  it("awards challenge ribbons using battle validity (POKEMON_IN_BATTLE) instead of base species check (42d0afb8b)", async () => {
    // Mono-Fire challenge: add a Magikarp fused with Charmander (Water/Fire -> valid in battle, invalid by base species!).
    game.challengeMode.addChallenge(Challenges.SINGLE_TYPE, PokemonType.FIRE + 1, 1);
    await game.challengeMode.startBattle(SpeciesId.CHARMANDER);
    const fused = game.scene.addPlayerPokemon(getPokemonSpecies(SpeciesId.MAGIKARP), 10);
    fused.fusionSpecies = getPokemonSpecies(SpeciesId.CHARMANDER);
    fused.fusionFormIndex = 0;
    game.scene.getPlayerParty().push(fused);

    const ribbonSpy = vi.spyOn(RibbonMethods, "awardRibbonsToSpeciesLine").mockImplementation(() => {});
    const phase = new GameOverPhase(true) as unknown as { awardRibbons: () => void };
    phase.awardRibbons();

    expect(ribbonSpy).toHaveBeenCalledWith(SpeciesId.MAGIKARP, expect.any(BigInt));
  });
});
