import { globalScene } from "#app/global-scene";
import { Tutorial } from "#app/tutorial";
import { GameDataType } from "#enums/game-data-type";
import { GameData } from "#system/game-data";
import { GameManager } from "#test/framework/game-manager";
import { getDataTypeKey } from "#utils/data";
import Phaser from "phaser";
import { afterEach, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";

const systemJson = (gameData: GameData): string =>
  JSON.stringify(gameData.getSystemSaveData(), (_k, v) => (typeof v === "bigint" ? v.toString() : v));

const tutorialsKey = () => getDataTypeKey(GameDataType.TUTORIALS);
const dialoguesKey = () => getDataTypeKey(GameDataType.SEEN_DIALOGUES);

describe("damaged or full browser storage", () => {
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
    for (const key of ["settings", "settingsGamepad", "mappingConfigs", tutorialsKey(), dialoguesKey()]) {
      localStorage.removeItem(key);
    }
  });

  it.each(["{", "null"])("reads and saves tutorials and seen dialogue stored as %s", damaged => {
    const { gameData } = game.scene;
    localStorage.setItem(tutorialsKey(), damaged);
    localStorage.setItem(dialoguesKey(), damaged);
    expect(Object.values(gameData.getTutorialFlags()).every(seen => !seen)).toBe(true);
    expect(gameData.getSeenDialogues()).toEqual({});
    gameData.saveTutorialFlag(Tutorial.INTRO, true);
    expect(gameData.saveSeenDialogue("hello")).toBe(true);
    expect(gameData.getSeenDialogues()).toEqual({ hello: true });
  });

  it("does not throw from tutorial or dialogue saves when every write is refused", () => {
    const { gameData } = game.scene;
    vi.spyOn(localStorage, "setItem").mockImplementation(() => {
      throw new DOMException("full", "QuotaExceededError");
    });
    expect(() => gameData.saveTutorialFlag(Tutorial.INTRO, true)).not.toThrow();
    expect(() => gameData.saveSeenDialogue("hello")).not.toThrow();
  });

  it.each(["settings", "settingsGamepad", "mappingConfigs"])("starts and saves with a damaged %s", async key => {
    const system = systemJson(game.scene.gameData);
    for (const damaged of ["{", "null"]) {
      localStorage.setItem(key, damaged);
      const gameData = new GameData();
      expect(gameData.saveSetting("GAME_SPEED", 1)).toBe(true);
      expect(gameData.saveMappingConfigs("pad", { custom: {} })).toBe(true);
      expect(await gameData.initSystem(system)).toBe(true);
    }
  });

  it("still applies valid stored settings", () => {
    localStorage.setItem("settings", JSON.stringify({ GAME_SPEED: 5 }));
    globalScene.gameSpeed = 1;
    new GameData();
    expect(globalScene.gameSpeed).toBeGreaterThan(1);
  });

  it("loads cloud data into memory when every write is refused", async () => {
    const source = game.scene.gameData;
    source.gameStats.battles = 4321;
    const system = systemJson(source);
    const gameData = new GameData();
    vi.spyOn(localStorage, "setItem").mockImplementation(() => {
      throw new DOMException("full", "QuotaExceededError");
    });

    expect(await gameData.initSystem(system)).toBe(true);
    expect(gameData.gameStats.battles).toBe(4321);
  });
});
