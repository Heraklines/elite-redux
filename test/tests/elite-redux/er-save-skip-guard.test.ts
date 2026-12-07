/*
 * SPDX-FileCopyrightText: 2024-2026 Pagefault Games
 * SPDX-License-Identifier: AGPL-3.0-only
 */

// saveSystem skips rewriting an unchanged system save, but only while local storage still holds
// exactly what this GameData last wrote. If something else replaced it (an import, a backup
// restore, another tab), the next save must write again instead of trusting the old fingerprint.

import { setBypassLoginForTesting } from "#constants/app-constants";
import { GameManager } from "#test/framework/game-manager";
import Phaser from "phaser";
import { beforeAll, describe, expect, it, vi } from "vitest";

describe("System save skip guard", () => {
  let phaserGame: Phaser.Game;

  beforeAll(() => {
    phaserGame = new Phaser.Game({ type: Phaser.HEADLESS });
  });

  it("skips an unchanged save, but writes again after the stored save was replaced", async () => {
    setBypassLoginForTesting(true); // guest/local play: saves go to local storage only
    const game = new GameManager(phaserGame);
    const data = game.scene.gameData;
    // Two warm-up saves: the first can itself change the data (one-time gifts), then it settles.
    expect(await data.saveSystem()).toBe(true);
    expect(await data.saveSystem()).toBe(true);

    const key = Object.keys(localStorage).find(k => k.startsWith("data_"));
    expect(key, "first save wrote a system save").toBeDefined();
    const written = localStorage.getItem(key!);

    const setItem = vi.spyOn(localStorage, "setItem");
    try {
      expect(await data.saveSystem()).toBe(true);
      expect(setItem.mock.calls.filter(([k]) => k === key), "unchanged save is skipped").toHaveLength(0);

      // Something else replaces the stored save (import / restore / another tab).
      localStorage.setItem(key!, "replaced-elsewhere");
      setItem.mockClear();
      expect(await data.saveSystem()).toBe(true);
      expect(setItem.mock.calls.filter(([k]) => k === key), "save writes again").toHaveLength(1);
      expect(localStorage.getItem(key!)).not.toBe("replaced-elsewhere");
      expect(localStorage.getItem(key!)?.slice(0, 4)).toBe(written?.slice(0, 4)); // same encoding
    } finally {
      setItem.mockRestore();
      setBypassLoginForTesting(null);
    }
  });
});
