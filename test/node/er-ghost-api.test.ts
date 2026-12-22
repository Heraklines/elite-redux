/*
 * SPDX-FileCopyrightText: 2024-2026 Pagefault Games
 * SPDX-License-Identifier: AGPL-3.0-only
 */

import { describe, expect, it } from "vitest";
import ghostWorker from "../../workers/er-ghost-api/src/index";

describe("er-ghost-api POST /ghost", () => {
  const keys: string[] = [];
  const env = {
    GHOSTS: {
      put: async (key: string) => {
        keys.push(key);
      },
      list: async () => ({ keys: [] }),
    },
  } as never;
  const post = (extra: object) =>
    ghostWorker.fetch(
      new Request("https://ghost.test/ghost", {
        method: "POST",
        body: JSON.stringify({ difficulty: "hell", party: [{}], ...extra }),
      }),
      env,
    );

  it("keys on the server clock, not the client timestamp", async () => {
    await post({ timestamp: 9e15 });
    expect(Number(keys[0].split(":")[2])).toBeLessThanOrEqual(Date.now());
  });

  it("refuses an oversize snapshot instead of storing it truncated", async () => {
    const res = await post({ note: "x".repeat(250_000) });
    expect(res.status).toBe(413);
    expect(keys).toHaveLength(1);
  });
});
