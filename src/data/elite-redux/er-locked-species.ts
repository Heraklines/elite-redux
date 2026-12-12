/*
 * SPDX-FileCopyrightText: 2024-2026 Pagefault Games
 *
 * SPDX-License-Identifier: AGPL-3.0-only
 */

// Registry of unfinished species and forms ("locked"). Data rows that carry `locked: true`
// (PitchSpeciesDef, NewcomerFormDef) register here when their module loads. Locked content stays
// spawnable by dev tools but is kept out of every random pool: stone offers, trainer rolls,
// wild rolls, generic pools (Weird Dream, GTS, ...), evolution edges, starters and eggs.
// Leaf module on purpose: pool-ban code can import it without import cycles.

import { ErSpeciesId } from "#enums/er-species-id";

const lockedSpeciesIds = new Set<number>();
const lockedForms = new Set<string>();

const formKeyOf = (speciesId: number, formKey: string): string => `${speciesId}:${formKey}`;

export function lockErSpecies(speciesId: number): void {
  lockedSpeciesIds.add(speciesId);
}

export function lockErForm(speciesId: number, formKey: string): void {
  lockedForms.add(formKeyOf(speciesId, formKey));
}

/** Undo {@linkcode lockErSpecies}; tests use it to put a temporary lock back. */
export function unlockErSpecies(speciesId: number): void {
  lockedSpeciesIds.delete(speciesId);
}

/** Undo {@linkcode lockErForm}; tests use it to put a temporary lock back. */
export function unlockErForm(speciesId: number, formKey: string): void {
  lockedForms.delete(formKeyOf(speciesId, formKey));
}

/** True if the standalone species is locked (unfinished, dev-spawn only). */
export function isErLockedSpecies(speciesId: number): boolean {
  return lockedSpeciesIds.has(speciesId);
}

/** True if the species itself, or this specific form of it, is locked. */
export function isErLockedForm(speciesId: number, formKey: string): boolean {
  return lockedSpeciesIds.has(speciesId) || lockedForms.has(formKeyOf(speciesId, formKey));
}

// Species whose shipped front.png is still the '?' placeholder: locked until real sprites exist.
for (const id of [ErSpeciesId.SLATE, ErSpeciesId.HEATRAN_MEGA, ErSpeciesId.DARKRAI_MEGA, ErSpeciesId.ZERAORA_MEGA]) {
  lockErSpecies(id);
}
