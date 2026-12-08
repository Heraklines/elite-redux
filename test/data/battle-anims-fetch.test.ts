/*
 * SPDX-FileCopyrightText: 2024-2026 Pagefault Games
 *
 * SPDX-License-Identifier: AGPL-3.0-only
 */

// Staging serves move animations from a raw file host that labels JSON as text/plain.
// The loader used to reject anything not labelled application/json, so every move
// fell back to the default animation ("move effects are missing").

import { initMoveAnim, moveAnims } from "#data/battle-anims";
import { MoveId } from "#enums/move-id";
import * as fetchUtils from "#utils/fetch-utils";
import { afterEach, describe, expect, it, vi } from "vitest";

function response(status: number, contentType: string, body: unknown): Response {
  return {
    ok: status >= 200 && status < 300,
    status,
    statusText: "",
    headers: new Headers({ "content-type": contentType }),
    json: () => Promise.resolve(body),
  } as Response;
}

describe("battle-anims fetch", () => {
  afterEach(() => {
    vi.restoreAllMocks();
  });

  it("loads a move animation served as text/plain", async () => {
    vi.spyOn(fetchUtils, "cachedFetch").mockResolvedValueOnce(
      response(200, "text/plain; charset=utf-8", { id: 85, graphic: "from-raw-host", frames: [] }),
    );

    await initMoveAnim(MoveId.THUNDERBOLT);

    const anim = moveAnims.get(MoveId.THUNDERBOLT);
    expect(Array.isArray(anim)).toBe(false);
    expect((anim as { graphic: string }).graphic).toBe("from-raw-host");
  });

  it("a missing file gives one default animation, not default plus an empty second part", async () => {
    vi.spyOn(fetchUtils, "cachedFetch").mockResolvedValueOnce(response(404, "text/plain; charset=utf-8", {}));
    vi.spyOn(console, "warn").mockImplementation(() => {});

    await initMoveAnim(MoveId.ICE_BEAM);
    await new Promise(resolve => setTimeout(resolve, 0)); // the old code added the empty part after resolving

    const anim = moveAnims.get(MoveId.ICE_BEAM);
    expect(anim).not.toBeNull();
    expect(Array.isArray(anim)).toBe(false);
  });
});
