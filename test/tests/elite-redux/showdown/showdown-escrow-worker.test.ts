/*
 * SPDX-FileCopyrightText: 2024-2026 Pagefault Games
 * SPDX-License-Identifier: AGPL-3.0-only
 */

// SQLite-backed tests of the er-save-api Showdown routes: the D1 writes themselves (concurrent
// reports, one-time payouts, retries, stale locks), which the pure escrow tests cannot reach.

import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { DatabaseSync, type SQLInputValue } from "node:sqlite";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import saveWorker from "../../../../workers/er-save-api/src/index";

const schema = readFileSync(resolve(process.cwd(), "workers/er-save-api/schema.sql"), "utf8");
const secret = "showdown-worker-test-secret";

/** Holds the first `count` matching reads until each has a partner, so two requests interleave. */
let hold: { sql: string; count: number; waiting?: (() => void) | undefined } | null = null;
let failBatchContaining: string | null = null;

class Statement {
  public constructor(
    private readonly database: DatabaseSync,
    public readonly sql: string,
    private readonly bindings: SQLInputValue[] = [],
  ) {}

  public bind(...values: unknown[]): Statement {
    return new Statement(this.database, this.sql, values as SQLInputValue[]);
  }

  public async first(): Promise<unknown> {
    const row = this.database.prepare(this.sql).get(...this.bindings) ?? null;
    if (hold && hold.count > 0 && this.sql.startsWith(hold.sql)) {
      hold.count--;
      const release = hold.waiting;
      if (release) {
        hold.waiting = undefined;
        release();
      } else {
        const gate = hold;
        await new Promise<void>(done => {
          gate.waiting = done;
        });
      }
    }
    return row;
  }

  public async all(): Promise<{ results: unknown[] }> {
    return { results: this.database.prepare(this.sql).all(...this.bindings) };
  }

  public async run() {
    return this.execute();
  }

  public execute() {
    const result = this.database.prepare(this.sql).run(...this.bindings);
    return { success: true, meta: { changes: Number(result.changes) } };
  }
}

let sqlite: DatabaseSync;
let now: number;

const DB = {
  prepare: (sql: string) => new Statement(sqlite, sql),
  batch: async (statements: Statement[]) => {
    if (failBatchContaining && statements.some(s => s.sql.includes(failBatchContaining!))) {
      failBatchContaining = null;
      throw new Error("injected batch failure");
    }
    sqlite.exec("BEGIN IMMEDIATE");
    try {
      const results = statements.map(s => s.execute());
      sqlite.exec("COMMIT");
      return results;
    } catch (error) {
      sqlite.exec("ROLLBACK");
      throw error;
    }
  },
};
const env = { DB, SESSION_SECRET: secret, SHOWDOWN_GRANT_SECRET: "grant" } as never;

async function token(username: string): Promise<string> {
  const body = Buffer.from(JSON.stringify({ uid: 1, u: username, iat: 1 })).toString("base64url");
  const key = await crypto.subtle.importKey(
    "raw",
    new TextEncoder().encode(secret),
    { name: "HMAC", hash: "SHA-256" },
    false,
    ["sign"],
  );
  const signature = await crypto.subtle.sign("HMAC", key, new TextEncoder().encode(body));
  return `${body}.${Buffer.from(signature).toString("base64url")}`;
}

async function call(user: string, path: string, body?: unknown, headers: Record<string, string> = {}) {
  const request = new Request(`https://save.test${path}`, {
    method: body === undefined ? "GET" : "POST",
    headers: { Authorization: await token(user), ...headers },
    body: body === undefined ? null : JSON.stringify(body),
  });
  const res = await saveWorker.fetch(request, env);
  const raw = await res.text();
  return { status: res.status, body: raw.startsWith("{") ? JSON.parse(raw) : raw };
}

const stake = (speciesId: number) => ({ speciesId, shiny: false, variant: 0, erBlackShiny: false, cost: 3 });
const register = (matchId: string) =>
  call("Ann", "/showdown/match", {
    matchId,
    hostUid: "Ann",
    guestUid: "Bob",
    hostStake: stake(1),
    guestStake: stake(4),
  });
const enter = (user: string, matchId = "m1") => call(user, "/showdown/battle-entered", { matchId });
const report = (user: string, winner: "host" | "guest", matchId = "m1") =>
  call(user, "/showdown/result", { matchId, winner, reason: "victory" });
const rank = (user: string, winner: "host" | "guest") =>
  call(user, "/showdown/rank/result", { matchId: "r1", hostUid: "Ann", guestUid: "Bob", winner });
const pending = async (user: string) => (await call(user, "/showdown/pending")).body.items as unknown[];
const all = (sql: string) => sqlite.prepare(sql).all() as Record<string, unknown>[];
const HOUR = 60 * 60_000;

beforeEach(() => {
  sqlite = new DatabaseSync(":memory:");
  sqlite.exec(schema);
  hold = null;
  failBatchContaining = null;
  now = Date.parse("2026-12-01T00:00:00Z");
  // Each test starts in a later rate-limit window than the last.
  vi.spyOn(Date, "now").mockImplementation(() => now);
});
afterEach(() => {
  sqlite.close();
});

describe("Showdown stake", () => {
  it("cannot be taken by one player pinging and reporting alone", async () => {
    await register("m1");
    await enter("Ann");
    await report("Ann", "host");
    now += 3 * HOUR;
    expect(await pending("Bob")).toEqual([]);
    expect((await report("Ann", "host")).body.resolution).toBe("pending");
    expect(await pending("Ann")).toEqual([]);
  });

  it("goes to a lone survivor only after longer than any battle", async () => {
    await register("m1");
    await enter("Ann");
    await enter("Bob");
    await report("Ann", "host");
    now += 10 * 60_000;
    expect(await pending("Bob")).toEqual([]);
    now += 2 * HOUR;
    expect(await pending("Bob")).toHaveLength(1);
  });

  it("is released from a match nothing can settle, but not from a young one", async () => {
    await register("m1");
    now += HOUR;
    expect((await register("m2")).status).toBe(409);
    now += 6 * HOUR;
    expect((await register("m3")).status).toBe(200);
    expect(all("SELECT state FROM showdown_matches WHERE id = 'm1'")).toEqual([{ state: "void" }]);
  });

  it.each([
    ["agreeing", "host", "settled", 2],
    ["conflicting", "guest", "void", 0],
  ] as const)("keeps both of two simultaneous %s reports", async (_, bobSays, state, rows) => {
    await register("m1");
    hold = { sql: "SELECT * FROM showdown_matches WHERE id", count: 4 };
    await Promise.all([report("Ann", "host"), report("Bob", bobSays)]);
    expect(all("SELECT state FROM showdown_matches")).toEqual([{ state }]);
    expect(all("SELECT * FROM showdown_settlements")).toHaveLength(rows);
    expect(all("SELECT * FROM showdown_stake_holds")).toEqual([]);
  });
});

describe("tournament grant", () => {
  it("delivers every reward of a pool exactly once", async () => {
    const reward = { uid: "Ann", mutation: { kind: "grantCandy", speciesId: 1, candy: 5 } };
    const grant = () =>
      call(
        "Ann",
        "/showdown/tournament-grant",
        { tournamentId: "t", grants: [reward, reward] },
        { "X-Grant-Auth": "grant" },
      );
    // Both deliveries check for earlier rows before either writes.
    hold = { sql: "SELECT COUNT(*) AS c FROM showdown_settlements", count: 2 };
    const [first, second] = await Promise.all([grant(), grant()]);
    expect(first.body.delivered + second.body.delivered).toBe(2);
    expect(await pending("Ann")).toHaveLength(2);
  });

  it("accepts a prize push larger than a player request", async () => {
    const grants = Array.from({ length: 100 }, (_, speciesId) => ({
      uid: "Ann",
      mutation: { kind: "grantCandy", speciesId, candy: 5, note: "x".repeat(60) },
    }));
    expect(JSON.stringify(grants).length).toBeGreaterThan(10_000);
    const res = await call(
      "Ann",
      "/showdown/tournament-grant",
      { tournamentId: "big", grants },
      {
        "X-Grant-Auth": "grant",
      },
    );
    expect(res.status).toBe(200);
    expect(res.body.delivered).toBe(100);
  });
});

describe("ranked result", () => {
  const ladder = () => all("SELECT uid, segments, streak FROM showdown_ranks ORDER BY uid");

  it.each([
    ["agreeing", "host", "settled", 2],
    ["conflicting", "guest", "void", 0],
  ] as const)("keeps both of two simultaneous %s reports", async (_, bobSays, state, rows) => {
    await call("Ann", "/showdown/rank");
    hold = { sql: "SELECT * FROM showdown_rank_matches WHERE id", count: 4 };
    await Promise.all([rank("Ann", "host"), rank("Bob", bobSays)]);
    expect(all("SELECT state FROM showdown_rank_matches")).toEqual([{ state }]);
    expect(ladder()).toHaveLength(rows);
    expect(all("SELECT * FROM showdown_rank_events")).toHaveLength(rows / 2);
  });

  it("is applied once on the resend after the ladder write failed", async () => {
    await call("Ann", "/showdown/rank");
    await rank("Ann", "host");
    failBatchContaining = "showdown_ranks";
    expect((await rank("Bob", "host")).status).toBe(500);
    expect((await rank("Bob", "host")).body.resolution).toBe("settled");
    await rank("Bob", "host");
    expect(ladder()).toMatchObject([
      { uid: "Ann", streak: 1 },
      { uid: "Bob", streak: 0 },
    ]);
    expect(all("SELECT wins FROM showdown_rank_opponents WHERE uid = 'Ann'")).toEqual([{ wins: 1 }]);
    expect(all("SELECT * FROM showdown_rank_events")).toHaveLength(1);
  });

  it("is finished by the next rank fetch when nobody resends", async () => {
    await call("Ann", "/showdown/rank");
    await rank("Ann", "host");
    failBatchContaining = "showdown_ranks";
    expect((await rank("Bob", "host")).status).toBe(500);
    expect((await call("Bob", "/showdown/rank")).body.pendingEvents).toMatchObject([{ won: false }]);
    expect((await call("Ann", "/showdown/rank")).body.pendingEvents).toMatchObject([{ won: true }]);
    expect(all("SELECT state FROM showdown_rank_matches")).toEqual([{ state: "settled" }]);
    expect(all("SELECT wins FROM showdown_rank_opponents WHERE uid = 'Ann'")).toEqual([{ wins: 1 }]);
  });
});

describe("account names", () => {
  it("refuses the organizer name of password-made tournaments", async () => {
    const res = await saveWorker.fetch(
      new Request("https://save.test/account/register", { method: "POST", body: "username=Editor&password=secret123" }),
      env,
    );
    expect(res.status).toBe(400);
  });
});
