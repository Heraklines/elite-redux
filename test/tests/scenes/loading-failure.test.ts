/*
 * SPDX-FileCopyrightText: 2024-2026 Pagefault Games
 * SPDX-License-Identifier: AGPL-3.0-only
 */

import { LoadingScene } from "#app/loading-scene";
import { describe, expect, it, vi } from "vitest";

describe("loading scene", () => {
  const run = async (gameRuntimePromise: Promise<unknown>) => {
    const scene = {
      gameRuntimePromise,
      events: { once: vi.fn() },
      scene: { get: () => ({}), add: vi.fn(), start: vi.fn() },
    };
    await LoadingScene.prototype.create.call(scene as never);
    return scene.scene.start;
  };

  it("says so and offers a reload when the game code fails to load", async () => {
    const start = await run(Promise.reject(new Error("chunk 404")));
    expect(start).not.toHaveBeenCalled();
    expect(document.body.textContent).toContain("The game could not start");
    expect([...document.querySelectorAll("button")].map(b => b.textContent)).toContain("Reload");
  });

  it("starts the game when the code loads", async () => {
    expect(await run(Promise.resolve(null))).toHaveBeenCalledWith("battle");
  });
});
