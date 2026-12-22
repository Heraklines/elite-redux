/*
 * SPDX-FileCopyrightText: 2024-2026 Pagefault Games
 *
 * SPDX-License-Identifier: AGPL-3.0-only
 */

// Contract test for the ER sprite chroma-key helper. The actual background
// removal is a canvas/WebGL operation that needs an in-game visual check, but
// the SAFETY contract is unit-testable: it must early-return (and never throw)
// for non-ER keys, missing textures, or any unexpected state — so it can never
// crash the sprite loader.

import { BattleScene } from "#app/battle-scene";
import { chromaKeyErSpriteTexture, clearErKeyPixels } from "#data/elite-redux/er-sprite-chroma-key";
import Phaser from "phaser";
import { afterEach, describe, expect, it, vi } from "vitest";

describe("ER sprite chroma-key safety contract", () => {
  afterEach(() => {
    vi.restoreAllMocks();
  });

  it("no-ops (no throw) for a non-ER key without touching the texture manager", () => {
    const scene = {
      textures: {
        exists: () => true,
        get: () => {
          throw new Error("textures.get must not be called for a non-ER key");
        },
      },
    } as unknown as Phaser.Scene;
    expect(() => chromaKeyErSpriteTexture(scene, "pkmn_0025")).not.toThrow();
  });

  it("no-ops (no throw) for an ER key whose texture is not loaded", () => {
    const scene = {
      textures: {
        exists: () => false,
        get: () => {
          throw new Error("textures.get must not be called when exists() is false");
        },
      },
    } as unknown as Phaser.Scene;
    expect(() => chromaKeyErSpriteTexture(scene, "er__noibat_redux")).not.toThrow();
  });

  it("keys a solid background on the same texture when the loader finishes the atlas", () => {
    // One 4x4 frame: red body in the middle and in the top-left corner, solid blue background elsewhere.
    const pixels = new Uint8ClampedArray(64);
    const paint = (x: number, y: number, rgb: number[]) => pixels.set([...rgb, 255], (y * 4 + x) * 4);
    const fill = (topLeft: number[]) => {
      for (let i = 0; i < 16; i++) {
        paint(i % 4, Math.floor(i / 4), [0, 176, 232]);
      }
      paint(1, 1, [200, 0, 0]);
      paint(0, 0, topLeft);
    };
    let written: Uint8ClampedArray | undefined;
    const canvas = {
      getContext: () => ({
        drawImage: () => {},
        getImageData: () => ({ data: pixels.slice() }),
        putImageData: (image: { data: Uint8ClampedArray }) => {
          written = image.data;
        },
      }),
    };
    vi.spyOn(document, "createElement").mockReturnValue(canvas as unknown as HTMLCanvasElement);
    const source = { renderer: {}, update: vi.fn(), image: {} as unknown };
    const customData = { animation: {} };
    const texture = {
      source: [source],
      customData,
      frames: { "0001.png": { cutX: 0, cutY: 0, cutWidth: 4, cutHeight: 4 } },
      getFrameNames: () => ["0001.png"],
      getSourceImage: () => ({ width: 4, height: 4 }),
    };
    const textures = { exists: () => true, get: () => texture };
    const load = Object.assign(new Phaser.Events.EventEmitter(), { atlas: () => {} });
    const scene = Object.assign(Object.create(BattleScene.prototype), {
      load,
      textures,
      erAtlasRetrying: new Set(),
      erAtlasPathByKey: new Map(),
      erAtlasUrlsByKey: new Map(),
      erAtlasRetried: new Set(),
      erPokemonTextureLru: { touch: () => {}, size: 0 },
    }) as BattleScene;

    // Art touching one corner: the corners disagree, so nothing may be keyed.
    fill([200, 0, 0]);
    scene.loadPokemonAtlas("pkmn__er__box", "elite-redux/box/front", false);
    load.emit(Phaser.Loader.Events.FILE_COMPLETE, "pkmn__er__box", "atlasjson");
    expect(written).toBeUndefined();

    fill([0, 176, 232]);
    load.emit(Phaser.Loader.Events.FILE_COMPLETE, "pkmn__er__box", "atlasjson");
    expect(written?.[3]).toBe(0);
    expect(written?.[(1 * 4 + 1) * 4 + 3]).toBe(255);
    expect(source.image).toBe(canvas);
    expect(source.update).toHaveBeenCalled();
    expect(textures.get().customData).toBe(customData);
  });

  it("clears opaque key-colour pockets in a sprite that already has alpha, and nothing else", () => {
    // pixels: opaque key, opaque blue body, transparent, near-key (off by one)
    const data = new Uint8ClampedArray([152, 208, 160, 255, 37, 100, 137, 255, 0, 0, 0, 0, 152, 208, 161, 255]);
    expect(clearErKeyPixels(data)).toBe(true);
    expect(Array.from(data)).toEqual([152, 208, 160, 0, 37, 100, 137, 255, 0, 0, 0, 0, 152, 208, 161, 255]);
    expect(clearErKeyPixels(data)).toBe(false);
  });
});
