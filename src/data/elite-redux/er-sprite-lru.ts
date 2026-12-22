/*
 * SPDX-FileCopyrightText: 2024-2026 Pagefault Games
 *
 * SPDX-License-Identifier: AGPL-3.0-only
 */

/**
 * Bounded LRU tracker for Phaser Pokémon sprite atlas textures.
 *
 * With multi-clip situational animations across ~1,900 species (~1.5-2.5 MB GPU
 * VRAM per unpacked sheet), unbounded session caching would accumulate 500 MB to
 * 2+ GB of WebGL texture memory over a Classic/Endless run or Pokédex browsing
 * session and trigger mobile Safari tab kills or WebGL context loss.
 *
 * Keeping the newest ~72 atlases (~100-120 MB VRAM) hot while evicting oldest
 * unreferenced keys at wave boundaries (and soft-cap overflow) bounds VRAM
 * permanently without affecting RNG, gameplay state, or active visuals.
 */

import { isIOSDevice } from "#data/elite-redux/er-ios";

export const ER_POKEMON_TEXTURE_LRU_MAX = 72;
export const ER_POKEMON_TEXTURE_LRU_SOFT_CAP = 96;
/** Tighter GPU VRAM caps for iOS/WKWebView (300-500 MB per-tab Jetsam ceiling). */
export const ER_POKEMON_TEXTURE_LRU_MAX_IOS = 16;
export const ER_POKEMON_TEXTURE_LRU_SOFT_CAP_IOS = 24;

export function getErPokemonTextureLruMax(): number {
  return isIOSDevice() ? ER_POKEMON_TEXTURE_LRU_MAX_IOS : ER_POKEMON_TEXTURE_LRU_MAX;
}

export function getErPokemonTextureLruSoftCap(): number {
  return isIOSDevice() ? ER_POKEMON_TEXTURE_LRU_SOFT_CAP_IOS : ER_POKEMON_TEXTURE_LRU_SOFT_CAP;
}

export class ErPokemonTextureLru {
  private readonly maxEntries: number;
  private readonly order = new Map<string, number>();
  private seq = 0;

  constructor(maxEntries = ER_POKEMON_TEXTURE_LRU_MAX) {
    this.maxEntries = Math.max(1, Math.floor(maxEntries));
  }

  public get size(): number {
    return this.order.size;
  }

  public has(key: string): boolean {
    return this.order.has(key);
  }

  public touch(key: string): void {
    if (!key) {
      return;
    }
    this.order.delete(key);
    this.order.set(key, ++this.seq);
  }

  /** Mark `key` as just used, if it is tracked at all. */
  public refresh(key: string): void {
    if (this.order.has(key)) {
      this.touch(key);
    }
  }

  public forget(key: string): void {
    this.order.delete(key);
  }

  public clear(): void {
    this.order.clear();
  }

  /**
   * Return oldest tracked keys NOT in `protectedKeys` so remaining size <= `maxEntries`.
   * Removes returned keys from the tracker. Protected keys are never evicted even if
   * their count alone exceeds `maxEntries`.
   */
  public collectEvictions(protectedKeys: ReadonlySet<string>, maxEntries = this.maxEntries): string[] {
    const cap = Math.max(0, Math.floor(maxEntries));
    if (this.order.size <= cap) {
      return [];
    }
    const evicted: string[] = [];
    for (const key of this.order.keys()) {
      if (this.order.size - evicted.length <= cap) {
        break;
      }
      if (protectedKeys.has(key)) {
        continue;
      }
      evicted.push(key);
    }
    for (const key of evicted) {
      this.order.delete(key);
    }
    return evicted;
  }
}

interface DisplayObjectLike {
  texture?: { key?: unknown } | null;
  anims?: {
    currentAnim?: { key?: unknown } | null;
    currentFrame?: {
      textureKey?: unknown;
      frame?: { texture?: { key?: unknown } | null } | null;
    } | null;
  } | null;
  list?: unknown[] | null;
}

/**
 * Recursively walk a Phaser display list (`scene.children.list` and nested Containers)
 * and add any texture key currently tracked in `tracked` to `out`.
 * Belt-and-suspenders guard guaranteeing we never evict a texture used by any live sprite
 * on screen (battle field, party, starter select, Pokédex, summary, or mystery encounter).
 */
export function collectLiveDisplayTextureKeys(
  nodes: readonly unknown[] | null | undefined,
  tracked: { has(key: string): boolean },
  out: Set<string>,
  maxDepth = 12,
): void {
  if (!nodes || maxDepth <= 0) {
    return;
  }
  for (const raw of nodes) {
    if (!raw || typeof raw !== "object") {
      continue;
    }
    const node = raw as DisplayObjectLike;
    const addIfTracked = (key: unknown): void => {
      if (typeof key === "string" && tracked.has(key)) {
        out.add(key);
      }
    };
    addIfTracked(node.texture?.key);
    addIfTracked(node.anims?.currentAnim?.key);
    addIfTracked(node.anims?.currentFrame?.textureKey);
    addIfTracked(node.anims?.currentFrame?.frame?.texture?.key);
    if (Array.isArray(node.list) && node.list.length > 0) {
      collectLiveDisplayTextureKeys(node.list, tracked, out, maxDepth - 1);
    }
  }
}

interface ReleasableLike {
  texture?: { key?: unknown } | null;
  list?: unknown[] | null;
  anims?: { stop?: () => void } | null;
  setTexture?: (key: string) => void;
}

/** Stop every object in `nodes` (and nested Containers) that draws `key` and take it off that texture. */
export function releaseTextureFromObjects(nodes: readonly unknown[] | null | undefined, key: string): void {
  for (const raw of nodes ?? []) {
    if (!raw || typeof raw !== "object") {
      continue;
    }
    const node = raw as ReleasableLike;
    if (node.texture?.key === key && node.setTexture) {
      node.anims?.stop?.();
      node.setTexture("__DEFAULT");
    }
    releaseTextureFromObjects(node.list, key);
  }
}

interface AnimatingLike {
  texture?: { key?: unknown } | null;
  anims?: { currentAnim?: { frames?: ReadonlyArray<{ textureKey?: unknown }> } | null } | null;
}

/**
 * Add the tracked texture keys used by objects on a scene's update list (everything that runs `preUpdate`, so
 * every sprite playing an animation) to `out`, including the textures its current animation's frames come from.
 * Such a sprite can be off the display list (a hidden or detached container) yet still advance its animation each
 * frame; evicting its texture makes that frame read a destroyed source and throw on every update (the egg-hatch
 * freeze seen on phones).
 */
export function collectAnimatingTextureKeys(
  objects: readonly unknown[] | null | undefined,
  tracked: { has(key: string): boolean },
  out: Set<string>,
): void {
  for (const raw of objects ?? []) {
    if (!raw || typeof raw !== "object") {
      continue;
    }
    const node = raw as AnimatingLike;
    const texKey = node.texture?.key;
    if (typeof texKey === "string" && tracked.has(texKey)) {
      out.add(texKey);
    }
    for (const frame of node.anims?.currentAnim?.frames ?? []) {
      if (typeof frame?.textureKey === "string" && tracked.has(frame.textureKey)) {
        out.add(frame.textureKey);
      }
    }
  }
}
