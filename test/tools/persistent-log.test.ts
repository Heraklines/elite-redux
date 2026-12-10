/*
 * SPDX-FileCopyrightText: 2024-2026 Pagefault Games
 * SPDX-License-Identifier: AGPL-3.0-only
 */

import {
  formatPreviousSession,
  type LogStorage,
  LogPersister,
  MAX_SESSION_AGE_MS,
  sessionsToPrune,
  type StoredSession,
  trimToTail,
} from "#utils/persistent-log";
import { describe, expect, it } from "vitest";

const memoryStorage = (initial: StoredSession[] = [], failPut = false) => {
  const map = new Map(initial.map(s => [s.started, s]));
  const storage: LogStorage = {
    put: async s => {
      if (failPut) {
        throw new Error("quota");
      }
      map.set(s.started, s);
    },
    getAll: async () => [...map.values()],
    remove: async keys => keys.forEach(k => map.delete(k)),
  };
  return { map, storage };
};

describe("persistent log ring buffer", () => {
  it("keeps only the tail, starting at a whole line", () => {
    expect(trimToTail("a\nb\nc", 100)).toBe("a\nb\nc");
    expect(trimToTail("aaaa\nbbbb\ncccc", 8)).toBe("cccc");
    expect(trimToTail("x".repeat(50), 10)).toBe("x".repeat(10));
  });

  it("prunes sessions older than the age limit and oldest-first past the size cap, never the newest", () => {
    const now = 10_000_000_000;
    const s = (age: number, size: number): StoredSession => ({ started: now - age, text: "x".repeat(size) });
    expect(sessionsToPrune([s(0, 10), s(MAX_SESSION_AGE_MS + 1, 10)], now)).toEqual([now - MAX_SESSION_AGE_MS - 1]);
    expect(sessionsToPrune([s(300, 60), s(200, 60), s(100, 60)], now, 130)).toEqual([now - 300]);
    expect(sessionsToPrune([s(MAX_SESSION_AGE_MS * 2, 999)], now, 1)).toEqual([]);
  });

  it("a restarted session finds the previous one, and writes only when something was logged", async () => {
    const { map, storage } = memoryStorage([{ started: 1000, text: "old line" }]);
    let text = "first";
    const p = new LogPersister(storage, () => text, 2000);
    await p.start();
    p.stop();
    expect(p.getPrevious()).toEqual({ started: 1000, text: "old line" });
    await p.flush();
    expect(map.has(2000)).toBe(false); // nothing logged yet: no write
    p.markDirty();
    await p.flush();
    expect(map.get(2000)?.text).toBe("first");
    text = "second";
    await p.flush();
    expect(map.get(2000)?.text).toBe("first"); // not dirty: throttled
  });

  it("a failing store never throws", async () => {
    const { storage } = memoryStorage([], true);
    storage.getAll = () => Promise.reject(new Error("blocked"));
    const p = new LogPersister(storage, () => "x", 5);
    await expect(p.start()).resolves.toBeUndefined();
    p.stop();
    p.markDirty();
    await expect(p.flush()).resolves.toBeUndefined();
  });

  it("labels the previous session in the report and adds nothing when there is none", () => {
    expect(formatPreviousSession(null)).toBe("");
    const block = formatPreviousSession({ started: Date.UTC(2026, 11, 9, 12), text: "boom" });
    expect(block).toContain("PREVIOUS SESSION");
    expect(block).toContain("2026-12-09T12:00:00.000Z");
    expect(block).toContain("boom");
  });
});
