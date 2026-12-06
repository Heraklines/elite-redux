/*
 * SPDX-FileCopyrightText: 2024-2026 Pagefault Games
 *
 * SPDX-License-Identifier: AGPL-3.0-only
 */

import type { AbAttr } from "#abilities/ab-attrs";
import type { Pokemon } from "#field/pokemon";
import type { AbAttrMap, AbAttrParamMap, AbAttrString } from "#types/ability-types";

export type CustomHeldItemDispatcher = <T extends AbAttrString>(
  attrType: T,
  params: AbAttrParamMap[T],
  attrFilter?: (attr: AbAttrMap[T]) => boolean,
  messages?: string[],
) => void;

export type CustomHeldItemAttrProvider = (pokemon: Pokemon) => readonly AbAttr[];

let dispatcher: CustomHeldItemDispatcher | null = null;
let attrProvider: CustomHeldItemAttrProvider | null = null;
let activeConsumeCallback: (() => void) | null = null;

export function registerCustomHeldItemDispatcher(fn: CustomHeldItemDispatcher): void {
  dispatcher = fn;
}

export function registerCustomHeldItemAttrProvider(fn: CustomHeldItemAttrProvider): void {
  attrProvider = fn;
}

export function dispatchCustomHeldItemAttrs<T extends AbAttrString>(
  attrType: T,
  params: AbAttrParamMap[T],
  attrFilter?: (attr: AbAttrMap[T]) => boolean,
  messages?: string[],
): void {
  dispatcher?.(attrType, params, attrFilter, messages);
}

/**
 * Returns all active AbAttrs granted by custom held items (and party-wide custom passive items)
 * for `pokemon`. Used by `Pokemon.hasAbilityWithAttr` and `Pokemon.getAllActiveAbilityAttrs` so
 * presence-checked attrs (Mold Breaker, Magic Bounce, Float, EntryHazardImmunity, etc.) work
 * identically on custom items and abilities. O(1) empty array when no custom items are active.
 */
export function getCustomHeldItemAttrs(pokemon: Pokemon): readonly AbAttr[] {
  return attrProvider ? attrProvider(pokemon) : [];
}

/**
 * Installs a scoped consumer callback while a single custom held item is executing its attrs,
 * allowing decoupled `effect.consume-held-item` rules to consume only the specific item that fired.
 */
export function runWithActiveHeldItemConsumer(consume: () => void, body: () => void): void {
  const prev = activeConsumeCallback;
  activeConsumeCallback = consume;
  try {
    body();
  } finally {
    activeConsumeCallback = prev;
  }
}

/**
 * Invoked by `effect.consume-held-item`. Returns `true` when an active custom held item claimed
 * the consumption, or `false` when the effect is running outside a custom held item (e.g. on an
 * ability) so the caller can fall back to removing the holder's first held item.
 */
export function requestConsumeActiveHeldItem(): boolean {
  if (!activeConsumeCallback) {
    return false;
  }
  activeConsumeCallback();
  return true;
}
