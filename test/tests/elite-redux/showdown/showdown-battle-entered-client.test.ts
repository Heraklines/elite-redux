/*
 * SPDX-FileCopyrightText: 2024-2026 Pagefault Games
 * SPDX-License-Identifier: AGPL-3.0-only
 */

import { reportShowdownBattleEntered } from "#data/elite-redux/showdown/showdown-escrow-client";
import { afterEach, describe, expect, it, vi } from "vitest";

describe("battle-entered ping", () => {
  afterEach(() => {
    vi.useRealTimers();
    vi.unstubAllEnvs();
    vi.unstubAllGlobals();
  });

  it("is retried after a network and a server error, then stops", async () => {
    vi.useFakeTimers();
    vi.stubEnv("VITE_SERVER_URL", "https://save.test");
    const fetchMock = vi
      .fn()
      .mockRejectedValueOnce(new TypeError("offline"))
      .mockResolvedValueOnce(new Response(null, { status: 500 }))
      .mockResolvedValue(new Response("{}"));
    vi.stubGlobal("fetch", fetchMock);

    const done = reportShowdownBattleEntered("m1");
    await vi.runAllTimersAsync();
    await done;

    expect(fetchMock).toHaveBeenCalledTimes(3);
  });
});
