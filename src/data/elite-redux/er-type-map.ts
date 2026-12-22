/*
 * SPDX-FileCopyrightText: 2024-2026 Pagefault Games
 *
 * SPDX-License-Identifier: AGPL-3.0-only
 */

import { PokemonType } from "#enums/pokemon-type";

/**
 * ER's `typeT` ordering differs from pokerogue's `PokemonType` enum. This map
 * resolves an ER type id (0..19) to the matching pokerogue `PokemonType`.
 *
 * ER order: Normal, Fighting, Fire, Ice, Electric, Bug, Flying, Steel, Grass,
 *           Ground, Poison, Dark, Water, Psychic, Rock, Dragon, Ghost, Fairy,
 *           Mystery, None.
 * Pokerogue order: Normal, Fighting, Flying, Poison, Ground, Rock, Bug, Ghost,
 *                  Steel, Fire, Water, Grass, Electric, Psychic, Ice, Dragon,
 *                  Dark, Fairy.
 *
 * Sentinel 18 (Mystery) and 19 (None) map to `null` to signal "no type" —
 * callers should treat that as the absence of a secondary type, NOT
 * `PokemonType.UNKNOWN` (which is gameplay-typeless rather than data-absent).
 */
const ER_TYPE_TO_POKEROGUE: readonly (PokemonType | null)[] = [
  PokemonType.NORMAL, // 0
  PokemonType.FIGHTING, // 1
  PokemonType.FIRE, // 2
  PokemonType.ICE, // 3
  PokemonType.ELECTRIC, // 4
  PokemonType.BUG, // 5
  PokemonType.FLYING, // 6
  PokemonType.STEEL, // 7
  PokemonType.GRASS, // 8
  PokemonType.GROUND, // 9
  PokemonType.POISON, // 10
  PokemonType.DARK, // 11
  PokemonType.WATER, // 12
  PokemonType.PSYCHIC, // 13
  PokemonType.ROCK, // 14
  PokemonType.DRAGON, // 15
  PokemonType.GHOST, // 16
  PokemonType.FAIRY, // 17
  null, // 18 Mystery
  null, // 19 None
  PokemonType.STELLAR, // 20 Stellar - e.g. Terapagos Primal. Was missing, so mapErType
  // returned null for its primary type and the whole mega-form injection failed
  // ("ER mega target 1850 has no primary type"), leaving it unregistered as a Mega (#9).
];

export function mapErType(erTypeId: number | null): PokemonType | null {
  if (erTypeId === null || erTypeId < 0 || erTypeId >= ER_TYPE_TO_POKEROGUE.length) {
    return null;
  }
  return ER_TYPE_TO_POKEROGUE[erTypeId];
}
