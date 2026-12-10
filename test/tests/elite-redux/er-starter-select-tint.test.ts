/*
 * SPDX-FileCopyrightText: 2024-2026 Pagefault Games
 * SPDX-License-Identifier: AGPL-3.0-only
 */

// Starter grid tints: caught = none, seen = grey, unseen = black. A Sandbox visit clears every
// tint, so the next normal visit must put them back.

import { getGameMode } from "#app/game-mode";
import { DEFAULT_FUN_MODE_CONFIG, setFunModeConfig } from "#data/elite-redux/er-fun-mode";
import { DexAttr } from "#enums/dex-attr";
import { GameModes } from "#enums/game-modes";
import { SpeciesId } from "#enums/species-id";
import { UiMode } from "#enums/ui-mode";
import { GameManager } from "#test/framework/game-manager";
import { SEEN_TINT, UNSEEN_TINT } from "#ui/dex-icon-tint";
import type { StarterSelectUiHandler } from "#ui/starter-select-ui-handler";
import Phaser from "phaser";
import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it } from "vitest";

const CAUGHT = DexAttr.NON_SHINY | DexAttr.MALE | DexAttr.DEFAULT_VARIANT | DexAttr.DEFAULT_FORM;

type Tintable = { isTinted: boolean; tintTopLeft: number };
type Internals = { starterContainers: { species: { speciesId: number }; icon: Tintable }[] };

describe("starter-select grid tints", () => {
  let phaserGame: Phaser.Game;
  let game: GameManager;

  beforeAll(() => {
    phaserGame = new Phaser.Game({ type: Phaser.HEADLESS });
  });
  beforeEach(() => {
    game = new GameManager(phaserGame);
  });
  afterEach(() => {
    setFunModeConfig({ ...DEFAULT_FUN_MODE_CONFIG });
  });
  afterAll(() => {
    phaserGame.destroy(true);
  });

  function iconOf(handler: StarterSelectUiHandler, id: SpeciesId): Tintable {
    const c = (handler as unknown as Internals).starterContainers.find(x => x.species.speciesId === id);
    expect(c).toBeDefined();
    return (c!.icon as unknown as { phaserSprite: Tintable }).phaserSprite;
  }

  function openFresh(): StarterSelectUiHandler {
    const registered = game.scene.ui.handlers[UiMode.STARTER_SELECT] as StarterSelectUiHandler;
    registered.show([() => {}]);
    return registered;
  }

  it("tints caught, seen and unseen starters, and restores them after a Sandbox visit", () => {
    const dex = game.scene.gameData.dexData;
    dex[SpeciesId.BULBASAUR].caughtAttr = CAUGHT;
    dex[SpeciesId.BULBASAUR].seenAttr = CAUGHT;
    dex[SpeciesId.CHARMANDER].caughtAttr = 0n;
    dex[SpeciesId.CHARMANDER].seenAttr = CAUGHT;
    dex[SpeciesId.SQUIRTLE].caughtAttr = 0n;
    dex[SpeciesId.SQUIRTLE].seenAttr = 0n;

    const expectTints = (handler: StarterSelectUiHandler) => {
      expect(iconOf(handler, SpeciesId.BULBASAUR).isTinted).toBe(false);
      const seen = iconOf(handler, SpeciesId.CHARMANDER);
      expect(seen.isTinted).toBe(true);
      expect(seen.tintTopLeft).toBe(SEEN_TINT);
      const unseen = iconOf(handler, SpeciesId.SQUIRTLE);
      expect(unseen.isTinted).toBe(true);
      expect(unseen.tintTopLeft).toBe(UNSEEN_TINT);
    };

    expectTints(openFresh());

    // Sandbox visit unlocks everything, so every icon loses its tint.
    game.scene.gameMode = getGameMode(GameModes.FUN);
    setFunModeConfig({ ...DEFAULT_FUN_MODE_CONFIG, debugMode: true });
    const sandbox = openFresh();
    expect(iconOf(sandbox, SpeciesId.SQUIRTLE).isTinted).toBe(false);

    // Back to a normal run: the seen and unseen tints return.
    setFunModeConfig({ ...DEFAULT_FUN_MODE_CONFIG });
    game.scene.gameMode = getGameMode(GameModes.CLASSIC);
    expectTints(openFresh());
  });
});
