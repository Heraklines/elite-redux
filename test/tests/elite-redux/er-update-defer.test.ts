/*
 * SPDX-FileCopyrightText: 2024-2026 Pagefault Games
 * SPDX-License-Identifier: AGPL-3.0-only
 */

import { afterEach, describe, expect, it, vi } from "vitest";

describe("update checker during a match", () => {
  afterEach(() => {
    vi.restoreAllMocks();
    vi.unstubAllGlobals();
  });

  /** A fresh copy each time: a scheduled reload is remembered for the life of the page. */
  const load = async () => {
    vi.resetModules();
    return await import("#init/init-update-checker");
  };

  it("waits for the match to end, then reloads once per build", async () => {
    const { handleUpdateAvailable, setUpdateReloadBlocker } = await load();
    const reload = vi.fn();
    const stored = new Map<string, string>();
    vi.stubGlobal("location", { ...window.location, reload });
    vi.stubGlobal("sessionStorage", {
      getItem: (k: string) => stored.get(k) ?? null,
      setItem: (k: string, v: string) => void stored.set(k, v),
    });
    vi.spyOn(document, "hidden", "get").mockReturnValue(true);
    let live = true;
    setUpdateReloadBlocker(() => live);

    handleUpdateAvailable("build-a");
    expect(reload).not.toHaveBeenCalled();
    expect(stored.size).toBe(0);

    live = false;
    handleUpdateAvailable("build-a");
    expect(reload).toHaveBeenCalledTimes(1);
  });

  it("still takes a newer build after refusing one it already reloaded for", async () => {
    const { handleUpdateAvailable } = await load();
    const reload = vi.fn();
    vi.stubGlobal("location", { ...window.location, reload });
    vi.stubGlobal("sessionStorage", { getItem: () => "build-a", setItem: () => {} });
    vi.spyOn(document, "hidden", "get").mockReturnValue(true);

    handleUpdateAvailable("build-a");
    handleUpdateAvailable("build-b");
    expect(reload).toHaveBeenCalledTimes(1);
  });
});
