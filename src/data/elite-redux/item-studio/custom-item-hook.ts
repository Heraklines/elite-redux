/*
 * SPDX-FileCopyrightText: 2024-2026 Pagefault Games
 *
 * SPDX-License-Identifier: AGPL-3.0-only
 */

import type { AbAttrMap, AbAttrParamMap, AbAttrString } from "#types/ability-types";

export type CustomHeldItemDispatcher = <T extends AbAttrString>(
  attrType: T,
  params: AbAttrParamMap[T],
  attrFilter?: (attr: AbAttrMap[T]) => boolean,
  messages?: string[],
) => void;

let dispatcher: CustomHeldItemDispatcher | null = null;

export function registerCustomHeldItemDispatcher(fn: CustomHeldItemDispatcher): void {
  dispatcher = fn;
}

export function dispatchCustomHeldItemAttrs<T extends AbAttrString>(
  attrType: T,
  params: AbAttrParamMap[T],
  attrFilter?: (attr: AbAttrMap[T]) => boolean,
  messages?: string[],
): void {
  dispatcher?.(attrType, params, attrFilter, messages);
}
