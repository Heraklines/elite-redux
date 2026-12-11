/*
 * SPDX-FileCopyrightText: 2024-2026 Pagefault Games
 *
 * SPDX-License-Identifier: AGPL-3.0-only
 */

// =============================================================================
// Rolling local copy of the console log, so Send Logs after a freeze + reload can still
// include the session that froze. Stored in IndexedDB (never localStorage: save data lives
// there and its ~5 MB quota must not be eaten by logs). Bounded, throttled, never throws.
// Pure helpers + a storage-adapter class so it is unit-testable without a browser.
// =============================================================================

/** Largest log text kept per session (tail only): ~500 KB. */
export const MAX_SESSION_CHARS = 500_000;
/** Total size across all stored sessions before the oldest are pruned. */
export const MAX_TOTAL_CHARS = 25_000_000;
/** Sessions older than this are dropped. */
export const MAX_SESSION_AGE_MS = 3 * 24 * 60 * 60 * 1000;
/** Most of the previous session that is attached to a report (tail), to stay inside the upload limit. */
export const MAX_ATTACHED_CHARS = 200_000;
const WRITE_INTERVAL_MS = 5000;

export interface StoredSession {
  /** Session start, ms since epoch (also the key). */
  started: number;
  text: string;
}

export interface LogStorage {
  put(session: StoredSession): Promise<void>;
  getAll(): Promise<StoredSession[]>;
  remove(started: number[]): Promise<void>;
}

/** Keep the last `max` characters, cutting at a line start when possible. */
export function trimToTail(text: string, max: number): string {
  if (text.length <= max) {
    return text;
  }
  const tail = text.slice(text.length - max);
  const nl = tail.indexOf("\n");
  return nl >= 0 && nl < tail.length - 1 ? tail.slice(nl + 1) : tail;
}

/** Keys of the sessions to delete: too old, then oldest first until the total fits. The newest is always kept. */
export function sessionsToPrune(
  sessions: readonly StoredSession[],
  now: number,
  maxTotal = MAX_TOTAL_CHARS,
  maxAge = MAX_SESSION_AGE_MS,
): number[] {
  const byNewest = [...sessions].sort((a, b) => b.started - a.started);
  const drop: number[] = [];
  let total = 0;
  byNewest.forEach((s, i) => {
    total += s.text.length;
    if (i > 0 && (now - s.started > maxAge || total > maxTotal)) {
      drop.push(s.started);
      total -= s.text.length;
    }
  });
  return drop;
}

/** The labelled block that goes into a report, or "" when there is nothing from before. */
export function formatPreviousSession(prev: StoredSession | null): string {
  if (!prev?.text) {
    return "";
  }
  const started = new Date(prev.started).toISOString();
  return `\n\n----- PREVIOUS SESSION (before the last reload), started ${started} -----\n${trimToTail(prev.text, MAX_ATTACHED_CHARS)}`;
}

export class LogPersister {
  private dirty = false;
  private previous: StoredSession | null = null;
  private timer: ReturnType<typeof setInterval> | null = null;

  constructor(
    private readonly storage: LogStorage,
    private readonly getText: () => string,
    private readonly started: number = Date.now(),
  ) {}

  /** Load the previous session, prune old data, start the throttled writer. Never throws. */
  async start(): Promise<void> {
    try {
      const all = await this.storage.getAll();
      await this.storage.remove(sessionsToPrune(all, Date.now()));
      this.previous = all.filter(s => s.started < this.started && s.text).sort((a, b) => b.started - a.started)[0] ?? null;
    } catch {
      // storage unavailable (private mode, quota): logging just stays in memory
    }
    this.timer = setInterval(() => void this.flush(), WRITE_INTERVAL_MS);
  }

  markDirty(): void {
    this.dirty = true;
  }

  getPrevious(): StoredSession | null {
    return this.previous;
  }

  /** Write the current tail if anything was logged since the last write. Never throws. */
  async flush(): Promise<void> {
    if (!this.dirty) {
      return;
    }
    this.dirty = false;
    try {
      await this.storage.put({ started: this.started, text: trimToTail(this.getText(), MAX_SESSION_CHARS) });
    } catch {
      // ignore: the next tick retries only if more is logged
    }
  }

  stop(): void {
    if (this.timer) {
      clearInterval(this.timer);
      this.timer = null;
    }
  }
}

const DB_NAME = "er-logs";
const STORE = "sessions";

function req<T>(r: IDBRequest<T>): Promise<T> {
  return new Promise((resolve, reject) => {
    r.onsuccess = () => resolve(r.result);
    r.onerror = () => reject(r.error);
  });
}

/** IndexedDB-backed storage, or null where IndexedDB does not exist (tests, some private modes). */
export function createIdbLogStorage(): LogStorage | null {
  if (typeof indexedDB === "undefined") {
    return null;
  }
  // One connection for the whole session; a failed open is retried on the next call.
  let db: Promise<IDBDatabase> | null = null;
  const open = (): Promise<IDBDatabase> => {
    db ??= new Promise<IDBDatabase>((resolve, reject) => {
      const r = indexedDB.open(DB_NAME, 1);
      r.onupgradeneeded = () => r.result.createObjectStore(STORE, { keyPath: "started" });
      r.onsuccess = () => resolve(r.result);
      r.onerror = () => reject(r.error);
    }).catch(e => {
      db = null;
      throw e;
    });
    return db;
  };
  const store = async (mode: IDBTransactionMode) => (await open()).transaction(STORE, mode).objectStore(STORE);
  return {
    put: async s => void (await req((await store("readwrite")).put(s))),
    getAll: async () => (await req((await store("readonly")).getAll())) as StoredSession[],
    remove: async keys => {
      const os = await store("readwrite");
      await Promise.all(keys.map(k => req(os.delete(k))));
    },
  };
}

let persister: LogPersister | null = null;

/** Start persisting `getText()` for this session. Safe to call once at boot; a no-op without IndexedDB. */
export function startLogPersistence(getText: () => string): void {
  try {
    const storage = createIdbLogStorage();
    if (persister || !storage) {
      return;
    }
    persister = new LogPersister(storage, getText);
    void persister.start();
    // Last chance to save what happened right before a freeze/close.
    if (typeof document !== "undefined") {
      document.addEventListener("visibilitychange", () => {
        if (document.visibilityState === "hidden") {
          void persister?.flush();
        }
      });
    }
  } catch {
    persister = null;
  }
}

export function markLogDirty(): void {
  persister?.markDirty();
}

/** The previous session's log as a labelled report block, or "". */
export function previousSessionBlock(): string {
  return formatPreviousSession(persister?.getPrevious() ?? null);
}
