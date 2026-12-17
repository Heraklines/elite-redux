/*
 * SPDX-FileCopyrightText: 2024-2026 Pagefault Games
 *
 * SPDX-License-Identifier: AGPL-3.0-only
 */

import Phaser from "phaser";
import { afterEach, describe, expect, it, vi } from "vitest";

/** Texture manager stub: the two packed sheets exist and hold every slug except `unpacked` (null = sheets missing). */
function makeScene(unpacked: string[] | null, loaded: string[] = []) {
  const sheets = unpacked === null ? [] : ["er_pokemon_icons_0", "er_pokemon_icons_1"];
  const textures = {
    exists: (key: string) => sheets.includes(key) || loaded.includes(key),
    get: (key: string) => ({ has: (slug: string) => key === "er_pokemon_icons_0" && !unpacked?.includes(slug) }),
  };
  return {
    textures,
    loadPokemonAtlas: vi.fn(),
    // The loader "completes" at once so a stream finishes within a timer tick.
    load: {
      once: vi.fn((_event: string, cb: () => void) => cb()),
      off: vi.fn(),
      isLoading: () => false,
      start: vi.fn(),
    },
    events: new Phaser.Events.EventEmitter(),
  };
}

async function runStreamer(scene: ReturnType<typeof makeScene>) {
  vi.resetModules();
  vi.doMock("#app/global-scene", () => ({ globalScene: scene }));
  const mod = await import("#data/elite-redux/er-ios-icon-preload");
  const all = mod.getEliteReduxCustomIconLoads();
  mod.loadEliteReduxCustomIconsInBackground(scene as never);
  return { mod, all, keys: scene.loadPokemonAtlas.mock.calls.map(call => call[0] as string) };
}

describe("ER icon background streamer", () => {
  afterEach(() => {
    vi.doUnmock("#app/global-scene");
  });

  it("streams icons the packed sheets lack, and skips packed ones", async () => {
    const scene = makeScene(["furant"]);
    const { all, keys } = await runStreamer(scene);
    expect(all.some(load => load.slug === "furant")).toBe(true);
    expect(keys).toEqual(["er_icon__furant"]);
  });

  it("reloads an icon the sprite cache evicted on the next title visit", async () => {
    const scene = makeScene(["furant"]);
    const { mod } = await runStreamer(scene);
    await new Promise(resolve => setTimeout(resolve, 0));
    // The stub never keeps the texture, standing in for an eviction after the first stream.
    mod.loadEliteReduxCustomIconsInBackground(scene as never);
    expect(scene.loadPokemonAtlas.mock.calls.map(call => call[0])).toEqual(["er_icon__furant", "er_icon__furant"]);
  });

  it("loads nothing when every unpacked icon is already present", async () => {
    const { keys } = await runStreamer(makeScene(["furant"], ["er_icon__furant"]));
    expect(keys).toEqual([]);
  });

  it("keeps each batch to one loader round and never queues icons in front of other loads", async () => {
    const scene = makeScene(null);
    const completes: Array<() => void> = [];
    let loading = true;
    scene.load = {
      once: vi.fn((_event: string, cb: () => void) => completes.push(cb)),
      off: vi.fn(),
      isLoading: () => loading,
      start: vi.fn(),
      maxParallelDownloads: 6,
    } as never;
    const { keys } = await runStreamer(scene);
    // A battle's sprites are loading: the streamer waits for them instead of queueing behind or in front.
    expect(keys).toEqual([]);
    loading = false;
    completes.shift()?.();
    await new Promise(resolve => setTimeout(resolve, 0));
    // 6 parallel downloads, 2 files per atlas: 3 atlases per batch.
    expect(scene.loadPokemonAtlas).toHaveBeenCalledTimes(3);
  });

  it("streams the whole set when the packed sheets failed to load", async () => {
    const scene = makeScene(null);
    const { all, keys } = await runStreamer(scene);
    expect(keys).toHaveLength(Math.min(all.length, 64));
  });

  it("frees the stream for the next title visit after a scene shutdown or an error", async () => {
    const scene = makeScene(["furant"]);
    scene.load = { once: vi.fn(), off: vi.fn(), isLoading: () => true, start: vi.fn() } as never;
    const { mod } = await runStreamer(scene);
    // Waiting on a busy loader when the scene shuts down: its COMPLETE never comes.
    expect(scene.loadPokemonAtlas).not.toHaveBeenCalled();
    scene.events.emit(Phaser.Scenes.Events.SHUTDOWN);

    scene.load = { once: vi.fn(), off: vi.fn(), isLoading: () => false, start: vi.fn() } as never;
    scene.loadPokemonAtlas.mockImplementationOnce(() => {
      throw new Error("loader broke");
    });
    vi.spyOn(console, "warn").mockImplementation(() => {});
    expect(() => mod.loadEliteReduxCustomIconsInBackground(scene as never)).not.toThrow();
    mod.loadEliteReduxCustomIconsInBackground(scene as never);
    expect(scene.loadPokemonAtlas.mock.calls.map(call => call[0])).toEqual(["er_icon__furant", "er_icon__furant"]);
  });
});
