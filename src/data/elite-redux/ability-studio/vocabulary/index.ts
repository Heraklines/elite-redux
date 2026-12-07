/*
 * SPDX-FileCopyrightText: 2024-2026 Pagefault Games
 *
 * SPDX-License-Identifier: AGPL-3.0-only
 */

// PURE barrel: nothing exported here imports game code, so the editor worker may bundle it.
// The game-side evaluators live in ./evaluate/.

// biome-ignore lint/performance/noBarrelFile: the pure entry point the editor worker bundles
export * from "./block-categories";
export * from "./blocks";
export * from "./composition-types";
export * from "./conditions";
export * from "./dispatch-keys";
export { EFFECT_ALIASES, effectAliasOf, normalizeEffectRef } from "./effect-aliases";
export * from "./effects";
export * from "./enums";
export * from "./guards";
export * from "./params";
export * from "./slots";
export * from "./texts";
export * from "./validate-composition";
export { STATEFUL_CONDITION_IDS, validateCompositionWith, validateConditionSpecWith } from "./validate-core";
export * from "./vocabulary-json";
export * from "./when-registry";
export * from "./when-stations";
