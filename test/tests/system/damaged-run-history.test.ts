import { loggedInUser } from "#app/account";
import { GameManager } from "#test/framework/game-manager";
import type { SessionSaveData } from "#types/save-data";
import Phaser from "phaser";
import { afterEach, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";

describe("damaged run history", () => {
  let phaserGame: Phaser.Game;
  let game: GameManager;
  let key: string;
  const entry = { timestamp: 5 } as SessionSaveData;

  beforeAll(() => {
    phaserGame = new Phaser.Game({ type: Phaser.HEADLESS });
  });

  beforeEach(() => {
    game = new GameManager(phaserGame);
    key = `runHistoryData_${loggedInUser?.username}`;
  });

  afterEach(() => {
    vi.restoreAllMocks();
    localStorage.removeItem(key);
    localStorage.removeItem(`${key}_damaged_bak`);
  });

  it("reads as empty, keeps the bad blob and accepts a new run", async () => {
    const { gameData } = game.scene;
    localStorage.setItem(key, "!!garbage!!");
    expect(await gameData.getRunHistoryData()).toEqual({});
    expect(localStorage.getItem(`${key}_damaged_bak`)).toBe("!!garbage!!");
    expect(await gameData.saveRunHistory(entry, true)).toBe(true);
    expect(Object.keys(await gameData.getRunHistoryData())).toEqual(["5"]);
  });

  it("reports a full storage instead of rejecting", async () => {
    vi.spyOn(localStorage, "setItem").mockImplementation(() => {
      throw new DOMException("full", "QuotaExceededError");
    });
    expect(await game.scene.gameData.saveRunHistory(entry, false)).toBe(false);
  });

  it("never replaces a damaged blob it could not copy", async () => {
    localStorage.setItem(key, "!!garbage!!");
    const write = localStorage.setItem.bind(localStorage);
    vi.spyOn(localStorage, "setItem").mockImplementation((k: string, v: string) => {
      if (k.endsWith("_damaged_bak")) {
        throw new DOMException("full", "QuotaExceededError");
      }
      write(k, v);
    });
    expect(await game.scene.gameData.saveRunHistory(entry, true)).toBe(false);
    expect(localStorage.getItem(key)).toBe("!!garbage!!");
  });
});
