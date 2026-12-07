/*
 * SPDX-FileCopyrightText: 2024-2026 Pagefault Games
 *
 * SPDX-License-Identifier: AGPL-3.0-only
 */

// =============================================================================
// Elite Redux - item-icon sprite resolver (shared).
//
// Most item icons are FRAMES in the shared "items" texture atlas, addressed by
// a `ModifierType.iconImage` frame name. ER custom items (tactical/reactive held
// items, elemental Gems, terrain/ward seeds, and Item Studio uploaded icons)
// are STANDALONE textures, loaded by key via `loadImage` in loading-scene
// (from `items/er` or `items/custom` in er-assets) or lazily registered from a
// base64 preview `customIconDataUrl`.
// =============================================================================

import { globalScene } from "#app/global-scene";

const CUSTOM_ICON_DATA_URLS = new Map<string, string>();
const PENDING_BASE64_LOADS = new Set<string>();

/** Register an inline data-URL fallback texture for a custom item icon key. */
export function registerCustomItemIconDataUrl(textureKey: string, dataUrl: string): void {
  if (!textureKey || !dataUrl || !dataUrl.startsWith("data:image/")) {
    return;
  }
  CUSTOM_ICON_DATA_URLS.set(textureKey, dataUrl);
}

/** Ensure any inline custom item icon data URL is registered in Phaser's texture cache. */
export function ensureCustomItemIconTexture(textureKey?: string | null): void {
  if (!textureKey || !globalScene?.textures) {
    return;
  }
  if (globalScene.textures.exists(textureKey) || PENDING_BASE64_LOADS.has(textureKey)) {
    return;
  }
  const dataUrl = CUSTOM_ICON_DATA_URLS.get(textureKey);
  if (!dataUrl || typeof globalScene.textures.addBase64 !== "function") {
    return;
  }
  PENDING_BASE64_LOADS.add(textureKey);
  try {
    globalScene.textures.addBase64(textureKey, dataUrl);
  } catch {
    PENDING_BASE64_LOADS.delete(textureKey);
  }
}

/**
 * Build the icon sprite for a `ModifierType.iconImage` at (x, y), transparently
 * handling atlas frames, ER standalone `er_*` textures, and Item Studio custom icons.
 */
export function addItemIconSprite(x: number, y: number, iconImage?: string | null): Phaser.GameObjects.Sprite {
  ensureCustomItemIconTexture(iconImage);
  // An atlas frame wins: the ball icons "pb"/"gb"/... are items-atlas frames, but "pb" is also the key of the
  // ball-opening atlas, which would draw its first frame (an open ring) instead of the closed ball.
  if (iconImage != null && globalScene.textures.exists("items") && globalScene.textures.get("items").has?.(iconImage)) {
    return globalScene.add.sprite(x, y, "items", iconImage);
  }
  // A standalone er_* or custom item icon is loaded as its OWN texture key - draw it directly.
  if (iconImage != null && globalScene.textures.exists(iconImage)) {
    return globalScene.add.sprite(x, y, iconImage);
  }
  // Otherwise it is a frame within the shared "items" atlas (the vanilla path).
  return globalScene.add.sprite(x, y, "items", iconImage ?? undefined);
}
