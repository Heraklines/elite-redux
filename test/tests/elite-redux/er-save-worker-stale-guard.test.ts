/*
 * SPDX-FileCopyrightText: 2024-2026 Pagefault Games
 *
 * SPDX-License-Identifier: AGPL-3.0-only
 */

// saveAll compresses on a worker, so a synchronous saveSystem() can land during that await. The older snapshot
// saveAll took must not overwrite the newer system save that landed meanwhile.

import { Egg } from "#data/egg";
import { AbilityId } from "#enums/ability-id";
import { EggTier } from "#enums/egg-type";
import { MoveId } from "#enums/move-id";
import { SpeciesId } from "#enums/species-id";
import { GameManager } from "#test/framework/game-manager";
import { decrypt } from "#utils/data";
import { encodeSavePayload } from "#utils/save-codec";
import Phaser from "phaser";
import { afterEach, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";

const RUN = process.env.ER_SCENARIO === "1";

/** Set by the test: runs inside the worker round trip, before the worker replies. */
let duringCompress: (() => void) | null = null;

class FakeWorker {
  onmessage: ((e: { data: unknown }) => void) | null = null;
  onerror: (() => void) | null = null;
  terminate() {}
  postMessage(job: { id: number; data: string; bypassLogin: boolean; key: string }) {
    setTimeout(() => {
      duringCompress?.();
      duringCompress = null;
      this.onmessage?.({ data: { id: job.id, result: encodeSavePayload(job.data, job.bypassLogin, job.key) } });
    }, 0);
  }
}

describe.skipIf(!RUN)("saveAll keeps a system save written while it was compressing", () => {
  let phaserGame: Phaser.Game;
  let game: GameManager;

  beforeAll(() => {
    phaserGame = new Phaser.Game({ type: Phaser.HEADLESS });
  });

  beforeEach(() => {
    game = new GameManager(phaserGame);
    game.override
      .battleStyle("single")
      .enemySpecies(SpeciesId.MAGIKARP)
      .enemyAbility(AbilityId.BALL_FETCH)
      .enemyMoveset(MoveId.SPLASH)
      .ability(AbilityId.BALL_FETCH);
  });

  afterEach(() => {
    vi.restoreAllMocks();
    vi.unstubAllGlobals();
  });

  it("runs overlapping saves one after another and keeps the second state", async () => {
    await game.classicMode.startBattle(SpeciesId.SNORLAX);
    vi.stubGlobal("Worker", FakeWorker);
    const gameData = game.scene.gameData;
    vi.mocked(gameData.saveAll).mockRestore();
    const queued = vi.spyOn(game.scene.phaseManager, "queueMessage");
    const stored = (prefix: string) => {
      const key = Object.keys(localStorage).find(k => k.startsWith(prefix))!;
      return JSON.parse(decrypt(localStorage.getItem(key)!, true));
    };

    gameData.eggs = [];
    const first = gameData.saveAll(true);
    gameData.eggs = [new Egg({ tier: EggTier.COMMON })];
    game.scene.currentBattle.waveIndex = 7;
    const second = gameData.saveAll(true);

    expect(await Promise.all([first, second])).toEqual([true, true]);
    expect(stored("sessionData").waveIndex).toBe(7);
    expect(Object.values(stored("data_")).some(v => Array.isArray(v) && v.length === 1)).toBe(true);
    expect(queued.mock.calls.filter(([text]) => String(text).includes("storage is full"))).toEqual([]);
  });

  it("does not overwrite the newer system blob, and writes normally when nothing raced", async () => {
    await game.classicMode.startBattle(SpeciesId.SNORLAX);
    // The save module starts its worker lazily on the first encryptAsync call (stubbing earlier breaks boot).
    vi.stubGlobal("Worker", FakeWorker);
    const gameData = game.scene.gameData;
    vi.mocked(gameData.saveAll).mockRestore();
    const systemKeys = () => Object.keys(localStorage).filter(k => k.startsWith("data_"));

    // No race: the system blob is written.
    for (const k of systemKeys()) {
      localStorage.setItem(k, "OLD");
    }
    expect(await gameData.saveAll(true, true, false, false, true)).toBe(true);
    const written = systemKeys().filter(k => localStorage.getItem(k) !== "OLD");
    expect(written.length).toBeGreaterThan(0);

    // Race: a newer system save lands while saveAll is compressing.
    const key = written[0];
    duringCompress = () => localStorage.setItem(key, "NEWER");
    expect(await gameData.saveAll(true, true, false, false, true)).toBe(true);
    expect(duringCompress).toBeNull(); // the worker path really ran
    expect(localStorage.getItem(key)).toBe("NEWER");
  });
});
