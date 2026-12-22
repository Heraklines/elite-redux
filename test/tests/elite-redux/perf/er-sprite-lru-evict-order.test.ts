/*
 * SPDX-FileCopyrightText: 2024-2026 Pagefault Games
 *
 * SPDX-License-Identifier: AGPL-3.0-only
 */

// Phaser's AnimationManager.remove resets every sprite still playing the animation to its first frame, which reads
// the texture. Evicting must therefore drop the animation while the texture still exists (egg summary freeze).

import { BattleScene } from "#app/battle-scene";
import { ErPokemonTextureLru } from "#data/elite-redux/er-sprite-lru";
import { describe, expect, it } from "vitest";

describe("evictUnusedPokemonTextures", () => {
  it("removes a texture's animations before the texture itself", () => {
    const key = "pkmn__er__ponyta_redux_shiny";
    const textures = new Set([key]);
    const anims = new Set([key]);
    const lru = new ErPokemonTextureLru();
    lru.touch(key);
    const scene = {
      erPokemonTextureLru: lru,
      erAtlasRetrying: new Set<string>(),
      erAtlasPathByKey: new Map(),
      erAtlasUrlsByKey: new Map(),
      erAtlasRetried: new Set<string>(),
      textures: {
        exists: (k: string) => textures.has(k),
        get: () => ({ customData: {} }),
        remove: (k: string) => textures.delete(k),
      },
      anims: {
        exists: (k: string) => anims.has(k),
        remove: (k: string) => {
          if (!textures.has(k)) {
            throw new TypeError("Cannot read properties of null (reading 'sourceSize')");
          }
          anims.delete(k);
        },
      },
    };
    expect(BattleScene.prototype.evictUnusedPokemonTextures.call(scene as unknown as BattleScene, 0)).toBe(1);
    expect(textures.size + anims.size).toBe(0);
  });
});
