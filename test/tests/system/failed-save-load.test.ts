import { pokerogueApi } from "#api/api";
import * as account from "#app/account";
import * as appConstants from "#constants/app-constants";
import { AbilityId } from "#enums/ability-id";
import { MoveId } from "#enums/move-id";
import { SpeciesId } from "#enums/species-id";
import { UiMode } from "#enums/ui-mode";
import { LoginPhase, loadSaveOrRetry } from "#phases/login-phase";
import { GameData } from "#system/game-data";
import { GameManager } from "#test/framework/game-manager";
import { encrypt } from "#utils/data";
import Phaser from "phaser";
import { afterEach, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";

describe("a system save that fails to load", () => {
  let phaserGame: Phaser.Game;
  let game: GameManager;
  let key: string;

  beforeAll(() => {
    phaserGame = new Phaser.Game({ type: Phaser.HEADLESS });
  });

  beforeEach(async () => {
    game = new GameManager(phaserGame);
    game.override
      .battleStyle("single")
      .enemySpecies(SpeciesId.MAGIKARP)
      .enemyAbility(AbilityId.BALL_FETCH)
      .enemyMoveset(MoveId.SPLASH)
      .ability(AbilityId.BALL_FETCH);
    await game.classicMode.startBattle(SpeciesId.SNORLAX);
    await account.updateUserInfo();
    key = "data_Guest";
    localStorage.removeItem(key);
  });

  afterEach(() => {
    vi.restoreAllMocks();
    vi.unstubAllGlobals();
    for (const suffix of ["", "_damaged_bak", "_damaged_bak_prev"]) {
      localStorage.removeItem(key + suffix);
    }
  });

  const storedSave = (bypass: boolean): string => {
    const gameData = game.scene.gameData;
    gameData.gameStats.battles = 4321;
    const json = JSON.stringify(gameData.getSystemSaveData(), (_k, v) => (typeof v === "bigint" ? v.toString() : v));
    return encrypt(json, bypass);
  };
  const cloud = (answer: string | number) => {
    vi.spyOn(appConstants, "bypassLogin", "get").mockReturnValue(false);
    vi.spyOn(pokerogueApi.savedata.system, "get").mockResolvedValue(answer);
  };
  const fresh = (): GameData => {
    game.scene.gameData = new GameData();
    return game.scene.gameData;
  };

  it("holds the login phase and offers a retry", async () => {
    localStorage.setItem(key, storedSave(false));
    cloud(500);
    fresh();
    vi.spyOn(account, "updateUserInfo").mockResolvedValue([true, 200]);
    const { ui } = game.scene;
    vi.spyOn(ui, "showText").mockImplementation((_text, _delay, callback) => callback?.());
    const overlay = vi.spyOn(ui, "setOverlayMode").mockResolvedValue(undefined);
    const phase = new LoginPhase();
    const end = vi.spyOn(phase, "end").mockResolvedValue(undefined);

    const started = phase.start();
    await vi.waitFor(() => expect(overlay).toHaveBeenCalledWith(UiMode.OPTION_SELECT, expect.anything()));
    expect(end).not.toHaveBeenCalled();

    vi.spyOn(pokerogueApi.savedata.system, "get").mockResolvedValue(404);
    overlay.mock.calls[0][1].options[0].handler();
    await vi.waitFor(() => expect(end).toHaveBeenCalled());
    await started;
  });

  const failToTheOptions = async (): Promise<{ label: string; handler: () => boolean }[]> => {
    const { ui } = game.scene;
    vi.spyOn(ui, "showText").mockImplementation((_text, _delay, callback) => callback?.());
    const overlay = vi.spyOn(ui, "setOverlayMode").mockResolvedValue(undefined);
    void loadSaveOrRetry(() => game.scene.gameData.loadSystem());
    await vi.waitFor(() => expect(overlay).toHaveBeenCalledWith(UiMode.OPTION_SELECT, expect.anything()));
    return overlay.mock.calls[0][1].options;
  };
  const startFresh = async (): Promise<void> => {
    const options = await failToTheOptions();
    const overlay = vi.mocked(game.scene.ui.setOverlayMode);
    options[2].handler();
    const confirm = overlay.mock.calls.find(call => call[0] === UiMode.CONFIRM)!;
    confirm[1]();
  };

  it.each([
    ["a guest", true],
    ["an account with no cloud save", false],
  ])("lets %s with an unreadable own save start fresh and keeps a copy", async (_name, guest) => {
    const reload = vi.fn();
    vi.stubGlobal("location", { ...window.location, reload });
    const damaged = encrypt("{cut off", guest);
    localStorage.setItem(key, damaged);
    localStorage.setItem(`${key}_damaged_bak`, "first copy");
    if (!guest) {
      cloud(404);
    }
    fresh();

    await startFresh();
    expect(reload).toHaveBeenCalled();
    expect(localStorage.getItem(`${key}_damaged_bak`)).toBe("first copy");
    expect(localStorage.getItem(`${key}_damaged_bak_prev`)).toBe(damaged);
    expect(localStorage.getItem(key)).toBeNull();

    const gameData = fresh();
    expect(await gameData.loadSystem()).toBe(true);
    expect(await gameData.saveAll(true)).toBe(true);
    expect(await gameData.saveAll(true)).toBe(true);
  });

  it("keeps the unreadable save when no copy can be written", async () => {
    const reload = vi.fn();
    vi.stubGlobal("location", { ...window.location, reload });
    const damaged = encrypt("{cut off", true);
    localStorage.setItem(key, damaged);
    fresh();
    vi.spyOn(localStorage, "setItem").mockImplementation(() => {
      throw new DOMException("full", "QuotaExceededError");
    });

    await startFresh();
    expect(reload).not.toHaveBeenCalled();
    expect(localStorage.getItem(key)).toBe(damaged);
  });

  it("does not offer to set the local save aside after a server error", async () => {
    const bytes = storedSave(false);
    localStorage.setItem(key, bytes);
    cloud(500);
    fresh();
    expect((await failToTheOptions()).map(option => option.label)).toEqual(["Retry", "Reload"]);
    expect(localStorage.getItem(key)).toBe(bytes);
  });

  it("never lets never-loaded data replace the stored save", async () => {
    const bytes = storedSave(true);
    localStorage.setItem(key, bytes);
    expect(await fresh().saveAll(true)).toBe(false);
    expect(localStorage.getItem(key)).toBe(bytes);
  });

  it("lets a new guest save", async () => {
    const gameData = fresh();
    expect(await gameData.loadSystem()).toBe(true);
    expect(await gameData.saveAll(true)).toBe(true);
    expect(await gameData.saveAll(true)).toBe(true);
  });

  it("lets a new account save", async () => {
    cloud(404);
    const gameData = fresh();
    expect(await gameData.loadSystem()).toBe(true);
    expect(await gameData.saveAll(true)).toBe(true);
    expect(await gameData.saveAll(true)).toBe(true);
  });

  it("loads an account's own local save when the cloud has none", async () => {
    localStorage.setItem(key, storedSave(false));
    cloud(404);
    const gameData = fresh();
    expect(await gameData.loadSystem()).toBe(true);
    expect(gameData.gameStats.battles).toBe(4321);
    expect(await gameData.saveAll(true)).toBe(true);
  });

  it("loads the cloud save past a damaged local cache", async () => {
    const json = JSON.stringify(game.scene.gameData.getSystemSaveData(), (_k, v) =>
      typeof v === "bigint" ? v.toString() : v,
    );
    cloud(json);
    localStorage.setItem(key, encrypt("{cut off", false));
    expect(await fresh().loadSystem()).toBe(true);
  });
});

describe("a system save that only landed locally", () => {
  let phaserGame: Phaser.Game;

  beforeAll(() => {
    phaserGame = new Phaser.Game({ type: Phaser.HEADLESS });
  });

  beforeEach(() => {
    new GameManager(phaserGame);
  });

  afterEach(() => {
    vi.restoreAllMocks();
    localStorage.clear();
  });

  it("is flagged when the cloud push fails and cleared by the next good one", async () => {
    localStorage.clear();
    vi.spyOn(appConstants, "bypassLogin", "get").mockReturnValue(false);
    const update = vi.spyOn(pokerogueApi.savedata.system, "update").mockResolvedValue("boom");
    const gameData = new GameData();
    expect(await gameData.saveSystem(true)).toBe(true);
    expect(gameData.lastCloudSyncFailed).toBe(true);
    update.mockResolvedValue("");
    expect(await gameData.saveSystem(true)).toBe(true);
    expect(gameData.lastCloudSyncFailed).toBe(false);
  });
});
