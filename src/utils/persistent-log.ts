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
/** Sessions not written to for this long are dropped. */
export const MAX_SESSION_AGE_MS = 3 * 24 * 60 * 60 * 1000;
/** Most of the previous sessions, all together, that is attached to a report (tails), to stay inside the upload limit. */
export const MAX_ATTACHED_CHARS = 200_000;
/** Most earlier sessions attached to a report. */
export const MAX_ATTACHED_SESSIONS = 3;
const WRITE_INTERVAL_MS = 5000;

/** What is kept about a session without its text, so boot never has to read the logs themselves. */
export interface SessionMeta {
  /** Session start, ms since epoch (also the key). */
  started: number;
  /** Last time the text was written, ms since epoch. */
  lastWrite: number;
  /** Length of the stored text. */
  size: number;
}

export interface StoredSession extends SessionMeta {
  text: string;
}

export interface LogStorage {
  put(session: StoredSession): Promise<void>;
  getMeta(): Promise<SessionMeta[]>;
  get(started: number): Promise<StoredSession | undefined>;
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

/** Hide bearer tokens, token/session-id style values and email addresses before a log is stored. */
export function redactSecrets(text: string): string {
  return text
    .replace(/\b(Bearer|Basic)\s+[\w.~+/=-]+/gi, "$1 [redacted]")
    .replace(
      /("?(?:access[_-]?token|refresh[_-]?token|token|authorization|client[_-]?session[_-]?id|session[_-]?id|password)"?\s*[:=]\s*"?)(?!Bearer \[redacted\]|Basic \[redacted\])[^\s",&}]+/gi,
      "$1[redacted]",
    )
    .replace(/(?<![\w.%+-])[\w.%+-]{1,64}@[\w-]{1,63}(?:\.[\w-]{1,63})+/g, "[email]");
}

/** Keys of the sessions to delete: not written to for too long, then oldest first until the total fits. The newest is always kept. */
export function sessionsToPrune(
  sessions: readonly SessionMeta[],
  now: number,
  maxTotal = MAX_TOTAL_CHARS,
  maxAge = MAX_SESSION_AGE_MS,
): number[] {
  const byNewest = [...sessions].sort((a, b) => b.lastWrite - a.lastWrite);
  const drop: number[] = [];
  let total = 0;
  byNewest.forEach((s, i) => {
    total += s.size;
    if (i > 0 && (now - s.lastWrite > maxAge || total > maxTotal)) {
      drop.push(s.started);
      total -= s.size;
    }
  });
  return drop;
}

/** The labelled blocks that go into a report, newest session first, or "" when there is nothing from before. */
export function formatPreviousSessions(previous: readonly StoredSession[], maxTotal = MAX_ATTACHED_CHARS): string {
  let left = maxTotal;
  let out = "";
  previous.forEach((s, i) => {
    // Equal share of what is left, so a small session leaves room for the older ones.
    const text = trimToTail(s.text, Math.floor(left / (previous.length - i)));
    left -= text.length;
    out += `\n\n----- EARLIER SESSION, started ${new Date(s.started).toISOString()} -----\n${text}`;
  });
  return out;
}

export class LogPersister {
  private dirty = false;
  private previous: StoredSession[] = [];
  private timer: ReturnType<typeof setInterval> | null = null;

  constructor(
    private readonly storage: LogStorage,
    private readonly getText: () => string,
    private readonly started: number = Date.now(),
  ) {}

  /** Prune old data from the metadata, load the most recent earlier sessions, start the throttled writer. Never throws. */
  async start(): Promise<void> {
    try {
      const meta = await this.storage.getMeta();
      const drop = new Set(sessionsToPrune(meta, Date.now()));
      await this.storage.remove([...drop]);
      const keep = meta
        .filter(m => !drop.has(m.started) && m.started < this.started && m.size > 0)
        .sort((a, b) => b.lastWrite - a.lastWrite)
        .slice(0, MAX_ATTACHED_SESSIONS);
      const loaded = await Promise.all(keep.map(m => this.storage.get(m.started)));
      this.previous = loaded.filter((s): s is StoredSession => !!s?.text);
    } catch {
      // storage unavailable (private mode, quota): logging just stays in memory
    }
    this.timer = setInterval(() => void this.flush(), WRITE_INTERVAL_MS);
  }

  markDirty(): void {
    this.dirty = true;
  }

  getPrevious(): readonly StoredSession[] {
    return this.previous;
  }

  /** Write the current tail if anything was logged since the last write. Never throws. */
  async flush(): Promise<void> {
    if (!this.dirty) {
      return;
    }
    this.dirty = false;
    try {
      // Redact first: a replacement can be longer than what it hides, so trimming last keeps the cap.
      const text = trimToTail(redactSecrets(this.getText()), MAX_SESSION_CHARS);
      await this.storage.put({ started: this.started, lastWrite: Date.now(), size: text.length, text });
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
const META = "meta";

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
  // One connection for the whole session; a failed or closed connection is reopened on the next call.
  let db: Promise<IDBDatabase> | null = null;
  const open = (): Promise<IDBDatabase> => {
    db ??= new Promise<IDBDatabase>((resolve, reject) => {
      const r = indexedDB.open(DB_NAME, 2);
      r.onupgradeneeded = () => {
        // Version 1 kept whole unredacted logs with no metadata; they are short-lived, so start clean.
        if (r.result.objectStoreNames.contains(STORE)) {
          r.result.deleteObjectStore(STORE);
        }
        r.result.createObjectStore(STORE, { keyPath: "started" });
        r.result.createObjectStore(META, { keyPath: "started" });
      };
      let gaveUp = false;
      r.onsuccess = () => {
        const conn = r.result;
        if (gaveUp) {
          // This open was reported blocked and a newer one may exist; drop the late connection.
          conn.close();
          return;
        }
        conn.onclose = () => {
          db = null;
        };
        conn.onversionchange = () => {
          conn.close();
          db = null;
        };
        resolve(conn);
      };
      r.onerror = () => reject(r.error);
      r.onblocked = () => {
        gaveUp = true;
        reject(new Error("log db blocked"));
      };
    }).catch(e => {
      db = null;
      throw e;
    });
    return db;
  };
  const tx = async (mode: IDBTransactionMode) => (await open()).transaction([STORE, META], mode);
  return {
    put: async s => {
      const t = await tx("readwrite");
      const meta: SessionMeta = { started: s.started, lastWrite: s.lastWrite, size: s.size };
      await Promise.all([req(t.objectStore(STORE).put(s)), req(t.objectStore(META).put(meta))]);
    },
    getMeta: async () => (await req((await tx("readonly")).objectStore(META).getAll())) as SessionMeta[],
    get: async started =>
      (await req((await tx("readonly")).objectStore(STORE).get(started))) as StoredSession | undefined,
    remove: async keys => {
      const t = await tx("readwrite");
      await Promise.all(keys.flatMap(k => [req(t.objectStore(STORE).delete(k)), req(t.objectStore(META).delete(k))]));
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
  return formatPreviousSessions(persister?.getPrevious() ?? []);
}
