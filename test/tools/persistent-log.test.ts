/*
 * SPDX-FileCopyrightText: 2024-2026 Pagefault Games
 * SPDX-License-Identifier: AGPL-3.0-only
 */

import {
  createIdbLogStorage,
  formatPreviousSessions,
  LogPersister,
  type LogStorage,
  MAX_ATTACHED_CHARS,
  MAX_SESSION_AGE_MS,
  MAX_SESSION_CHARS,
  redactSecrets,
  type StoredSession,
  sessionsToPrune,
  trimToTail,
} from "#utils/persistent-log";
import { afterEach, describe, expect, it, vi } from "vitest";

const session = (started: number, text: string, lastWrite = started): StoredSession => ({
  started,
  lastWrite,
  size: text.length,
  text,
});

const memoryStorage = (initial: StoredSession[] = [], failPut = false) => {
  const map = new Map(initial.map(s => [s.started, s]));
  const storage: LogStorage = {
    put: async s => {
      if (failPut) {
        throw new Error("quota");
      }
      map.set(s.started, s);
    },
    getMeta: async () => [...map.values()].map(({ text: _t, ...m }) => m),
    get: async k => map.get(k),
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
    const s = (age: number, size: number): StoredSession => session(now - age, "x".repeat(size));
    expect(sessionsToPrune([s(0, 10), s(MAX_SESSION_AGE_MS + 1, 10)], now)).toEqual([now - MAX_SESSION_AGE_MS - 1]);
    expect(sessionsToPrune([s(300, 60), s(200, 60), s(100, 60)], now, 130)).toEqual([now - 300]);
    expect(sessionsToPrune([s(MAX_SESSION_AGE_MS * 2, 999)], now, 1)).toEqual([]);
  });

  it("a restarted session finds the previous one, and writes only when something was logged", async () => {
    const { map, storage } = memoryStorage([session(1000, "old line")]);
    let text = "first";
    const p = new LogPersister(storage, () => text, 2000);
    await p.start();
    p.stop();
    expect(p.getPrevious()).toEqual([session(1000, "old line")]);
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
    storage.getMeta = () => Promise.reject(new Error("blocked"));
    const p = new LogPersister(storage, () => "x", 5);
    await expect(p.start()).resolves.toBeUndefined();
    p.stop();
    p.markDirty();
    await expect(p.flush()).resolves.toBeUndefined();
  });

  it("labels each previous session in the report and adds nothing when there is none", () => {
    expect(formatPreviousSessions([])).toBe("");
    const block = formatPreviousSessions([session(Date.UTC(2026, 11, 9, 12), "boom")]);
    expect(block).toContain("EARLIER SESSION");
    expect(block).toContain("2026-12-09T12:00:00.000Z");
    expect(block).toContain("boom");
  });

  it("attaches three previous sessions inside the total cap, newest first", async () => {
    const big = (c: string) => `${`${c.repeat(99)}\n`.repeat(4000)}`; // ~400 KB each
    const t = Date.now() - 10_000;
    const { storage } = memoryStorage([
      session(t + 1, big("a")),
      session(t + 2, big("b")),
      session(t + 3, big("c")),
      session(t + 4, big("d")),
    ]);
    const p = new LogPersister(storage, () => "", t + 100);
    await p.start();
    p.stop();
    const prev = p.getPrevious();
    expect(prev.map(s => s.started)).toEqual([t + 4, t + 3, t + 2]);
    const block = formatPreviousSessions(prev);
    expect(block.match(/EARLIER SESSION/g)).toHaveLength(3);
    expect(block.length).toBeLessThan(MAX_ATTACHED_CHARS + 1000);
    for (const c of ["b", "c", "d"]) {
      expect(block).toContain(c.repeat(99));
    }
  });

  it("stores the session tail with secrets removed, and never more than the session cap", async () => {
    const { map, storage } = memoryStorage();
    const secret = "Client Session: sessionId=Zq8XvK2mP0aLr4TnB7yUc1HdE5wFgJ9s token=abc.def.ghi";
    const p = new LogPersister(
      storage,
      () => `${"y".repeat(MAX_SESSION_CHARS + 50)}\n${secret}\nmail me@example.com Authorization: Bearer tok123.abc`,
      7,
    );
    p.markDirty();
    await p.flush();
    const stored = map.get(7)!;
    expect(stored.text.length).toBeLessThanOrEqual(MAX_SESSION_CHARS);
    expect(stored.size).toBe(stored.text.length);
    for (const leak of ["Zq8XvK2mP0aLr4TnB7yUc1HdE5wFgJ9s", "abc.def.ghi", "me@example.com", "tok123"]) {
      expect(stored.text).not.toContain(leak);
    }
    expect(redactSecrets("plain line")).toBe("plain line");
  });

  it("redacts Basic credentials and hyphenated keys, and keeps the cap when redaction makes text longer", async () => {
    for (const leak of ["authorization=Basic dXNlcjpwYXNz", "x-session-id: SECRET1", "session-id=SECRET2"]) {
      const out = redactSecrets(leak);
      expect(out).not.toMatch(/dXNlcjpwYXNz|SECRET1|SECRET2/);
    }
    const { map, storage } = memoryStorage();
    const p = new LogPersister(storage, () => "a@b.co ".repeat(100_000), 9);
    p.markDirty();
    await p.flush();
    expect(map.get(9)!.text.length).toBeLessThanOrEqual(MAX_SESSION_CHARS);
  });
});

describe("createIdbLogStorage", () => {
  afterEach(() => vi.unstubAllGlobals());

  it("opens one connection for every put, getAll and remove", async () => {
    let opens = 0;
    const objectStore = {
      put: () => ({}) as IDBRequest,
      getAll: () => ({}) as IDBRequest,
      get: () => ({}) as IDBRequest,
      delete: () => ({}) as IDBRequest,
    };
    // Every request succeeds as soon as its onsuccess handler is set.
    const settle = (o: object) =>
      new Proxy(o, {
        set(t, k, v) {
          if (k === "onsuccess") {
            queueMicrotask(v);
          }
          return Reflect.set(t, k, v);
        },
      });
    for (const k of ["put", "getAll", "get", "delete"] as const) {
      const fn = objectStore[k];
      objectStore[k] = () => settle(fn()) as IDBRequest;
    }
    const db: Record<string, unknown> = { transaction: () => ({ objectStore: () => objectStore }) };
    vi.stubGlobal("indexedDB", {
      open: () => {
        opens++;
        return settle({ result: db });
      },
    });
    const storage = createIdbLogStorage()!;
    await storage.put(session(1, "a"));
    await storage.getMeta();
    await storage.get(1);
    await storage.remove([1]);
    expect(opens).toBe(1);
    // The browser closing the connection means the next call opens a fresh one.
    (db.onclose as () => void)();
    await storage.getMeta();
    expect(opens).toBe(2);
  });
});
