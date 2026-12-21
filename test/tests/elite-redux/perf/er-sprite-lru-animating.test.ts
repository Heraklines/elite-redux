/*
 * SPDX-FileCopyrightText: 2024-2026 Pagefault Games
 *
 * SPDX-License-Identifier: AGPL-3.0-only
 */

// The Pokemon texture LRU must not evict a texture that a sprite is still animating from, even when that sprite
// is not on the display list: its next animation frame would read a destroyed frame and throw every update.

import { collectAnimatingTextureKeys, ErPokemonTextureLru } from "#data/elite-redux/er-sprite-lru";
import { describe, expect, it } from "vitest";

describe("collectAnimatingTextureKeys", () => {
  it("protects a sprite's texture and the textures its current animation's frames come from", () => {
    const lru = new ErPokemonTextureLru(1);
    for (const k of ["pkmn__a", "pkmn__b", "pkmn__c", "pkmn__d"]) {
      lru.touch(k);
    }
    const updateList = [
      { texture: { key: "pkmn__a" } },
      { texture: { key: "__DEFAULT" }, anims: { currentAnim: { frames: [{ textureKey: "pkmn__b" }] } } },
      null,
      { anims: { currentAnim: null } },
    ];
    const keep = new Set<string>();
    collectAnimatingTextureKeys(updateList, lru, keep);
    expect([...keep].sort()).toEqual(["pkmn__a", "pkmn__b"]);
    // Only untracked-by-anyone textures are evicted.
    expect(lru.collectEvictions(keep, 0).sort()).toEqual(["pkmn__c", "pkmn__d"]);
  });
});
