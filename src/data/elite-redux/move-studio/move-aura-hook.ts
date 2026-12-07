/*
 * SPDX-FileCopyrightText: 2024-2026 Pagefault Games
 *
 * SPDX-License-Identifier: AGPL-3.0-only
 */

import { type AbAttr, AbilityAttrs } from "#abilities/ab-attrs";
import type { Pokemon } from "#field/pokemon";
import type { AbAttrMap, AbAttrParamMap, AbAttrString } from "#types/ability-types";
import { compileComposition } from "../ability-studio/vocabulary/evaluate/compile-composition";
import type { MoveAuraDuration, MoveAuraSpec } from "./move-blueprint";
import { registerCustomMoveAuraHooks } from "./move-runtime-hooks";

export interface ActiveMoveAura {
  readonly id: string;
  readonly name: string;
  readonly attrs: readonly AbAttr[];
  /** Remaining turns (`null` = until switch-out or rest-of-battle). */
  remainingTurns: number | null;
  readonly clearOnSwitch: boolean;
  readonly clearOnBattleEnd: boolean;
}

/** Per-Pokemon active Move Studio auras (auto-cleaned on faint/switch/expiry). */
const pokemonAuras = new WeakMap<Pokemon, ActiveMoveAura[]>();

/** Arena/side-wide active Move Studio auras keyed by "player" | "enemy" | "field". */
const sideAuras: Record<"player" | "enemy" | "field", ActiveMoveAura[]> = {
  player: [],
  enemy: [],
  field: [],
};

function parseDuration(duration: MoveAuraDuration): { turns: number | null; clearOnSwitch: boolean } {
  switch (duration) {
    case "1-turn":
      return { turns: 1, clearOnSwitch: true };
    case "2-turns":
      return { turns: 2, clearOnSwitch: true };
    case "3-turns":
      return { turns: 3, clearOnSwitch: true };
    case "4-turns":
      return { turns: 4, clearOnSwitch: true };
    case "5-turns":
      return { turns: 5, clearOnSwitch: true };
    case "until-switch":
      return { turns: null, clearOnSwitch: true };
    case "rest-of-battle":
      return { turns: null, clearOnSwitch: false };
    default:
      return { turns: 3, clearOnSwitch: true };
  }
}

export function applyMoveAuraToPokemon(pokemon: Pokemon, spec: MoveAuraSpec, keySuffix = ""): ActiveMoveAura | null {
  const attrs = compileComposition(spec.rules);
  if (attrs.length === 0) {
    return null;
  }
  const { turns, clearOnSwitch } = parseDuration(spec.duration);
  const auraId = `${spec.id ?? spec.name}${keySuffix}`;
  const entry: ActiveMoveAura = {
    id: auraId,
    name: spec.name,
    attrs,
    remainingTurns: turns,
    clearOnSwitch,
    clearOnBattleEnd: true,
  };
  let list = pokemonAuras.get(pokemon);
  if (!list) {
    list = [];
    pokemonAuras.set(pokemon, list);
  }
  // Refresh in place if already active so a move doesn't stack infinitely onto itself
  const existing = list.findIndex(a => a.id === auraId);
  if (existing >= 0) {
    list[existing] = entry;
  } else {
    list.push(entry);
  }
  return entry;
}

export function applyMoveAuraToSide(
  side: "player" | "enemy" | "field",
  spec: MoveAuraSpec,
  keySuffix = "",
): ActiveMoveAura | null {
  const attrs = compileComposition(spec.rules);
  if (attrs.length === 0) {
    return null;
  }
  const { turns } = parseDuration(spec.duration);
  const auraId = `${spec.id ?? spec.name}${keySuffix}`;
  const entry: ActiveMoveAura = {
    id: auraId,
    name: spec.name,
    attrs,
    remainingTurns: turns,
    clearOnSwitch: false,
    clearOnBattleEnd: true,
  };
  const list = sideAuras[side];
  const existing = list.findIndex(a => a.id === auraId);
  if (existing >= 0) {
    list[existing] = entry;
  } else {
    list.push(entry);
  }
  return entry;
}

export function getActiveMoveAuras(pokemon: Pokemon): readonly ActiveMoveAura[] {
  const own = pokemonAuras.get(pokemon) ?? [];
  const sideKey = pokemon.isPlayer() ? "player" : "enemy";
  const side = sideAuras[sideKey];
  const field = sideAuras.field;
  if (side.length === 0 && field.length === 0) {
    return own;
  }
  return [...own, ...side, ...field];
}

export function onMoveAuraPokemonSwitchOut(pokemon: Pokemon): void {
  const list = pokemonAuras.get(pokemon);
  if (!list || list.length === 0) {
    return;
  }
  const remaining = list.filter(a => !a.clearOnSwitch);
  if (remaining.length === 0) {
    pokemonAuras.delete(pokemon);
  } else {
    pokemonAuras.set(pokemon, remaining);
  }
}

export function tickMoveAurasOnTurnEnd(activePokemon: readonly Pokemon[]): void {
  for (const pokemon of activePokemon) {
    const list = pokemonAuras.get(pokemon);
    if (!list || list.length === 0) {
      continue;
    }
    const next: ActiveMoveAura[] = [];
    for (const aura of list) {
      if (aura.remainingTurns === null) {
        next.push(aura);
      } else {
        aura.remainingTurns -= 1;
        if (aura.remainingTurns > 0) {
          next.push(aura);
        }
      }
    }
    if (next.length === 0) {
      pokemonAuras.delete(pokemon);
    } else {
      pokemonAuras.set(pokemon, next);
    }
  }
  for (const key of ["player", "enemy", "field"] as const) {
    sideAuras[key] = sideAuras[key].filter(aura => {
      if (aura.remainingTurns === null) {
        return true;
      }
      aura.remainingTurns -= 1;
      return aura.remainingTurns > 0;
    });
  }
}

export function clearAllBattleMoveAuras(allPokemon?: readonly Pokemon[]): void {
  sideAuras.player = [];
  sideAuras.enemy = [];
  sideAuras.field = [];
  if (allPokemon) {
    for (const p of allPokemon) {
      pokemonAuras.delete(p);
    }
  }
}

/**
 * Called by `applyAbAttrs` (right beside `dispatchCustomHeldItemAttrs`) so any active
 * Move Studio timed Stance, Buff, or Curse Aura fires seamlessly during battle!
 */
export function dispatchCustomMoveAuraAttrs<T extends AbAttrString>(
  attrType: T,
  params: AbAttrParamMap[T],
  attrFilter?: (attr: AbAttrMap[T]) => boolean,
  messages?: string[],
): void {
  const pokemon = (params as { pokemon?: Pokemon }).pokemon;
  if (!pokemon) {
    return;
  }
  const auras = getActiveMoveAuras(pokemon);
  if (auras.length === 0) {
    return;
  }
  const targetClass = AbilityAttrs[attrType];
  if (!targetClass) {
    return;
  }
  for (const aura of auras) {
    for (const attr of aura.attrs) {
      if (!(attr instanceof targetClass)) {
        continue;
      }
      const typedAttr = attr as AbAttrMap[T];
      if (attrFilter && !attrFilter(typedAttr)) {
        continue;
      }
      const rawAttr = attr as unknown as {
        canApply(p: unknown): boolean;
        apply(p: unknown): unknown;
        getTriggerMessage?(p: unknown, ...rest: unknown[]): string | null;
      };
      if (!rawAttr.canApply(params)) {
        continue;
      }
      rawAttr.apply(params);
      if (messages && typeof rawAttr.getTriggerMessage === "function") {
        const msg = rawAttr.getTriggerMessage(pokemon, params);
        if (msg) {
          messages.push(msg);
        }
      }
    }
  }
}

export function ensureMoveAuraHooksRegistered(): void {
  registerCustomMoveAuraHooks({
    dispatch: dispatchCustomMoveAuraAttrs,
    onSwitchOut: onMoveAuraPokemonSwitchOut,
    onTurnEnd: tickMoveAurasOnTurnEnd,
    onBattleEnd: clearAllBattleMoveAuras,
  });
}
ensureMoveAuraHooksRegistered();
