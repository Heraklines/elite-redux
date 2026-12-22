/*
 * SPDX-FileCopyrightText: 2024-2026 Pagefault Games
 *
 * SPDX-License-Identifier: AGPL-3.0-only
 */

import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

vi.mock("#constants/app-constants", async importOriginal => {
  const actual = await importOriginal<typeof import("#constants/app-constants")>();
  return {
    ...actual,
    bypassLogin: false,
  };
});

import { pokerogueApi } from "#api/api";
import * as accountModule from "#app/account";
import { BattleScene } from "#app/battle-scene";
import { BattleType } from "#enums/battle-type";
import { GameData } from "#system/game-data";
import { encrypt } from "#utils/data";

function makeSoloSessionJson(timestamp: number, waveIndex: number, extra: Record<string, unknown> = {}): string {
  return JSON.stringify({
    seed: "reload-test-seed",
    playTime: 120,
    gameMode: 0,
    party: [],
    enemyParty: [],
    modifiers: [],
    enemyModifiers: [],
    arena: {
      biome: 0,
      weather: null,
      terrain: null,
      tags: [],
      positionalTags: [],
      playerTerasUsed: 0,
    },
    pokeballCounts: {},
    money: 1000,
    score: 0,
    waveIndex,
    battleType: BattleType.WILD,
    trainer: null,
    gameVersion: "1.11.19",
    timestamp,
    challenges: [],
    mysteryEncounterType: -1,
    mysteryEncounterSaveData: {},
    playerFaints: 0,
    ...extra,
  });
}

describe("GameData.getSession - forced-refresh / quota / corrupt-local resilience", () => {
  const prevUser = accountModule.loggedInUser;

  beforeEach(() => {
    localStorage.clear();
    Object.defineProperty(accountModule, "loggedInUser", {
      value: { username: "reload_tester", lastSessionSlot: 0 },
      configurable: true,
      writable: true,
    });
  });

  afterEach(() => {
    vi.restoreAllMocks();
    localStorage.clear();
    Object.defineProperty(accountModule, "loggedInUser", {
      value: prevUser,
      configurable: true,
      writable: true,
    });
  });

  function makeGameData(): GameData {
    const gd = Object.create(GameData.prototype) as GameData;
    (gd as unknown as { lastSessionLoadRefusalMessage: string | null }).lastSessionLoadRefusalMessage = null;
    vi.spyOn(gd as unknown as { warnLocalStorageFull: () => void }, "warnLocalStorageFull").mockImplementation(
      () => {},
    );
    return gd;
  }

  it("loads a valid solo cloud save even when localStorage.setItem throws QuotaExceededError", async () => {
    const gd = makeGameData();
    const cloudJson = makeSoloSessionJson(2000, 42);
    vi.spyOn(pokerogueApi.savedata.session, "getCoopCas").mockResolvedValue({
      ok: true,
      status: 200,
      rawSavedata: cloudJson,
    });
    vi.spyOn(localStorage, "setItem").mockImplementation(() => {
      throw new DOMException("The quota has been exceeded.", "QuotaExceededError");
    });
    vi.spyOn(console, "error").mockImplementation(() => {});

    const session = await gd.getSession(0);
    expect(session?.waveIndex).toBe(42);
  });

  it("falls back to and heals from cloud when local solo cache bytes are corrupted", async () => {
    const gd = makeGameData();
    const key = accountModule.getSessionDataLocalStorageKey(0);
    localStorage.setItem(key, "@@@corrupt-truncated-local-bytes@@@");
    const cloudJson = makeSoloSessionJson(3000, 77);
    vi.spyOn(pokerogueApi.savedata.session, "getCoopCas").mockResolvedValue({
      ok: true,
      status: 200,
      rawSavedata: cloudJson,
    });
    vi.spyOn(console, "warn").mockImplementation(() => {});

    const session = await gd.getSession(0);
    expect(session?.waveIndex).toBe(77);
    // Local cache was healed with the valid cloud save
    expect(localStorage.getItem(key)).not.toBe("@@@corrupt-truncated-local-bytes@@@");
  });

  it("rethrows the local decode error if local cache is corrupt and cloud has no save", async () => {
    const gd = makeGameData();
    const key = accountModule.getSessionDataLocalStorageKey(0);
    localStorage.setItem(key, "@@@corrupt-truncated-local-bytes@@@");
    vi.spyOn(pokerogueApi.savedata.session, "getCoopCas").mockResolvedValue({
      ok: false,
      status: 404,
      error: "Session not found.",
      failureKind: "missing",
    });
    vi.spyOn(console, "warn").mockImplementation(() => {});
    vi.spyOn(console, "error").mockImplementation(() => {});

    await expect(gd.getSession(0)).rejects.toThrow();
  });

  it("returns the newer solo cloud save even when localStorage.setItem hits quota during reconciliation", async () => {
    const gd = makeGameData();
    const key = accountModule.getSessionDataLocalStorageKey(0);
    localStorage.setItem(key, encrypt(makeSoloSessionJson(1000, 10), false));
    vi.spyOn(pokerogueApi.savedata.session, "getCoopCas").mockResolvedValue({
      ok: true,
      status: 200,
      rawSavedata: makeSoloSessionJson(5000, 55),
    });
    vi.spyOn(localStorage, "setItem").mockImplementation(() => {
      throw new DOMException("The quota has been exceeded.", "QuotaExceededError");
    });
    vi.spyOn(console, "error").mockImplementation(() => {});

    const session = await gd.getSession(0);
    expect(session?.waveIndex).toBe(55);
  });

  it("still fails closed for protected co-op cloud saves when localStorage.setItem fails", async () => {
    const gd = makeGameData();
    const coopJson = makeSoloSessionJson(2000, 15, {
      gameMode: 6,
      coopRun: { version: 1, runId: "abcdefghijklmnop1234", checkpointRevision: 2 },
    });
    vi.spyOn(pokerogueApi.savedata.session, "getCoopCas").mockResolvedValue({
      ok: true,
      status: 200,
      rawSavedata: coopJson,
    });
    vi.spyOn(localStorage, "setItem").mockImplementation(() => {
      throw new DOMException("The quota has been exceeded.", "QuotaExceededError");
    });
    vi.spyOn(console, "error").mockImplementation(() => {});

    const session = await gd.getSession(0);
    expect(session).toBeUndefined();
  });

  it("sets a clear network refusal message instead of 'corrupted' on transient cloud read timeout", async () => {
    const gd = makeGameData();
    vi.spyOn(pokerogueApi.savedata.session, "getCoopCas").mockResolvedValue({
      ok: false,
      status: null,
      error: "Co-op session read timed out.",
      failureKind: "transient",
    });
    vi.spyOn(console, "error").mockImplementation(() => {});

    const loaded = await gd.loadSession(0);
    expect(loaded).toBe(false);
    expect(gd.consumeSessionLoadRefusalMessage()).toMatch(/Could not reach the save server/i);
  });

  it("parseSessionData drops null modifier/challenge entries safely instead of failing the save", () => {
    const gd = makeGameData();
    const parsed = gd.parseSessionData(makeSoloSessionJson(1000, 20, { modifiers: [null], challenges: [null] }));
    expect(parsed.waveIndex).toBe(20);
    expect(parsed.modifiers).toEqual([]);
    expect(parsed.challenges).toEqual([]);
  });

  it("BattleScene.getNewBattleProps does not throw when a saved trainerType has no entry in trainerConfigs", () => {
    const getProps = (BattleScene.prototype as unknown as { getNewBattleProps: (s: unknown) => { double?: boolean } })
      .getNewBattleProps;
    const props = getProps.call(
      {},
      {
        waveIndex: 35,
        battleType: BattleType.TRAINER,
        battleFormat: undefined,
        mysteryEncounterType: -1,
        enemyParty: [{}, {}],
        trainer: { trainerType: 999999, variant: 1 },
      },
    );
    expect(props.double).toBe(true);
  });
});
