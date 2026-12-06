/*
 * SPDX-FileCopyrightText: 2024-2026 Pagefault Games
 *
 * SPDX-License-Identifier: AGPL-3.0-only
 */

import type { ComposedRule } from "../ability-studio/vocabulary/composition-types";

export type CustomItemTier = "COMMON" | "GREAT" | "ULTRA" | "ROGUE" | "MASTER";
export type CustomItemKind = "held" | "consumable";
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
  effect: CustomItemInstantEffect;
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
  // Held battle items (reusing Ability Studio V2 composition vocabulary)
  consumable?: boolean;
  transferable?: boolean;
  stackMode?: CustomItemStackMode;
  lapsingWaves?: number;
  speciesFilter?: CustomItemSpeciesFilter;
  composition?: ComposedRule[];
  // Consumable / List-Picker UI items
  ui?: CustomItemSelectionUi;
  effect?: CustomItemInstantEffect;
  chainedEffects?: CustomItemInstantEffect[];
}

export type CustomItemCatalog = Record<string, CustomItemBlueprint>;
