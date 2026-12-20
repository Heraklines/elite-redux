import { resetIOSDeviceCacheForTest } from "#data/elite-redux/er-ios";
import {
  collectLiveDisplayTextureKeys,
  ER_POKEMON_TEXTURE_LRU_MAX,
  ER_POKEMON_TEXTURE_LRU_MAX_IOS,
  ER_POKEMON_TEXTURE_LRU_SOFT_CAP,
  ER_POKEMON_TEXTURE_LRU_SOFT_CAP_IOS,
  ErPokemonTextureLru,
  getErPokemonTextureLruMax,
  getErPokemonTextureLruSoftCap,
} from "#data/elite-redux/er-sprite-lru";
import { afterEach, describe, expect, it, vi } from "vitest";

describe("ErPokemonTextureLru", () => {
  it("evicts oldest unreferenced keys first and respects touch() recency", () => {
    const lru = new ErPokemonTextureLru(3);
    lru.touch("pkmn__1");
    lru.touch("pkmn__2");
    lru.touch("pkmn__3");
    lru.touch("pkmn__1"); // promote pkmn__1 to newest
    lru.touch("pkmn__4");

    const evicted = lru.collectEvictions(new Set());
    expect(evicted).toEqual(["pkmn__2"]);
    expect(lru.size).toBe(3);
    expect(lru.has("pkmn__1")).toBe(true);
    expect(lru.has("pkmn__3")).toBe(true);
    expect(lru.has("pkmn__4")).toBe(true);
  });

  it("never evicts protected keys even when protected count exceeds cap", () => {
    const lru = new ErPokemonTextureLru(2);
    for (const k of ["a", "b", "c", "d"]) {
      lru.touch(k);
    }
    const evicted = lru.collectEvictions(new Set(["a", "b", "c"]));
    expect(evicted).toEqual(["d"]);
    expect(lru.size).toBe(3);
    expect(lru.collectEvictions(new Set(["a", "b", "c"]))).toEqual([]);
  });

  it("supports full drain with maxEntries = 0 while respecting live keys", () => {
    const lru = new ErPokemonTextureLru(ER_POKEMON_TEXTURE_LRU_MAX);
    lru.touch("party_1");
    lru.touch("enemy_old_1");
    lru.touch("enemy_old_2");

    const evicted = lru.collectEvictions(new Set(["party_1"]), 0);
    expect(evicted).toEqual(["enemy_old_1", "enemy_old_2"]);
    expect(lru.size).toBe(1);
    expect(lru.has("party_1")).toBe(true);
  });

  it("collectLiveDisplayTextureKeys walks nested containers and only records tracked keys", () => {
    const lru = new ErPokemonTextureLru(10);
    lru.touch("pkmn__249");
    lru.touch("er__rayquaza_mega");
    const nodes = [
      { texture: { key: "ui_panel" } },
      {
        list: [
          { texture: { key: "pkmn__249" } },
          { list: [{ texture: { key: "er__rayquaza_mega" } }, { texture: { key: "untracked_key" } }] },
        ],
      },
    ];
    const protectedKeys = new Set<string>();
    collectLiveDisplayTextureKeys(nodes, lru, protectedKeys);
    expect([...protectedKeys].sort()).toEqual(["er__rayquaza_mega", "pkmn__249"]);
  });

  describe("iOS VRAM caps", () => {
    afterEach(() => {
      vi.unstubAllGlobals();
      resetIOSDeviceCacheForTest();
    });

    it("uses desktop caps on non-iOS devices", () => {
      resetIOSDeviceCacheForTest();
      expect(getErPokemonTextureLruMax()).toBe(ER_POKEMON_TEXTURE_LRU_MAX);
      expect(getErPokemonTextureLruSoftCap()).toBe(ER_POKEMON_TEXTURE_LRU_SOFT_CAP);
    });

    it("uses tighter caps on iOS devices to stay under WebKit Jetsam limits", () => {
      vi.stubGlobal("navigator", {
        userAgent: "Mozilla/5.0 (iPhone; CPU iPhone OS 18_0 like Mac OS X) AppleWebKit/605.1.15",
        platform: "iPhone",
        maxTouchPoints: 5,
      });
      resetIOSDeviceCacheForTest();
      expect(getErPokemonTextureLruMax()).toBe(ER_POKEMON_TEXTURE_LRU_MAX_IOS);
      expect(getErPokemonTextureLruSoftCap()).toBe(ER_POKEMON_TEXTURE_LRU_SOFT_CAP_IOS);
      expect(ER_POKEMON_TEXTURE_LRU_MAX_IOS).toBeLessThan(ER_POKEMON_TEXTURE_LRU_MAX);
      expect(ER_POKEMON_TEXTURE_LRU_SOFT_CAP_IOS).toBeLessThan(ER_POKEMON_TEXTURE_LRU_SOFT_CAP);
    });
  });
});
