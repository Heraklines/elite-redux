/*
 * SPDX-FileCopyrightText: 2026 Pagefault Games
 * SPDX-License-Identifier: AGPL-3.0-only
 */

import { afterEach, describe, expect, it, vi } from "vitest";

describe("cachedFetch after a main-thread stall", () => {
  afterEach(() => {
    vi.unstubAllGlobals();
    vi.useRealTimers();
  });

  it("downloads again when the timeout fired just before the response was handled", async () => {
    vi.useFakeTimers();
    // The test setup replaces cachedFetch with a file reader.
    const { cachedFetch } = await vi.importActual<typeof import("#utils/fetch-utils")>("#utils/fetch-utils");
    const fetchMock = vi.fn(async () => {
      if (fetchMock.mock.calls.length === 1) {
        vi.advanceTimersByTime(20_000);
        return new Response("aborted body");
      }
      return new Response("good body");
    });
    vi.stubGlobal("fetch", fetchMock);

    const res = await cachedFetch("./images/pokemon/variant/_masterlist.json");
    expect(await res.text()).toBe("good body");
    expect(fetchMock).toHaveBeenCalledTimes(2);
  });
});
