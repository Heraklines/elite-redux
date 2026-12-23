import { beforeAll, describe, expect, it, vi } from "vitest";
import type { Caller, TournamentEnv } from "../../../../workers/er-telemetry/src/tournament-routes";
import { SqliteD1 } from "./sqlite-d1";

const ADMIN: Caller = { uid: 1, u: "admin" };
const player = (u: string): Caller => ({ uid: 100, u });

// The module creates its tables once per isolate, so this file takes a fresh copy of it.
let handleTournamentRoute: typeof import("../../../../workers/er-telemetry/src/tournament-routes").handleTournamentRoute;
beforeAll(async () => {
  vi.resetModules();
  ({ handleTournamentRoute } = await import("../../../../workers/er-telemetry/src/tournament-routes"));
});
const db = new SqliteD1();
const env: TournamentEnv = { DB: db, TOURNAMENT_ADMIN_UIDS: "1" };

async function call(path: string, caller: Caller, body?: unknown): Promise<any> {
  const url = new URL(`https://x${path}`);
  const request = new Request(url, body ? { method: "POST", body: JSON.stringify(body) } : { method: "GET" });
  const res = await handleTournamentRoute(url, request, caller, env, {});
  return { status: res!.status, ...((await res!.json()) as object) };
}

const board = async (id: string) => (await call(`/tournament/bracket?id=${id}`, ADMIN)).tournament;

async function cup(id: string, players: string[]): Promise<void> {
  db.before = () => {};
  await call("/tournament/create", ADMIN, { id, name: id, maxEntrants: 16 });
  for (const p of players) {
    await call("/tournament/register", player(p), { id, presetName: `${p}-team` });
  }
}

/** Hold the first bracket write until `other` has run to completion. */
async function interleave(first: () => Promise<unknown>, other: () => Promise<unknown>): Promise<void> {
  let ran = false;
  db.before = async sql => {
    if (!ran && sql.startsWith("UPDATE tournaments SET name")) {
      ran = true;
      await other();
    }
  };
  await first();
  expect(ran).toBe(true);
}

describe("tournament bracket writes", () => {
  it("keeps both results when two matches report at once", async () => {
    await cup("two", ["a", "b", "c", "d"]);
    await call("/tournament/close-registration", ADMIN, { id: "two" });
    const [m0, m1] = (await board("two")).bracket.rounds[0];
    const report = (match: any, by: string) =>
      call("/tournament/result", player(by), { tournamentId: "two", matchId: match.id, winner: match.a });
    await report(m0, m0.a);
    await report(m1, m1.a);

    await interleave(
      () => report(m0, m0.b),
      () => report(m1, m1.b),
    );

    const after = (await board("two")).bracket.rounds;
    expect(after[0].map((m: any) => m.winner)).toEqual([m0.a, m1.a]);
    expect([after[1][0].a, after[1][0].b].sort()).toEqual([m0.a, m1.a].sort());
  });

  it("keeps both a presence ping and a result", async () => {
    await cup("ping", ["a", "b", "c", "d"]);
    await call("/tournament/close-registration", ADMIN, { id: "ping" });
    const [m0, m1] = (await board("ping")).bracket.rounds[0];
    await call("/tournament/result", player(m0.a), { tournamentId: "ping", matchId: m0.id, winner: m0.a });
    const before = JSON.stringify((await board("ping")).bracket.rounds[0][1]);

    await interleave(
      () => call("/tournament/ping", player(m1.a), { id: "ping" }),
      () => call("/tournament/result", player(m0.b), { tournamentId: "ping", matchId: m0.id, winner: m0.a }),
    );

    const [after0, after1] = (await board("ping")).bracket.rounds[0];
    expect(after0.winner).toBe(m0.a);
    expect(JSON.stringify(after1)).not.toBe(before);
  });

  it("stays in registration when a seed write fails", async () => {
    await cup("seeds", ["a", "b"]);
    db.before = sql => {
      if (sql.startsWith("UPDATE tournament_entrants SET seed=?3")) {
        throw new Error("disk full");
      }
    };
    await expect(call("/tournament/close-registration", ADMIN, { id: "seeds" })).rejects.toThrow("disk full");
    db.before = () => {};
    expect((await board("seeds")).state).toBe("registration");
  });

  it.each([
    ["drops out", () => call("/tournament/withdraw", player("c"), { id: "drops out" }), "a b"],
    ["joins", () => call("/tournament/register", player("d"), { id: "joins", presetName: "d-team" }), "a b c d"],
  ])("brackets exactly the field when a player %s during the close", async (id, change, field) => {
    await cup(id, ["a", "b", "c"]);
    await interleave(() => call("/tournament/close-registration", ADMIN, { id }), change);
    const t = await board(id);
    const seated = t.bracket.rounds[0].flatMap((m: any) => [m.a, m.b]).filter(Boolean);
    expect(seated.sort().join(" ")).toBe(field);
    expect(
      t.entrants
        .map((e: any) => e.participant)
        .sort()
        .join(" "),
    ).toBe(field);
  });

  it("takes a burst of simultaneous sign-ups", async () => {
    await cup("burst", []);
    const players = Array.from({ length: 16 }, (_, i) => `p${i}`);
    const joins = await Promise.all(
      players.map(p => call("/tournament/register", player(p), { id: "burst", presetName: `${p}-team` })),
    );
    expect(joins.map(j => j.status)).toEqual(players.map(() => 200));
  });

  it("grants nothing from a community row that already had a pool", async () => {
    await cup("old", ["a", "b"]);
    env.grantSink = async (_id, settlements) => ({ ok: true, delivered: settlements.length });
    await call("/tournament/close-registration", ADMIN, { id: "old" });
    const [match] = (await board("old")).bracket.rounds[0];
    for (const p of ["a", "b"]) {
      await call("/tournament/result", player(p), { tournamentId: "old", matchId: match.id, winner: "a" });
    }
    expect((await board("old")).state).toBe("complete");
    const pool = JSON.stringify([{ place: "champion", mutations: [{ kind: "grantCandy", speciesId: 25, candy: 5 }] }]);
    await db.prepare("UPDATE tournaments SET community=1, reward_pool_json=?1 WHERE id='old'").bind(pool).run();
    const res = await call("/tournament/grant-rewards", ADMIN, { id: "old" });
    expect(res.status).toBe(200);
    expect(res.granted).toEqual([]);
  });

  it("delivers a failed prize on the next bracket read", async () => {
    let attempts = 0;
    env.grantSink = async (_id, settlements) => ({ ok: ++attempts > 1, delivered: settlements.length });
    db.before = () => {};
    const rewardPool = [{ place: "champion", mutations: [{ kind: "grantCandy", speciesId: 25, candy: 5 }] }];
    await call("/tournament/create", ADMIN, { id: "prize", name: "prize", maxEntrants: 2, rewardPool });
    for (const p of ["a", "b"]) {
      await call("/tournament/register", player(p), { id: "prize", presetName: `${p}-team` });
    }
    const [match] = (await board("prize")).bracket.rounds[0];
    for (const p of ["a", "b"]) {
      await call("/tournament/result", player(p), { tournamentId: "prize", matchId: match.id, winner: "a" });
    }
    expect(attempts).toBe(1);

    expect((await board("prize")).rewardsGranted).toBe(true);
    await board("prize");
    expect(attempts).toBe(2);
  });
});
