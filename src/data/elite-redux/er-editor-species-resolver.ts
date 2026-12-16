/*
 * SPDX-FileCopyrightText: 2024-2026 Pagefault Games
 *
 * SPDX-License-Identifier: AGPL-3.0-only
 */

// =============================================================================
// Unified editor `speciesConst` → live pokerogue speciesId (and alt-form)
// resolver shared by every editor-managed override loader:
//   - init-elite-redux-pokedex-overrides.ts (learnsets, TM sets, abilities)
//   - init-elite-redux-egg-moves.ts         (er-egg-moves.json)
//   - init-elite-redux-species-tuning.ts    (er-species-tuning.json)
//
// Mirrors `dump-editor-data.test.ts` so every species the editor can emit —
// vanilla SpeciesId, ER customs (ER_SPECIES), 70000+ newcomer species
// (ER_NEWCOMER_EVO_SPECIES, Regitube, Webbed Bruiser, partner families),
// 70000+ fakemon/regional pitch species (ER_FAKEMON_PITCH_SPECIES), and
// newcomer alt-forms (ER_NEWCOMER_FORMS) — resolves identically at boot.
// =============================================================================

import { ER_FAKEMON_PITCH_EDITOR_SPECIES, ER_FAKEMON_PITCH_SPECIES } from "#data/elite-redux/er-fakemon-pitch-species";
import { ER_ID_MAP } from "#data/elite-redux/er-id-map";
import { ER_NEWCOMER_FORMS } from "#data/elite-redux/er-newcomer-forms";
import {
  ER_NEWCOMER_EVO_SPECIES,
  ER_NEWCOMER_PARTNER_FAMILY,
  ER_PARTNER_FAMILY,
  ER_REGITUBE_SPECIES_ID,
  ER_WEBBED_BRUISER_SPECIES_ID,
} from "#data/elite-redux/er-newcomer-species";
import { SpeciesId } from "#enums/species-id";

const constifyNewcomer = (name: string): string =>
  `SPECIES_${name
    .toUpperCase()
    .replace(/[^A-Z0-9]+/g, "_")
    .replace(/^_+|_+$/g, "")}`;

let cachedExtraSpeciesByConst: ReadonlyMap<string, number> | undefined;
let cachedNewcomerFormByConst: ReadonlyMap<string, { baseId: number; formKey: string }> | undefined;

/** Lazily built map of 70000+ newcomer + pitch speciesConst → live speciesId. */
export function getErExtraSpeciesIdByConst(): ReadonlyMap<string, number> {
  if (cachedExtraSpeciesByConst) {
    return cachedExtraSpeciesByConst;
  }
  const map = new Map<string, number>();
  for (const def of ER_NEWCOMER_EVO_SPECIES) {
    map.set(constifyNewcomer(def.name), def.speciesId);
    map.set(`SPECIES_${def.slug.toUpperCase()}`, def.speciesId);
  }
  map.set("SPECIES_REGITUBE", ER_REGITUBE_SPECIES_ID);
  map.set("SPECIES_WEBBED_BRUISER", ER_WEBBED_BRUISER_SPECIES_ID);
  for (const def of ER_PARTNER_FAMILY) {
    map.set(constifyNewcomer(def.name), def.partnerId);
  }
  for (const def of ER_NEWCOMER_PARTNER_FAMILY) {
    map.set(constifyNewcomer(def.name), def.partnerId);
  }
  for (const [speciesConst, entry] of Object.entries(ER_FAKEMON_PITCH_EDITOR_SPECIES)) {
    map.set(speciesConst, entry.id);
  }
  for (const def of ER_FAKEMON_PITCH_SPECIES) {
    map.set(def.editorConst ?? `SPECIES_${def.slug.toUpperCase()}`, def.id);
  }
  cachedExtraSpeciesByConst = map;
  return map;
}

/**
 * Resolve any editor `speciesConst` to its live pokerogue speciesId:
 *   1. ER custom via `draftIdByConst` + `ER_ID_MAP.species` (collision-safe)
 *   2. 70000+ newcomer or fakemon/regional pitch species
 *   3. Vanilla `SpeciesId` enum
 */
export function resolveErEditorSpeciesId(
  speciesConst: string,
  draftIdByConst: ReadonlyMap<string, number>,
): number | undefined {
  const draftId = draftIdByConst.get(speciesConst);
  if (draftId !== undefined) {
    const mapped = ER_ID_MAP.species[draftId];
    if (mapped !== undefined) {
      return mapped;
    }
  }
  const extraId = getErExtraSpeciesIdByConst().get(speciesConst);
  if (extraId !== undefined) {
    return extraId;
  }
  const vanillaId = (SpeciesId as unknown as Record<string, number | undefined>)[speciesConst.replace(/^SPECIES_/, "")];
  return typeof vanillaId === "number" ? vanillaId : undefined;
}

/**
 * Resolve a newcomer alt-form / Mega editor const (e.g. `SPECIES_ARCANINE_MEGA_X`)
 * to its live `{ baseId, formKey }` on the base species.
 */
export function resolveErNewcomerAltForm(speciesConst: string): { baseId: number; formKey: string } | undefined {
  if (!cachedNewcomerFormByConst) {
    const map = new Map<string, { baseId: number; formKey: string }>();
    for (const def of ER_NEWCOMER_FORMS) {
      const target = { baseId: def.baseSpecies as number, formKey: def.formKey };
      map.set(`SPECIES_${def.slug.toUpperCase()}`, target);
    }
    cachedNewcomerFormByConst = map;
  }
  return cachedNewcomerFormByConst.get(speciesConst);
}
