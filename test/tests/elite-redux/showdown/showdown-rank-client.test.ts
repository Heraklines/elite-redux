/*
 * SPDX-FileCopyrightText: 2024-2026 Pagefault Games
 * SPDX-License-Identifier: AGPL-3.0-only
 */

import { fetchMyShowdownRank } from "#data/elite-redux/showdown/showdown-rank-client";
import {
  _clearRankedEventSubscribers,
  onRankedMatchWin,
  onRankedTierFirstReached,
} from "#data/elite-redux/showdown/showdown-rank-events";
import { afterEach, describe, expect, it, vi } from "vitest";

describe("ranked events queued for this player", () => {
  afterEach(() => {
    _clearRankedEventSubscribers();
    vi.unstubAllEnvs();
    vi.unstubAllGlobals();
  });

  it("reach the reward hooks on the rank fetch", async () => {
    vi.stubEnv("VITE_SERVER_URL", "https://save.test");
    const state = {
      seasonId: "2026-12",
      tier: 1,
      rank: 4,
      segments: 0,
      streak: 1,
      highestTierReached: 1,
      careerBestTier: 1,
    };
    const pendingEvents = [{ won: true, tiersFirstReached: [1], seasonEndedFinalTier: null }];
    vi.stubGlobal("fetch", vi.fn().mockResolvedValue(new Response(JSON.stringify({ state, pendingEvents }))));
    const win = vi.fn();
    const tier = vi.fn();
    onRankedMatchWin(win);
    onRankedTierFirstReached(tier);

    await fetchMyShowdownRank();

    expect(win).toHaveBeenCalledTimes(1);
    expect(tier).toHaveBeenCalledWith(1);
  });
});
