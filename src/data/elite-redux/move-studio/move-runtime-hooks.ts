import type { MoveAnimLayerSpec, MoveAnimRecolorSpec } from "./move-blueprint";
/*
 * SPDX-FileCopyrightText: 2024-2026 Pagefault Games
 *
 * SPDX-License-Identifier: AGPL-3.0-only
 */

// Zero-runtime-import hook hub (mirrors item-studio/custom-item-hook.ts) so engine modules
// (`apply-ab-attrs.ts`, `pokemon.ts`, `battle-anims.ts`, `turn-end-phase.ts`, `battle-end-phase.ts`)
// never pull `compile-composition.ts` or `move.ts` into a module-init cycle.

import type { Pokemon } from "#field/pokemon";
import type { AbAttrMap, AbAttrParamMap, AbAttrString } from "#types/ability-types";

export type CustomMoveAuraDispatcher = <T extends AbAttrString>(
  attrType: T,
  params: AbAttrParamMap[T],
  attrFilter?: (attr: AbAttrMap[T]) => boolean,
  messages?: string[],
) => void;

let auraDispatcher: CustomMoveAuraDispatcher | null = null;
let switchOutHook: ((pokemon: Pokemon) => void) | null = null;
let turnEndHook: ((active: readonly Pokemon[]) => void) | null = null;
let battleEndHook: ((allPokemon?: readonly Pokemon[]) => void) | null = null;

const animSourceMap = new Map<number, number>();
const chargeAnimSourceMap = new Map<number, number>();

export function registerCustomMoveAuraHooks(hooks: {
  dispatch: CustomMoveAuraDispatcher;
  onSwitchOut: (pokemon: Pokemon) => void;
  onTurnEnd: (active: readonly Pokemon[]) => void;
  onBattleEnd: (allPokemon?: readonly Pokemon[]) => void;
}): void {
  auraDispatcher = hooks.dispatch;
  switchOutHook = hooks.onSwitchOut;
  turnEndHook = hooks.onTurnEnd;
  battleEndHook = hooks.onBattleEnd;
}

export function dispatchCustomMoveAuraAttrs<T extends AbAttrString>(
  attrType: T,
  params: AbAttrParamMap[T],
  attrFilter?: (attr: AbAttrMap[T]) => boolean,
  messages?: string[],
): void {
  auraDispatcher?.(attrType, params, attrFilter, messages);
}

export function onMoveAuraPokemonSwitchOut(pokemon: Pokemon): void {
  switchOutHook?.(pokemon);
}

export function tickMoveAurasOnTurnEnd(activePokemon: readonly Pokemon[]): void {
  turnEndHook?.(activePokemon);
}

export function clearAllBattleMoveAuras(allPokemon?: readonly Pokemon[]): void {
  battleEndHook?.(allPokemon);
}

export function setCustomMoveAnimSource(moveId: number, animSourceMoveId: number): void {
  animSourceMap.set(moveId, animSourceMoveId);
}

export function setCustomMoveChargeAnimSource(moveId: number, chargeAnimSourceMoveId: number): void {
  chargeAnimSourceMap.set(moveId, chargeAnimSourceMoveId);
}

export function getCustomMoveAnimSource(moveId: number): number | undefined {
  return animSourceMap.get(moveId);
}

export function getCustomMoveChargeAnimSource(moveId: number): number | undefined {
  return chargeAnimSourceMap.get(moveId);
}

const customMoveAnimRecolorMap = new Map<number, MoveAnimRecolorSpec>();
const customMoveChargeAnimRecolorMap = new Map<number, MoveAnimRecolorSpec>();

export function setCustomMoveAnimRecolor(moveId: number, spec: MoveAnimRecolorSpec | undefined): void {
  if (spec) {
    customMoveAnimRecolorMap.set(moveId, spec);
  } else {
    customMoveAnimRecolorMap.delete(moveId);
  }
}

export function getCustomMoveAnimRecolor(moveId: number): MoveAnimRecolorSpec | undefined {
  return customMoveAnimRecolorMap.get(moveId);
}

export function setCustomMoveChargeAnimRecolor(moveId: number, spec: MoveAnimRecolorSpec | undefined): void {
  if (spec) {
    customMoveChargeAnimRecolorMap.set(moveId, spec);
  } else {
    customMoveChargeAnimRecolorMap.delete(moveId);
  }
}

export function getCustomMoveChargeAnimRecolor(moveId: number): MoveAnimRecolorSpec | undefined {
  return customMoveChargeAnimRecolorMap.get(moveId);
}

const customMoveAnimLayersMap = new Map<number, MoveAnimLayerSpec[]>();
const customMoveChargeAnimLayersMap = new Map<number, MoveAnimLayerSpec[]>();

export function setCustomMoveAnimLayers(moveId: number, layers: MoveAnimLayerSpec[] | undefined): void {
  if (Array.isArray(layers) && layers.length > 0) {
    customMoveAnimLayersMap.set(moveId, layers);
  } else {
    customMoveAnimLayersMap.delete(moveId);
  }
}

export function getCustomMoveAnimLayers(moveId: number): MoveAnimLayerSpec[] | undefined {
  return customMoveAnimLayersMap.get(moveId);
}

export function setCustomMoveChargeAnimLayers(moveId: number, layers: MoveAnimLayerSpec[] | undefined): void {
  if (Array.isArray(layers) && layers.length > 0) {
    customMoveChargeAnimLayersMap.set(moveId, layers);
  } else {
    customMoveChargeAnimLayersMap.delete(moveId);
  }
}

export function getCustomMoveChargeAnimLayers(moveId: number): MoveAnimLayerSpec[] | undefined {
  return customMoveChargeAnimLayersMap.get(moveId);
}
