/*
 * SPDX-FileCopyrightText: 2024-2026 Pagefault Games
 *
 * SPDX-License-Identifier: AGPL-3.0-only
 */

// Phaser's AnimationManager.remove resets every sprite still playing the animation to its first frame, which reads
// the texture. Evicting must therefore drop the animation while the texture still exists (egg summary freeze).
// The same cache must keep textures that are still animating or loading, and count a reused one as recent.

import { BattleScene } from "#app/battle-scene";
import { ErPokemonTextureLru } from "#data/elite-redux/er-sprite-lru";
import Phaser from "phaser";
import { describe, expect, it, vi } from "vitest";

const KEY = "pkmn__er__ponyta_redux_shiny";

/** A sprite playing `key`, reset by Phaser's own `globalRemove` when that animation is removed. */
function playingSprite(key: string, textures: Set<string>) {
  const sprite = {
    texture: { key },
    setTexture(next: string) {
      sprite.texture = { key: next };
    },
    state: {
      isPlaying: true,
      currentAnim: { key, frames: [{ textureKey: key }] },
      stop(): void {
        this.isPlaying = false;
      },
      setCurrentFrame(frame: { textureKey: string }): void {
        if (!textures.has(frame.textureKey)) {
          throw new TypeError("Cannot read properties of null (reading 'sourceSize')");
        }
      },
    },
  };
  return sprite;
}

function fakeScene(keys: string[]) {
  const textures = new Set(keys);
  const anims = new Set(keys);
  const sprites: ReturnType<typeof playingSprite>[] = [];
  const lru = new ErPokemonTextureLru();
  for (const key of keys) {
    lru.touch(key);
  }
  const updateList: unknown[] = [];
  const load = { atlas: vi.fn(), once: () => {}, inflight: { entries: [] as { key: string }[] } };
  const urls = new Map(keys.map(k => [k, { png: k, json: k }]));
  const scene = Object.assign(Object.create(BattleScene.prototype), {
    erPokemonTextureLru: lru,
    erAtlasRetrying: new Set<string>(),
    erAtlasPathByKey: new Map<string, string>(),
    erAtlasUrlsByKey: urls,
    erAtlasRetried: new Set<string>(),
    installErAtlasRetry: () => {},
    load,
    sys: { updateList: { getActive: () => updateList } },
    children: { list: [{ list: sprites }] },
    textures: {
      exists: (k: string) => textures.has(k),
      get: () => ({ customData: {} }),
      remove: (k: string) => textures.delete(k),
    },
    anims: {
      exists: (k: string) => anims.has(k),
      remove: (k: string) => {
        for (const { state } of sprites) {
          if (state.currentAnim.key === k) {
            Phaser.Animations.AnimationState.prototype.globalRemove.call(state as never, k, state.currentAnim as never);
          }
        }
        anims.delete(k);
      },
    },
  }) as BattleScene;
  return { scene, textures, anims, sprites, updateList, load, lru, urls };
}

describe("the Pokemon texture cache", () => {
  it("removes a texture's animations before the texture itself", () => {
    const { scene, textures, anims, sprites } = fakeScene([KEY]);
    sprites.push(playingSprite(KEY, textures));
    scene.children.list.length = 0; // on no list, so nothing protects it
    expect(scene.evictUnusedPokemonTextures(0)).toBe(1);
    expect(textures.size + anims.size).toBe(0);
  });

  it("keeps the texture of an animating sprite that is not on the display list", () => {
    const { scene, textures, updateList } = fakeScene([KEY]);
    updateList.push({ anims: { currentAnim: { frames: [{ textureKey: KEY }] } } });
    expect(scene.evictUnusedPokemonTextures(0)).toBe(0);
    expect(textures.has(KEY)).toBe(true);
  });

  it("takes live sprites off a texture that is rebound to another path", () => {
    const { scene, textures, sprites } = fakeScene([KEY]);
    const sprite = playingSprite(KEY, textures);
    sprites.push(sprite);
    (scene as unknown as { erAtlasPathByKey: Map<string, string> }).erAtlasPathByKey.set(KEY, "old/path");
    scene.loadPokemonAtlas(KEY, "new/path", false);
    expect(textures.has(KEY)).toBe(false);
    expect(sprite.texture.key).not.toBe(KEY);
    expect(sprite.state.isPlaying).toBe(false);
  });

  it("keeps a key the loader is still fetching", () => {
    const { scene, load, lru, urls } = fakeScene([KEY]);
    load.inflight.entries.push({ key: KEY });
    scene.evictUnusedPokemonTextures(0);
    expect(lru.has(KEY)).toBe(true);
    expect(urls.has(KEY)).toBe(true);
  });

  it("evicts the unused texture before the reused one", () => {
    const { scene, textures } = fakeScene(["a", "b", "c"]);
    scene.touchPokemonTextureLru("a");
    scene.evictUnusedPokemonTextures(2);
    expect([...textures]).toEqual(["a", "c"]);
  });

  it("still queues the atlas when eviction throws", () => {
    const { scene, load } = fakeScene(Array.from({ length: 100 }, (_, i) => `k${i}`));
    vi.spyOn(scene, "evictUnusedPokemonTextures").mockImplementation(() => {
      throw new Error("boom");
    });
    scene.loadPokemonAtlas(KEY, "new/path", false);
    expect(load.atlas).toHaveBeenCalled();
  });
});
