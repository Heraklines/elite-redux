/*
 * SPDX-FileCopyrightText: 2024-2026 Pagefault Games
 *
 * SPDX-License-Identifier: AGPL-3.0-only
 */

import { setBypassLoginForTesting } from "#constants/app-constants";
import { ErSpeciesId } from "#enums/er-species-id";
import { SpeciesId } from "#enums/species-id";
import { GameData } from "#system/game-data";
import { GameManager } from "#test/framework/game-manager";
import Phaser from "phaser";
import { afterEach, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";

describe("Discord 4.1 wipe guard & 4.2 achievement catch-up grant (A7)", () => {
  let phaserGame: Phaser.Game;
  let game: GameManager;

  beforeAll(() => {
    phaserGame = new Phaser.Game({ type: Phaser.HEADLESS });
  });

  beforeEach(() => {
    setBypassLoginForTesting(true);
    game = new GameManager(phaserGame);
  });

  afterEach(() => {
    setBypassLoginForTesting(false);
  });

  it("4.2: loading a save with BREEDERS_IN_SPACE unlocked grants missing Solrock System idempotently", async () => {
    const base = new GameData(true);
    const solrockSystemId = ErSpeciesId.SOLROCK_SYSTEM as unknown as SpeciesId;
    base.achvUnlocks.BREEDERS_IN_SPACE = 1711411200000;
    base.dexData[solrockSystemId].caughtAttr = 0n;
    base.dexData[solrockSystemId].seenAttr = 0n;

    const raw = JSON.stringify(base.getSystemSaveData(), (_, v) => (typeof v === "bigint" ? v.toString() : v));
    const target = game.scene.gameData;
    expect(await target.initSystem(raw)).toBe(true);
    const firstAttr = target.dexData[solrockSystemId].caughtAttr;
    expect(firstAttr).not.toBe(0n);

    // Reloading again is idempotent (keeps the unlock, does not corrupt anything)
    const raw2 = JSON.stringify(target.getSystemSaveData(), (_, v) => (typeof v === "bigint" ? v.toString() : v));
    expect(await target.initSystem(raw2)).toBe(true);
    expect(target.dexData[solrockSystemId].caughtAttr).toBe(firstAttr);
  });

  it("4.1: initSystem preserves cached progress over a blank incoming save even with a newer timestamp", async () => {
    const progressed = new GameData(true);
    progressed.gameStats.playTime = 3600;
    progressed.gameStats.battles = 120;
    progressed.achvUnlocks.BREEDERS_IN_SPACE = 1711411200000;
    const progressedSave = progressed.getSystemSaveData();
    progressedSave.timestamp = 1000;

    const blank = new GameData(true);
    const blankSave = blank.getSystemSaveData();
    blankSave.timestamp = 9999999999999; // newer timestamp but 0 progress

    const serialize = (obj: unknown) => JSON.stringify(obj, (_, v) => (typeof v === "bigint" ? v.toString() : v));

    const target = game.scene.gameData;
    const ok = await target.initSystem(serialize(blankSave), serialize(progressedSave));
    expect(ok).toBe(true);
    expect(target.gameStats.playTime).toBe(3600);
    expect(target.gameStats.battles).toBe(120);
    expect(target.achvUnlocks.BREEDERS_IN_SPACE).toBe(1711411200000);
  });

  it("a local cache newer than the incoming save is adopted and pushed at once (force sync)", async () => {
    const serialize = (obj: unknown) => JSON.stringify(obj, (_, v) => (typeof v === "bigint" ? v.toString() : v));
    const local = new GameData(true);
    local.gameStats.battles = 5821;
    const localSave = local.getSystemSaveData();
    localSave.timestamp = 2000;
    localSave.discord1kT2ShinySpeciesId = SpeciesId.PIKACHU; // gift already granted, so only the cache rule can push
    const cloud = new GameData(true);
    cloud.gameStats.battles = 5797;
    const cloudSave = cloud.getSystemSaveData();
    cloudSave.timestamp = 1000;

    const target = game.scene.gameData;
    const saveSpy = vi.spyOn(target, "saveSystem").mockResolvedValue(true);
    expect(await target.initSystem(serialize(cloudSave), serialize(localSave))).toBe(true);
    expect(target.gameStats.battles).toBe(5821);
    expect(saveSpy).toHaveBeenCalledWith(true);

    // The cloud copy being newer keeps the cloud data and pushes nothing.
    saveSpy.mockClear();
    cloudSave.timestamp = 3000;
    cloudSave.discord1kT2ShinySpeciesId = SpeciesId.PIKACHU; // gift already granted: no persistence push either
    expect(await target.initSystem(serialize(cloudSave), serialize(localSave))).toBe(true);
    expect(target.gameStats.battles).toBe(5797);
    expect(saveSpy).not.toHaveBeenCalled();
  });
  it("the login push runs in the background, and a refused push falls back to the cloud copy", async () => {
    const serialize = (obj: unknown) => JSON.stringify(obj, (_, v) => (typeof v === "bigint" ? v.toString() : v));
    const local = new GameData(true);
    local.gameStats.battles = 5821;
    const localSave = local.getSystemSaveData();
    localSave.timestamp = 2000;
    localSave.discord1kT2ShinySpeciesId = SpeciesId.PIKACHU;
    const cloud = new GameData(true);
    cloud.gameStats.battles = 5797;
    const cloudSave = cloud.getSystemSaveData();
    cloudSave.timestamp = 1000;
    cloudSave.discord1kT2ShinySpeciesId = SpeciesId.PIKACHU;

    const target = game.scene.gameData;
    // A push that never answers must not hold up login.
    vi.spyOn(target, "saveSystem").mockReturnValue(new Promise(() => {}));
    expect(await target.initSystem(serialize(cloudSave), serialize(localSave))).toBe(true);
    expect(target.gameStats.battles).toBe(5821);

    // The server refuses the local copy: the game keeps the cloud copy, in memory and in storage.
    let refuse!: () => void;
    vi.spyOn(target, "saveSystem").mockImplementation(
      () =>
        new Promise(resolve => {
          refuse = () => {
            (target as unknown as { warnedCloudSaveProtected: boolean }).warnedCloudSaveProtected = true;
            resolve(true);
          };
        }),
    );
    (target as unknown as { warnedCloudSaveProtected: boolean }).warnedCloudSaveProtected = false;
    expect(await target.initSystem(serialize(cloudSave), serialize(localSave))).toBe(true);
    expect(target.gameStats.battles).toBe(5821);
    const setItem = vi.spyOn(localStorage, "setItem");
    refuse();
    await vi.waitFor(() => expect(target.gameStats.battles).toBe(5797));
    expect(setItem).toHaveBeenCalledWith(expect.stringMatching(/^data_/), expect.any(String));
  });
});
