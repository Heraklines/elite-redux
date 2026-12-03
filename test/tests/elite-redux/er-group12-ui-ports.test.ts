/*
 * SPDX-FileCopyrightText: 2024-2026 Pagefault Games
 *
 * SPDX-License-Identifier: AGPL-3.0-only
 */

import { DexAttr } from "#enums/dex-attr";
import { SpeciesId } from "#enums/species-id";
import { UiMode } from "#enums/ui-mode";
import type { PokedexPageUiHandler } from "#ui/handlers/pokedex-page-ui-handler";
import type { StarterSelectUiHandler } from "#ui/handlers/starter-select-ui-handler";
import { GameManager } from "#test/framework/game-manager";
import { getPokemonSpecies } from "#utils/pokemon-utils";
import Phaser from "phaser";
import { beforeAll, beforeEach, describe, expect, it } from "vitest";

describe("PokeRogue Group 12 UI ports (Pokedex prevolutions + Starter Select gender fallback)", () => {
  let phaserGame: Phaser.Game;
  let game: GameManager;

  beforeAll(() => {
    phaserGame = new Phaser.Game({ type: Phaser.HEADLESS });
  });

  beforeEach(() => {
    game = new GameManager(phaserGame);
  });

  it("shows prevolutions on default formIndex 0 for Silvally, Cherrim, Aegislash, and Palafin (2bdee9cb6)", async () => {
    await game.classicMode.startBattle(SpeciesId.MAGIKARP);
    const handler = game.scene.ui.handlers[UiMode.POKEDEX_PAGE] as unknown as PokedexPageUiHandler & {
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
    // Simulate Mono-Gen IV where only FEMALE Snorunt (Froslass) is allowed while saved preference is male (female=false).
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
});
