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
