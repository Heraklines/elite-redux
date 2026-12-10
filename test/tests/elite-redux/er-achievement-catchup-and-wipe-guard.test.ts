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
import { afterEach, beforeAll, beforeEach, describe, expect, it } from "vitest";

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

    const serialize = (obj: unknown) =>
      JSON.stringify(obj, (_, v) => (typeof v === "bigint" ? v.toString() : v));

    const target = game.scene.gameData;
    const ok = await target.initSystem(serialize(blankSave), serialize(progressedSave));
    expect(ok).toBe(true);
    expect(target.gameStats.playTime).toBe(3600);
    expect(target.gameStats.battles).toBe(120);
    expect(target.achvUnlocks.BREEDERS_IN_SPACE).toBe(1711411200000);
  });
});
