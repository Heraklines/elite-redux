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

  it("waits when a match starts during the grace period", async () => {
    const { handleUpdateAvailable, setUpdateReloadBlocker } = await load();
    const reload = vi.fn();
    const stored = new Map<string, string>();
    vi.stubGlobal("location", { ...window.location, reload });
    vi.stubGlobal("sessionStorage", {
      getItem: (k: string) => stored.get(k) ?? null,
      setItem: (k: string, v: string) => void stored.set(k, v),
    });
    vi.spyOn(document, "hidden", "get").mockReturnValue(false);
    vi.useFakeTimers();
    let live = false;
    setUpdateReloadBlocker(() => live);

    handleUpdateAvailable("build-a");
    live = true;
    vi.advanceTimersByTime(20_000);
    expect(reload).not.toHaveBeenCalled();
    expect(stored.get("er-update-reloaded-for")).toBeUndefined();

    live = false;
    handleUpdateAvailable("build-a");
    vi.advanceTimersByTime(20_000);
    expect(reload).toHaveBeenCalledTimes(1);
    vi.useRealTimers();
  });

  it("stays silent when the reload cannot be recorded", async () => {
    const { handleUpdateAvailable } = await load();
    const reload = vi.fn();
    vi.stubGlobal("location", { ...window.location, reload });
    vi.stubGlobal("sessionStorage", {
      getItem: () => null,
      setItem: () => {
        throw new Error("QuotaExceededError");
      },
    });
    vi.spyOn(document, "hidden", "get").mockReturnValue(false);
    const addBanner = vi.spyOn(document, "getElementById");

    handleUpdateAvailable("build-a");
    handleUpdateAvailable("build-a");
    expect(addBanner).not.toHaveBeenCalled();
    expect(reload).not.toHaveBeenCalled();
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
