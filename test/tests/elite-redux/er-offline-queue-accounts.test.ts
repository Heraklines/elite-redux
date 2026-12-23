/*
 * SPDX-FileCopyrightText: 2024-2026 Pagefault Games
 *
 * SPDX-License-Identifier: AGPL-3.0-only
 */

import { pokerogueApi } from "#api/api";
import { loggedInUser, updateUserInfo } from "#app/account";
import {
  type CommunityChallengeConfig,
  enqueueCommunityResult,
  enqueueFounderPublish,
  flushPendingCommunityResults,
  flushPendingFounderPublishes,
} from "#data/elite-redux/er-community-challenges";
import { uploadLocalRunHistory } from "#data/elite-redux/er-ghost-teams";
import { sessionIdKey } from "#utils/common";
import { afterAll, afterEach, beforeEach, describe, expect, it, vi } from "vitest";

// Set on the real module: the test setup has already loaded it, so a module mock would not reach it.
async function signIn(username: string): Promise<void> {
  vi.spyOn(pokerogueApi.account, "getInfo").mockResolvedValue([{ username } as never, 200]);
  await updateUserInfo();
  loggedInUser!.username = username;
}

const config = { id: "cc-a" } as CommunityChallengeConfig;
const run = { wave: 200, party: [] };

describe("offline queues belong to one account", () => {
  let online = false;
  let posted: string[] = [];
  // isolate is off: hand the next test file the account this one started with.
  const original = loggedInUser?.username ?? "Guest";
  afterAll(async () => {
    await signIn(original);
    vi.restoreAllMocks();
    document.cookie = `${sessionIdKey}=; max-age=0`;
  });
  const settle = () => new Promise(resolve => setTimeout(resolve, 0));
  const flush = async () => {
    await flushPendingCommunityResults();
    await flushPendingFounderPublishes();
  };

  beforeEach(async () => {
    localStorage.clear();
    await signIn(""); // signed out
    online = false;
    posted = [];
    vi.stubEnv("VITE_SERVER_URL", "https://save.test");
    document.cookie = `${sessionIdKey}=token`;
    vi.spyOn(globalThis, "fetch").mockImplementation(async (_url, init) => {
      if (!online) {
        throw new Error("offline");
      }
      posted.push(String(init?.body));
      return new Response("{}");
    });
  });

  afterEach(() => {
    vi.restoreAllMocks();
    vi.unstubAllEnvs();
    localStorage.clear();
  });

  it("sends a queued result only while its owner is signed in", async () => {
    await signIn("Alice");
    enqueueCommunityResult({ challengeId: "cc-a", config, outcome: "cleared", run });
    enqueueFounderPublish({ draftId: "cc-a", config, run });
    await settle();

    online = true;
    await signIn("Bob");
    await flush();
    expect(posted).toHaveLength(0);

    await signIn("Alice");
    await flush();
    await flush();
    expect(posted).toHaveLength(2); // one result, one founder publish
  });

  it("stops a flush when the account changes while a request is in flight", async () => {
    await signIn("Alice");
    const queued = ["cc-1", "cc-2"].map(challengeId => ({ challengeId, config, outcome: "cleared", run }));
    localStorage.setItem("er_pending_community_results_Alice", JSON.stringify(queued));
    const bobs = JSON.stringify([{ challengeId: "cc-bob", config, outcome: "failed", run }]);
    localStorage.setItem("er_pending_community_results_Bob", bobs);
    vi.mocked(globalThis.fetch).mockImplementation(async (_url, init) => {
      posted.push(String(init?.body));
      await signIn("Bob");
      return new Response("{}");
    });

    await flushPendingCommunityResults();

    expect(posted).toHaveLength(1);
    expect(localStorage.getItem("er_pending_community_results_Bob")).toBe(bobs);
    expect(JSON.parse(localStorage.getItem("er_pending_community_results_Alice")!)).toEqual([queued[1]]);
  });

  it("hands entries stored under the old shared key to the first signed-in account", async () => {
    const queued = [{ challengeId: "cc-old", config, outcome: "cleared", run }];
    localStorage.setItem("er_pending_community_results", JSON.stringify(queued));
    online = true;

    await flush(); // signed out: left where it is
    expect(localStorage.getItem("er_pending_community_results")).not.toBeNull();

    await signIn("Alice");
    await flush();
    expect(posted).toHaveLength(1);
    expect(localStorage.getItem("er_pending_community_results")).toBeNull();
  });

  it("uploads only this account's and the guest's run history", async () => {
    const snapshot = (id: string) => ({
      id,
      trainerName: id,
      difficulty: "elite",
      waveReached: 100,
      party: [{ speciesId: 1, moves: [], ivs: [] }],
    });
    for (const owner of ["Alice", "Bob", "guest"]) {
      localStorage.setItem(`er-ghost-teams_${owner}`, JSON.stringify([snapshot(`run-${owner}`)]));
    }
    online = true;
    await signIn("Bob");

    await uploadLocalRunHistory();

    expect(posted.map(body => JSON.parse(body).id).sort()).toEqual(["run-Bob", "run-guest"]);

    posted = [];
    vi.mocked(globalThis.fetch).mockImplementation(async (_url, init) => {
      posted.push(String(init?.body));
      await signIn("Alice");
      return new Response("{}");
    });
    await uploadLocalRunHistory();
    expect(posted).toHaveLength(1);
  });
});
