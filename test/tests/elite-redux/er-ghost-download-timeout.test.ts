import { loggedInUser } from "#app/account";
import { fetchDeadliestGhosts, sampleGhostSnapshots } from "#data/elite-redux/er-ghost-teams";
import { sessionIdKey } from "#utils/common";
import { afterEach, describe, expect, it, vi } from "vitest";

describe("ghost downloads have a time limit", () => {
  afterEach(() => {
    vi.restoreAllMocks();
    vi.unstubAllEnvs();
  });

  it("gives up on a stalled server and falls back", async () => {
    vi.stubEnv("VITE_SERVER_URL", "https://save.test");
    document.cookie = `${sessionIdKey}=token`;
    const timeout = vi.spyOn(AbortSignal, "timeout").mockImplementation(() => {
      const controller = new AbortController();
      setTimeout(() => controller.abort(), 5);
      return controller.signal;
    });
    // Never answers: only an abort ends the request.
    vi.spyOn(globalThis, "fetch").mockImplementation(
      (_url, init) =>
        new Promise((_resolve, reject) => init?.signal?.addEventListener("abort", () => reject(new Error("aborted")))),
    );
    localStorage.removeItem(`er-ghost-teams_${loggedInUser?.username ?? "guest"}`);

    await expect(sampleGhostSnapshots("elite", 1)).resolves.toEqual([]);
    await expect(fetchDeadliestGhosts("elite")).resolves.toEqual([]);
    expect(timeout).toHaveBeenCalledWith(8000);
  });
});
