import { afterEach, describe, expect, it, vi } from "vitest";
import {
  computeTimelineRevertResult,
  deleteAtPath,
  diffManagedJsonFile,
  fileKeyToCategory,
  timelineRevertCompanions,
} from "../../../../workers/er-editor-api/src/history";
import worker, { finalizeTimelineFile } from "../../../../workers/er-editor-api/src/index";

const NOW = Date.UTC(2026, 11, 10, 12);
const TIMELINE_PATH = "src/data/elite-redux/er-mode-timeline-overrides.json";
const BALANCE_PATH = "src/data/elite-redux/er-balance-tuning.json";

const env = {
  GITHUB_TOKEN: "test-github-token",
  GITHUB_REPO: "Heraklines/elite-redux",
  GITHUB_BRANCH: "feat/elite-redux-port",
  EDITOR_PASSWORD: "pw",
  ALLOWED_ORIGIN: "*",
};

function post(path: string, body: unknown) {
  return new Request(`https://er-editor-api.test${path}`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(body),
  });
}

/** Minimal in-memory GitHub (Contents + Git Data API) for the save routes. */
function fakeGitHub(files: Record<string, unknown>, opts: { refRacesBeforeSuccess?: number } = {}) {
  let races = opts.refRacesBeforeSuccess ?? 0;
  const blobs: string[] = [];
  const commits: Array<{ message: string; tree: string }> = [];
  const puts: string[] = [];
  const fetchMock = vi.fn(async (input: RequestInfo | URL, init?: RequestInit) => {
    const url = new URL(String(input));
    const method = init?.method ?? "GET";
    const path = url.pathname.replace(`/repos/${env.GITHUB_REPO}`, "");
    const ok = (body: unknown, status = 200) =>
      new Response(JSON.stringify(body), { status, headers: { "Content-Type": "application/json" } });
    if (path.startsWith("/git/ref/heads/")) {
      return ok({ object: { sha: "head1" } });
    }
    if (path === "/git/commits/head1") {
      return ok({ tree: { sha: "tree1" } });
    }
    if (path.startsWith("/contents/")) {
      const filePath = decodeURIComponent(path.slice("/contents/".length));
      if (method === "PUT") {
        puts.push(filePath);
        return ok({ commit: { sha: "put1", html_url: "https://github.test/put1" } });
      }
      if (!(filePath in files)) {
        return ok({ message: "Not Found" }, 404);
      }
      const content = Buffer.from(JSON.stringify(files[filePath])).toString("base64");
      return ok({ sha: `sha-${filePath}`, content, encoding: "base64" });
    }
    if (path === "/git/blobs" && method === "POST") {
      blobs.push(JSON.parse(String(init?.body)).content);
      return ok({ sha: `blob${blobs.length}` }, 201);
    }
    if (path === "/git/trees" && method === "POST") {
      return ok({ sha: "tree2" }, 201);
    }
    if (path === "/git/commits" && method === "POST") {
      const body = JSON.parse(String(init?.body));
      commits.push({ message: body.message, tree: body.tree });
      return ok({ sha: `commit${commits.length}`, html_url: `https://github.test/commit${commits.length}` }, 201);
    }
    if (path.startsWith("/git/refs/heads/") && method === "PATCH") {
      if (races > 0) {
        races--;
        return ok({ message: "Update is not a fast forward" }, 422);
      }
      return ok({ ref: "ok" });
    }
    return ok({ message: `unexpected ${method} ${path}` }, 500);
  });
  vi.stubGlobal("fetch", fetchMock);
  return { blobs, commits, puts };
}

afterEach(() => vi.unstubAllGlobals());

describe("Mode & Run Timeline — history diff", () => {
  it("emits one semantic entry per changed leaf with shipped defaults as the baseline", () => {
    const before = { schema: 1 };
    const after = {
      schema: 1,
      meta: { daily: { effectiveFromUtc: "2026-12-11T00:00:00.000Z", previous: { schema: 1 } } },
      schedules: {
        ghostWaves: { normal: { hell: [70, 87, 113, 137, 163, 176, 178, 192, 193, 194, 196, 197, 199] } },
        extraRivals: {
          sprint: {
            elite: [
              { wave: 23, stage: "RIVAL_2" },
              { wave: 62, stage: "RIVAL_4" },
            ],
          },
        },
      },
      pacing: { sprint: { gymInterval: 20, sprintVoucherCredit: { mode: "additive" } } },
      difficulty: { youngsterInnateUnlockLevels: { slot2: 10, slot3: 24 } },
    };
    const entries = diffManagedJsonFile("mode-timeline-overrides", "mode & run timeline", before, after);
    const byKey = Object.fromEntries(entries.map(e => [e.entityKey, e]));
    expect(Object.keys(byKey).sort()).toEqual([
      "difficulty.youngsterInnateUnlockLevels",
      "pacing.sprint.gymInterval",
      "pacing.sprint.sprintVoucherCredit",
      "schedules.extraRivals.sprint.elite",
      "schedules.ghostWaves.normal.hell",
    ]);
    expect(byKey["schedules.ghostWaves.normal.hell"].summary).toBe(
      "Ghost Waves · Classic · Hell: Added W70 · Removed W63",
    );
    expect(byKey["schedules.extraRivals.sprint.elite"].summary).toBe(
      "Extra Rivals · Sprint · Elite: W22 Rival 2 → W23 Rival 2",
    );
    expect(byKey["pacing.sprint.gymInterval"].summary).toBe("Gym Interval · Sprint: 15 → 20");
    expect(byKey["pacing.sprint.sprintVoucherCredit"].summary).toBe("Sprint voucher add-on: Off → Additive");
    expect(byKey["difficulty.youngsterInnateUnlockLevels"].summary).toContain("Slot 2 Lv15 → Lv10");
    for (const entry of entries) {
      expect(entry.category).toBe("timeline");
      expect(entry.action).toBe("edited");
      expect(entry.subtitle).toContain("Daily keeps previous rules until 2026-12-11 00:00 UTC");
    }
    expect(fileKeyToCategory("mode-timeline-overrides")).toBe("timeline");
  });

  it("never reports meta-only changes", () => {
    expect(
      diffManagedJsonFile("mode-timeline-overrides", "t", { schema: 1 }, { schema: 1, meta: { author: "x" } }),
    ).toEqual([]);
  });
});

describe("Mode & Run Timeline — nested surgical revert", () => {
  it("restores one dotted leaf, prunes empty parents and never touches meta", () => {
    const live = { schema: 1, pacing: { sprint: { gymInterval: 20 } }, meta: { author: "a" } };
    const res = computeTimelineRevertResult(
      live,
      { schema: 1 },
      { schema: 1, pacing: { sprint: { gymInterval: 20 } } },
      "pacing.sprint.gymInterval",
    );
    expect(res.merged).toEqual({ schema: 1, meta: { author: "a" } });
    expect(res.delta).toEqual({ pacing: { sprint: { gymInterval: null } } });
    expect(res.restoredKeys).toEqual(["pacing.sprint.gymInterval"]);
    expect(live.pacing.sprint.gymInterval).toBe(20);
  });

  it("restores every leaf a commit changed for a whole-commit revert", () => {
    const before = { schema: 1, pacing: { normal: { mysteryEncounterTarget: 30 } } };
    const after = { schema: 1, pacing: { normal: { mysteryEncounterTarget: 20 }, earlyMovePowerStartPct: 50 } };
    const res = computeTimelineRevertResult(after, before, after, "__root__");
    expect(res.restoredKeys.sort()).toEqual(["pacing.earlyMovePowerStartPct", "pacing.normal.mysteryEncounterTarget"]);
    expect(res.merged).toEqual(before);
  });

  it("names companion leaves from the same commit and later saves", () => {
    const before = { schema: 1 };
    const after = {
      schema: 1,
      pacing: { sprint: { gymInterval: 20 } },
      schedules: { ghostWaves: { sprint: { elite: [44] } } },
    };
    const live = { ...after, difficulty: { youngsterInnateUnlockLevels: { slot2: 10, slot3: 24 } } };
    expect(timelineRevertCompanions(live, before, after, ["pacing.sprint.gymInterval"])).toEqual({
      sameCommit: ["Ghost Waves · Sprint · Elite"],
      later: ["Youngster Innate Unlocks"],
    });
  });

  it("deleteAtPath is a no-op for missing paths", () => {
    const obj = { a: { b: 1 } };
    deleteAtPath(obj, ["x", "y"]);
    expect(obj).toEqual({ a: { b: 1 } });
  });
});

describe("Mode & Run Timeline — merged gate + meta stamping", () => {
  const rivalsAt44 = {
    schema: 1,
    schedules: {
      extraRivals: {
        normal: {
          elite: [
            { wave: 44, stage: "RIVAL_2" },
            { wave: 122, stage: "RIVAL_4" },
          ],
        },
      },
    },
  };

  it("rejects a delta that collides with an un-edited schedule", () => {
    const merged = {
      ...rivalsAt44,
      schedules: { ...rivalsAt44.schedules, ghostWaves: { normal: { elite: [44, 87] } } },
    };
    const res = finalizeTimelineFile(rivalsAt44, merged, { author: "Hera", nowMs: NOW });
    expect(res.ok).toBe(false);
    if (!res.ok) {
      expect(res.issues.map(i => i.code)).toContain("E_GHOST_RIVAL_SAME");
    }
  });

  it("drops client meta, prunes emptied sections and stamps updatedAt/author/Daily", () => {
    const merged = {
      schema: 1,
      meta: { author: "spoofed", lastNote: "old" },
      difficulty: {},
      // Late ghosts are invisible to the Daily (W1-50); the move-power ramp is not, so it defers.
      schedules: { ghostWaves: { normal: { elite: [87, 137, 163, 192, 196] } } },
      pacing: { earlyMovePowerStartPct: 50 },
    };
    const res = finalizeTimelineFile({ schema: 1 }, merged, { author: "Hera", note: "trim", nowMs: NOW });
    expect(res.ok).toBe(true);
    if (res.ok) {
      expect(res.unchanged).toBe(false);
      expect(res.file.difficulty).toBeUndefined();
      expect(res.file.meta).toEqual({
        author: "Hera",
        lastNote: "trim",
        updatedAt: "2026-12-10T12:00:00.000Z",
        daily: { effectiveFromUtc: "2026-12-11T00:00:00.000Z", previous: { schema: 1 } },
      });
    }
  });

  it("treats a meta-only difference as unchanged", () => {
    const res = finalizeTimelineFile({ schema: 1, meta: { author: "x" } }, { schema: 1 }, { author: "y", nowMs: NOW });
    expect(res.ok && res.unchanged).toBe(true);
  });
});

describe("Mode & Run Timeline — worker routes", () => {
  it("/save returns 400 with issues for a merged collision and never writes", async () => {
    const gh = fakeGitHub({
      [TIMELINE_PATH]: {
        schema: 1,
        schedules: { extraRivals: { normal: { elite: [{ wave: 44, stage: "RIVAL_2" }] } } },
      },
    });
    const res = await worker.fetch(
      post("/save", {
        password: "pw",
        file: "mode-timeline-overrides",
        delta: { schedules: { ghostWaves: { normal: { elite: [44] } } } },
      }),
      env,
    );
    expect(res.status).toBe(400);
    const body = (await res.json()) as { ok: boolean; issues: Array<{ code: string }> };
    expect(body.ok).toBe(false);
    expect(body.issues.map(i => i.code)).toContain("E_GHOST_RIVAL_SAME");
    expect(gh.puts).toEqual([]);
  });

  it("/save rejects client meta", async () => {
    fakeGitHub({});
    const res = await worker.fetch(
      post("/save", { password: "pw", file: "mode-timeline-overrides", delta: { meta: { author: "x" } } }),
      env,
    );
    expect(res.status).toBe(400);
  });

  it("/save-batch lands one commit for every file, retrying a ref race", async () => {
    const gh = fakeGitHub({ [TIMELINE_PATH]: { schema: 1 }, [BALANCE_PATH]: {} }, { refRacesBeforeSuccess: 1 });
    const res = await worker.fetch(
      post("/save-batch", {
        password: "pw",
        author: "Hera",
        note: "faster sprint gyms",
        files: {
          "balance-tuning": { "vanilla.level.waveSlope": 6 },
          "mode-timeline-overrides": { pacing: { sprint: { gymInterval: 20 } } },
        },
      }),
      env,
    );
    expect(res.status).toBe(200);
    const body = (await res.json()) as { ok: boolean; commit: string; files: string[] };
    expect(body).toMatchObject({ ok: true, commit: "commit2", files: ["mode-timeline-overrides", "balance-tuning"] });
    expect(gh.commits).toHaveLength(2);
    expect(gh.commits[1].message).toBe(
      "editor: update mode & run timeline + balance tuning (by Hera)\n\nfaster sprint gyms",
    );
    const timelineBlob = JSON.parse(gh.blobs[2]);
    expect(timelineBlob.pacing).toEqual({ sprint: { gymInterval: 20 } });
    expect(timelineBlob.meta).toMatchObject({ author: "Hera", lastNote: "faster sprint gyms" });
    expect(gh.blobs[2].endsWith("}\n")).toBe(true);
  });

  it("/save-batch rejects files outside the allowlist and collisions before any write", async () => {
    const gh = fakeGitHub({
      [TIMELINE_PATH]: {
        schema: 1,
        schedules: { extraRivals: { normal: { elite: [{ wave: 44, stage: "RIVAL_2" }] } } },
      },
    });
    const notAllowed = await worker.fetch(
      post("/save-batch", { password: "pw", files: { "custom-items": { X: null } } }),
      env,
    );
    expect(notAllowed.status).toBe(400);
    const collision = await worker.fetch(
      post("/save-batch", {
        password: "pw",
        files: {
          "mode-timeline-overrides": { schedules: { ghostWaves: { normal: { elite: [44] } } } },
          "trainer-tuning": { frequency: { elite: { trainerCadence: 5 } } },
        },
      }),
      env,
    );
    expect(collision.status).toBe(400);
    expect(await collision.json()).toMatchObject({ ok: false, file: "mode-timeline-overrides" });
    expect(gh.blobs).toEqual([]);
    expect(gh.commits).toEqual([]);
  });

  it("/save-batch requires the editor password", async () => {
    fakeGitHub({});
    const res = await worker.fetch(post("/save-batch", { password: "nope", files: {} }), env);
    expect(res.status).toBe(401);
  });
});
