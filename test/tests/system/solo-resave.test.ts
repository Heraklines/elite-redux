/*
 * SPDX-FileCopyrightText: 2024-2026 Pagefault Games
 * SPDX-License-Identifier: AGPL-3.0-only
 */

import { getSessionDataLocalStorageKey, updateUserInfo } from "#app/account";
import { SpeciesId } from "#enums/species-id";
import { GameManager } from "#test/framework/game-manager";
import * as data from "#utils/data";
import Phaser from "phaser";
import { afterEach, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";

describe("saving a solo run again", () => {
  let phaserGame: Phaser.Game;
  let game: GameManager;

  beforeAll(() => {
    phaserGame = new Phaser.Game({ type: Phaser.HEADLESS });
  });

  beforeEach(async () => {
    game = new GameManager(phaserGame);
    await updateUserInfo();
  });

  afterEach(() => {
    vi.restoreAllMocks();
  });

  it("only decodes the stored run when its bytes are not the ones just written", async () => {
    await game.classicMode.startBattle(SpeciesId.FEEBAS);
    game.scene.sessionSlotId = 0;
    const { gameData, sessionSlotId } = game.scene;
    vi.mocked(gameData.saveAll).mockRestore();
    expect(await gameData.saveAll(true)).toBe(true);
    const decrypt = vi.spyOn(data, "decrypt");

    expect(await gameData.saveAll(true)).toBe(true);
    expect(decrypt).not.toHaveBeenCalled();

    const key = getSessionDataLocalStorageKey(sessionSlotId);
    expect(localStorage.getItem(key)).not.toBeNull();
    localStorage.setItem(key, btoa(encodeURIComponent('{"changed":"elsewhere"}')));
    await gameData.saveAll(true);
    expect(decrypt).toHaveBeenCalled();
  });
});
