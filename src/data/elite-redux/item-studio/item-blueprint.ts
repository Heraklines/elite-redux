/*
 * SPDX-FileCopyrightText: 2024-2026 Pagefault Games
 *
 * SPDX-License-Identifier: AGPL-3.0-only
 */

import type { AbilityStudioBlueprintV1 } from "../ability-studio/ability-blueprint";
import type { CompositionRuleV2 } from "../ability-studio/vocabulary/composition-types";
import type { ParamValues } from "../ability-studio/vocabulary/params";

export type CustomItemTier = "COMMON" | "GREAT" | "ULTRA" | "ROGUE" | "MASTER";
export type CustomItemKind = "held" | "consumable" | "passive";
export type CustomItemStackMode = "none" | "additive" | "multiplicative";
export type CustomItemPartyFilter = "any" | "injured" | "fainted" | "statused" | "can-evolve" | "has-moves";
export type CustomItemListPicker =
  | "none"
  | "known-moves"
  | "learnable-moves"
  | "tm-moves"
  | "abilities"
  | "innates"
  | "natures"
  | "stats"
  | "types"
  | "custom-list";

/** Parameterized V2 effect block reference (consumable or passive item effect). */
export interface ItemEffectRef {
  block: string;
  params?: ParamValues;
}

/** Legacy V1 instant effect shape — kept for backwards compatibility with older saved items. */
export interface CustomItemInstantEffect {
  kind: string;
  percent?: number;
  levels?: number;
  amount?: number;
}

export interface CustomItemChoiceOption {
  id: string;
  label: string;
  description?: string;
  /** V2 multi-effect list executed when the player chooses this option. */
  effects?: ItemEffectRef[];
  /** Legacy V1 single effect (used if `effects` is omitted). */
  effect?: CustomItemInstantEffect;
}

export interface CustomItemSelectionUi {
  partyPicker: boolean;
  partyFilter: CustomItemPartyFilter;
  listPicker: CustomItemListPicker;
  listTitle?: string;
  customOptions?: CustomItemChoiceOption[];
}

/**
 * Automatic charge reset cadence: `never` persists across waves and saves, `battle`/`wave` refill to the
 * starting charges after every won wave, `switch` refills when the holder leaves the field, and `biome`
 * refills whenever the run enters a new biome (once-per-biome relics such as Second Wind and Anchor).
 */
export type CustomChargeResetScope = "never" | "battle" | "wave" | "switch" | "biome";

/** Persistent or battle-scoped charge pool for Held Battle Items and Passive Relics. */
export interface CustomItemChargeConfig {
  /** Maximum charges this item can hold (1..99). */
  maxCharges: number;
  /** Starting charges when acquired (0..maxCharges; defaults to maxCharges). */
  startCharges?: number;
  /** Won waves required to recharge when below max (0 = manual/event charge gain only). */
  rechargeWaves?: number;
  /** Charges restored per recharge interval (0 or omitted = full refill to maxCharges). */
  rechargeAmount?: number;
  /** When true, transferring/stealing this item drains its charges to 0 (Ward Stone behavior). */
  drainOnSteal?: boolean;
  /** Automatic charge reset cadence ("never" persists across waves and saves). */
  resetScope?: CustomChargeResetScope;
}

export interface CustomItemSpeciesFilter {
  species?: string[];
  types?: string[];
  notFullyEvolved?: boolean;
}

export interface CustomItemBlueprint {
  version: 1;
  id: string;
  name: string;
  description: string;
  kind: CustomItemKind;
  tier: CustomItemTier;
  weight: number;
  maxStack: number;
  icon: string;
  iconTint?: string;
  customIconDataUrl?: string;
  /** Published er-assets custom icon URL (e.g. images/items/custom/<key>.png on Heraklines/er-assets). */
  customIconUrl?: string;
  /** Optional charge pool config (Ward Stones, kinetic batteries, recharging shields, etc.). */
  charges?: CustomItemChargeConfig;
  // Held battle items (and Party-Wide Battle Aura on `kind: "passive"`)
  consumable?: boolean;
  transferable?: boolean;
  stackMode?: CustomItemStackMode;
  lapsingWaves?: number;
  speciesFilter?: CustomItemSpeciesFilter;
  composition?: CompositionRuleV2[];
  /** Optional full Ability Studio blueprint (V2 composition + modifiers + componentRules + includes). */
  studioBlueprint?: AbilityStudioBlueprintV1;
  // Consumable / List-Picker UI items
  ui?: CustomItemSelectionUi;
  /** V2 parameterized effect pipeline executed in order. */
  effects?: ItemEffectRef[];
  /** Legacy V1 instant effect (migrated automatically when `effects` is absent). */
  effect?: CustomItemInstantEffect;
  chainedEffects?: CustomItemInstantEffect[];
  // Run-Wide / Party Passive items (`kind: "passive"`)
  passiveEffects?: ItemEffectRef[];
}

export type CustomItemCatalog = Record<string, CustomItemBlueprint>;
