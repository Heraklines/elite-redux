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

export interface ActiveChargeOwner {
  readonly label: string;
  getCharges(): number;
  getMaxCharges(): number;
  setCharges(next: number): void;
}

let dispatcher: CustomHeldItemDispatcher | null = null;
let attrProvider: CustomHeldItemAttrProvider | null = null;
let waveAdvanceHook: (() => void) | null = null;
let switchResetHook: ((pokemon: Pokemon) => void) | null = null;
let biomeResetHook: (() => void) | null = null;
let passiveRunHooks: CustomPassiveRunHooks | null = null;
let activeConsumeCallback: (() => void) | null = null;
const activeChargeOwners: ActiveChargeOwner[] = [];

/** Per-Pokemon battle-scoped charge store for standalone Abilities and named sub-slots. */
const battleChargeMemory = new WeakMap<object, Map<string, { value: number; max: number }>>();

function chargeStoreKey(pokemon: Pokemon): object {
  const bd = (pokemon as unknown as { battleData?: object }).battleData;
  return bd && typeof bd === "object" ? bd : (pokemon as unknown as object);
}

function getSlotMap(pokemon: Pokemon): Map<string, { value: number; max: number }> {
  const k = chargeStoreKey(pokemon);
  let m = battleChargeMemory.get(k);
  if (!m) {
    m = new Map();
    battleChargeMemory.set(k, m);
  }
  return m;
}

function activeOwnerFor(slot: string): ActiveChargeOwner | undefined {
  if (slot !== "default" || activeChargeOwners.length === 0) {
    return;
  }
  return activeChargeOwners.at(-1);
}

export function registerCustomHeldItemDispatcher(fn: CustomHeldItemDispatcher): void {
  dispatcher = fn;
}

export function registerCustomHeldItemAttrProvider(fn: CustomHeldItemAttrProvider): void {
  attrProvider = fn;
}

export function registerCustomItemWaveAdvanceHook(fn: () => void): void {
  waveAdvanceHook = fn;
}

export function registerCustomItemSwitchResetHook(fn: (pokemon: Pokemon) => void): void {
  switchResetHook = fn;
}

export function advanceCustomItemCharges(): void {
  waveAdvanceHook?.();
}

export function onCustomItemPokemonSwitchOut(pokemon: Pokemon): void {
  switchResetHook?.(pokemon);
}

export function registerCustomItemBiomeResetHook(fn: () => void): void {
  biomeResetHook = fn;
}

/** Called from `BattleScene.newArena` (beside the ER relic biome reset) on every biome entry. */
export function onCustomItemBiomeChange(): void {
  biomeResetHook?.();
}

/** Shop price sites a `passive.shop-discount` can target. */
export type CustomShopCostSite = "healing-shop" | "rerolls" | "biome-market";

/**
 * Run-side queries answered by staff-authored Passive Relics (`passive.*` effects). Installed by
 * `initCustomItems`; each wrapper below returns the neutral value until then, so the game hook sites
 * (the same ones the bespoke ER relics use) can call them unconditionally.
 */
export interface CustomPassiveRunHooks {
  shopCostMultiplier(site: CustomShopCostSite): number;
  eggHatchBonus(): number;
  mysteryEncounterTargetBonus(): number;
  trainerExtraRewards(): number;
  recordCatch(rootSpeciesId: number): void;
  scoutEnemies(): void;
  waveStartTick(): void;
  extraMapRoutes(): number;
  notorietyOverstayScale(): number;
  notorietyLootMultiplier(overstay: number): number;
  trainerMoneyMultiplier(): number;
}

export function registerCustomPassiveRunHooks(hooks: CustomPassiveRunHooks): void {
  passiveRunHooks = hooks;
}

/** Multiplier for a shop price (1 = unchanged). */
export function customItemShopCostMultiplier(site: CustomShopCostSite): number {
  return passiveRunHooks?.shopCostMultiplier(site) ?? 1;
}

/** Extra hatch-wave progress for every egg this wave. */
export function customItemEggHatchBonus(): number {
  return passiveRunHooks?.eggHatchBonus() ?? 0;
}

/** Bonus added to the anti-variance mystery-encounter run target. */
export function customItemMysteryEncounterTargetBonus(): number {
  return passiveRunHooks?.mysteryEncounterTargetBonus() ?? 0;
}

/** Extra reward options after a trainer battle (rolled once per wave). */
export function customItemTrainerExtraRewards(): number {
  return passiveRunHooks?.trainerExtraRewards() ?? 0;
}

/** Record a successful catch (root species id) for catch-milestone passives. */
export function customItemRecordCatch(rootSpeciesId: number): void {
  passiveRunHooks?.recordCatch(rootSpeciesId);
}

/** Queue scout reports about the upcoming enemies (before each non-event battle). */
export function customItemScoutEnemies(): void {
  passiveRunHooks?.scoutEnemies();
}

/** Fresh-wave passives (wave-interval heals, held-item copies); skipped on a mid-wave reload. */
export function customItemWaveStartTick(): void {
  passiveRunHooks?.waveStartTick();
}

/** Extra onward World Map routes revealed. */
export function customItemExtraMapRoutes(): number {
  return passiveRunHooks?.extraMapRoutes() ?? 0;
}

/** Scale on the biome notoriety overstay count (< 1 = notoriety builds slower). */
export function customItemNotorietyOverstayScale(): number {
  return passiveRunHooks?.notorietyOverstayScale() ?? 1;
}

/** Extra multiplier on over-stayed enemy loot drop rates. */
export function customItemNotorietyLootMultiplier(overstay: number): number {
  return passiveRunHooks?.notorietyLootMultiplier(overstay) ?? 1;
}

/** Multiplier on a trainer battle's money reward (1 = untouched, 0 = lost). */
export function customItemTrainerMoneyMultiplier(): number {
  return passiveRunHooks?.trainerMoneyMultiplier() ?? 1;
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
export function runWithActiveHeldItemConsumer<R>(consume: () => void, body: () => R): R {
  const prev = activeConsumeCallback;
  activeConsumeCallback = consume;
  try {
    return body();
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

/**
 * Binds an active persistent charge owner (CustomHeldItemModifier or CustomPassiveItemModifier)
 * for the duration of `body` so V2 charge conditions & effects with `slot = "default"` read and
 * mutate the item's persistent charges directly.
 */
export function runWithActiveChargeOwner<R>(owner: ActiveChargeOwner | undefined, body: () => R): R {
  if (!owner) {
    return body();
  }
  activeChargeOwners.push(owner);
  try {
    return body();
  } finally {
    activeChargeOwners.pop();
  }
}

export function getActiveChargeOwnerLabel(): string | undefined {
  return activeChargeOwners.at(-1)?.label;
}

/** Read current charge count for `pokemon` (item-backed when inside a configured item, else battleData). */
export function getChargeCount(pokemon: Pokemon, slot = "default"): number {
  const key = (slot || "default").trim() || "default";
  const owner = activeOwnerFor(key);
  if (owner) {
    return owner.getCharges();
  }
  return getSlotMap(pokemon).get(key)?.value ?? 0;
}

/** Read max charge cap for `pokemon` (item-backed maxCharges when configured, else stored/fallback max). */
export function getMaxChargeCount(pokemon: Pokemon, slot = "default", fallbackMax = 10): number {
  const key = (slot || "default").trim() || "default";
  const owner = activeOwnerFor(key);
  if (owner) {
    return owner.getMaxCharges();
  }
  return getSlotMap(pokemon).get(key)?.max ?? fallbackMax;
}

/** Add `amount` charges clamped to [0, max]. Returns the updated charge count. */
export function addChargeCount(pokemon: Pokemon, amount: number, maxOverride?: number, slot = "default"): number {
  const key = (slot || "default").trim() || "default";
  const owner = activeOwnerFor(key);
  if (owner) {
    const cap = owner.getMaxCharges();
    const next = Math.max(0, Math.min(cap, owner.getCharges() + Math.round(amount)));
    owner.setCharges(next);
    return next;
  }
  const map = getSlotMap(pokemon);
  const existing = map.get(key);
  const cap = Math.max(1, Math.min(99, Math.round(maxOverride ?? existing?.max ?? 10)));
  const next = Math.max(0, Math.min(cap, (existing?.value ?? 0) + Math.round(amount)));
  map.set(key, { value: next, max: cap });
  return next;
}

/** Atomically spend `amount` charges if at least `amount` are held. Returns true iff spent. */
export function spendChargeCount(pokemon: Pokemon, amount: number, slot = "default"): boolean {
  const cost = Math.max(1, Math.round(amount));
  const key = (slot || "default").trim() || "default";
  const owner = activeOwnerFor(key);
  if (owner) {
    const cur = owner.getCharges();
    if (cur < cost) {
      return false;
    }
    owner.setCharges(cur - cost);
    return true;
  }
  const map = getSlotMap(pokemon);
  const existing = map.get(key);
  const cur = existing?.value ?? 0;
  if (cur < cost) {
    return false;
  }
  map.set(key, { value: cur - cost, max: existing?.max ?? 10 });
  return true;
}

/** Directly set charge count clamped to [0, max]. Returns the new charge count. */
export function setChargeCount(pokemon: Pokemon, value: number, maxOverride?: number, slot = "default"): number {
  const key = (slot || "default").trim() || "default";
  const owner = activeOwnerFor(key);
  if (owner) {
    const cap = owner.getMaxCharges();
    const next = Math.max(0, Math.min(cap, Math.round(value)));
    owner.setCharges(next);
    return next;
  }
  const map = getSlotMap(pokemon);
  const existing = map.get(key);
  const cap = Math.max(1, Math.min(99, Math.round(maxOverride ?? existing?.max ?? 10)));
  const next = Math.max(0, Math.min(cap, Math.round(value)));
  map.set(key, { value: next, max: cap });
  return next;
}
