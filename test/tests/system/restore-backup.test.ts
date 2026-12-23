import { pokerogueApi } from "#api/api";
import * as account from "#app/account";
import * as appConstants from "#constants/app-constants";
import { GameDataType } from "#enums/game-data-type";
import { UiMode } from "#enums/ui-mode";
import { GameData } from "#system/game-data";
import { GameManager } from "#test/framework/game-manager";
import { decrypt, encrypt } from "#utils/data";
import Phaser from "phaser";
import { afterEach, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";

describe("choosing a local system save while logged in", () => {
  let phaserGame: Phaser.Game;
  let game: GameManager;
  let confirm: () => unknown;
  const key = "data_Guest";
  const reload = vi.fn();

  beforeAll(() => {
    phaserGame = new Phaser.Game({ type: Phaser.HEADLESS });
  });

  beforeEach(async () => {
    game = new GameManager(phaserGame);
    await account.updateUserInfo();
    localStorage.clear();
    vi.spyOn(appConstants, "bypassLogin", "get").mockReturnValue(false);
    vi.stubGlobal("location", { ...window.location, reload });
    const { ui } = game.scene;
    vi.spyOn(ui, "showText").mockImplementation((_text, _delay, callback) => callback?.());
    vi.spyOn(ui, "setOverlayMode").mockImplementation((mode, ...args: any[]) => {
      if (mode === UiMode.CONFIRM) {
        confirm = args[0];
      }
      return Promise.resolve();
    });
  });

  afterEach(() => {
    vi.restoreAllMocks();
    vi.unstubAllGlobals();
    reload.mockReset();
    localStorage.clear();
  });

  const saveWith = (battles: number, timestamp: number): string => {
    const gameData = game.scene.gameData;
    gameData.gameStats.battles = battles;
    return JSON.stringify({ ...gameData.getSystemSaveData(), timestamp }, (_k, v) =>
      typeof v === "bigint" ? v.toString() : v,
    );
  };

  it("restores a backup over a newer cloud save", async () => {
    const newer = saveWith(9, Date.now());
    localStorage.setItem(key, encrypt(newer, false));
    localStorage.setItem(`${key}_bak`, encrypt(saveWith(3, 1000), false));
    const update = vi.spyOn(pokerogueApi.savedata.system, "update").mockResolvedValue("");

    game.scene.gameData.restoreSystemBackup();
    confirm();
    await vi.waitFor(() => expect(reload).toHaveBeenCalled());
    expect(localStorage.getItem(`${key}_bak`)).toBeNull();

    vi.spyOn(pokerogueApi.savedata.system, "get").mockResolvedValue(update.mock.calls[0][1]);
    game.scene.gameData = new GameData();
    expect(await game.scene.gameData.loadSystem()).toBe(true);
    expect(game.scene.gameData.gameStats.battles).toBe(3);
  });

  it("keeps the save and the backup when the server refuses", async () => {
    const current = encrypt(saveWith(9, Date.now()), false);
    localStorage.setItem(key, current);
    localStorage.setItem(`${key}_bak`, encrypt(saveWith(3, 1000), false));
    const update = vi.spyOn(pokerogueApi.savedata.system, "update").mockResolvedValue("nope");
    const revert = vi.spyOn(game.scene.ui, "revertMode").mockResolvedValue(true);

    game.scene.gameData.restoreSystemBackup();
    confirm();
    await vi.waitFor(() =>
      expect(game.scene.ui.showText).toHaveBeenCalledWith(
        expect.stringContaining("nope"),
        null,
        expect.anything(),
        expect.anything(),
      ),
    );
    expect(revert).toHaveBeenCalled();
    expect(update).toHaveBeenCalled();
    expect(localStorage.getItem(key)).toBe(current);
    expect(localStorage.getItem(`${key}_bak`)).not.toBeNull();
    expect(reload).not.toHaveBeenCalled();
  });

  it.each([
    ["both older backups", "older-1", "older-2"],
    ["no backup", null, null],
  ])("leaves %s as they were when a dropped file is refused", async (_name, bak, prev) => {
    const current = encrypt(saveWith(9, Date.now()), false);
    localStorage.setItem(key, current);
    if (bak && prev) {
      localStorage.setItem(`${key}_bak`, bak);
      localStorage.setItem(`${key}_bak_prev`, prev);
    }
    vi.spyOn(pokerogueApi.savedata.system, "update").mockResolvedValue("nope");

    const revert = vi.spyOn(game.scene.ui, "revertMode").mockResolvedValue(true);

    game.scene.gameData.importDroppedPrsvText(encrypt(saveWith(5, 1000), false));
    await confirm();
    expect(revert).toHaveBeenCalled();
    expect(localStorage.getItem(key)).toBe(current);
    expect(localStorage.getItem(`${key}_bak`)).toBe(bak);
    expect(localStorage.getItem(`${key}_bak_prev`)).toBe(prev);
  });

  it("leaves the confirm box when a picked file is refused", async () => {
    vi.spyOn(pokerogueApi.savedata.system, "update").mockResolvedValue("nope");
    const revert = vi.spyOn(game.scene.ui, "revertMode").mockResolvedValue(true);
    const file = new File([encrypt(saveWith(5, 1000), false)], "data.prsv");

    const create = vi.spyOn(document, "createElement");
    game.scene.gameData.importData(GameDataType.SYSTEM);
    const input = create.mock.results.map(r => r.value).find(el => el.id === "saveFile");
    Object.defineProperty(input, "files", { value: [file] });
    confirm = undefined as any;
    input.dispatchEvent(new Event("change"));
    await vi.waitFor(() => expect(confirm).toBeDefined());
    await confirm();
    await vi.waitFor(() => expect(revert).toHaveBeenCalled());
    expect(reload).not.toHaveBeenCalled();
  });

  it("uploads a dropped save file before reloading", async () => {
    const file = encrypt(saveWith(5, 1000), false);
    const update = vi.spyOn(pokerogueApi.savedata.system, "update").mockResolvedValue("");

    game.scene.gameData.importDroppedPrsvText(file);
    await confirm();
    expect(JSON.parse(update.mock.calls[0][1]).timestamp).toBeGreaterThan(1000);
    expect(JSON.parse(decrypt(localStorage.getItem(key)!, false)).gameStats.battles).toBe(5);
    expect(reload).toHaveBeenCalled();
  });
});
