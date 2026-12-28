/*
 * SPDX-FileCopyrightText: 2024-2026 Pagefault Games
 *
 * SPDX-License-Identifier: AGPL-3.0-only
 */

import { speciesEggMoves } from "#balance/moves/egg-moves";
import { pokemonSpeciesLevelMoves } from "#balance/pokemon-level-moves";
import { tmSpecies } from "#balance/tm-species-map";
import { speciesTmMoves } from "#balance/tms";
import { allMoves } from "#data/data-lists";
import { MoveId } from "#enums/move-id";
import type { Move } from "#moves/move";
import { isStagingOrDevTestHost } from "#utils/staging-host";
import { getVocabularyJson } from "../ability-studio/vocabulary/vocabulary-json";
import customMovesJson from "../er-custom-moves.json";
import { compileCustomMoveBlueprint } from "./compile-custom-move";
import { ensureMoveAuraHooksRegistered } from "./move-aura-hook";
import type { CustomMoveBlueprintV1, CustomMoveCatalog } from "./move-blueprint";
import {
  getCustomMoveAnimRecolor,
  getCustomMoveAnimSource,
  getCustomMoveChargeAnimRecolor,
  getCustomMoveChargeAnimSource,
  setCustomMoveAnimLayers,
  setCustomMoveAnimRecolor,
  setCustomMoveAnimSource,
  setCustomMoveChargeAnimLayers,
  setCustomMoveChargeAnimRecolor,
  setCustomMoveChargeAnimSource,
} from "./move-runtime-hooks";
import { snakeName, validateCustomMoveBlueprint } from "./validate-move";

export interface InitCustomMovesResult {
  registered: number;
  overridden: number;
  skippedInvalid: number;
  errors: string[];
}

export {
  getCustomMoveAnimRecolor,
  getCustomMoveAnimSource,
  getCustomMoveChargeAnimRecolor,
  getCustomMoveChargeAnimSource,
};

const registeredBlueprints = new Map<string, CustomMoveBlueprintV1>();
const slugById = new Map<number, string>();

export function getRegisteredCustomMoveBySlug(slug: string): CustomMoveBlueprintV1 | undefined {
  return registeredBlueprints.get(slug);
}

export function getRegisteredCustomMoveSlugById(id: number): string | undefined {
  return slugById.get(id);
}

/** Staging-only `?testMove=<slug>` helper so creators can playtest any custom move on wave 1. */
export function getStagingTestMoveId(): MoveId | null {
  if (typeof window === "undefined" || !window.location?.search) {
    return null;
  }
  if (!isStagingOrDevTestHost()) {
    return null;
  }
  const slug = new URLSearchParams(window.location.search).get("testMove")?.trim();
  if (!slug) {
    return null;
  }
  const bp = registeredBlueprints.get(slug);
  return bp ? (bp.id as MoveId) : null;
}

export function initCustomMoves(raw: unknown = customMovesJson): InitCustomMovesResult {
  ensureMoveAuraHooksRegistered();
  const result: InitCustomMovesResult = { registered: 0, overridden: 0, skippedInvalid: 0, errors: [] };
  if (!raw || typeof raw !== "object" || Array.isArray(raw)) {
    return result;
  }
  const catalog = raw as CustomMoveCatalog;
  const moveIdEnum = MoveId as unknown as Record<string | number, string | number>;

  const seenIds = new Set<number>();
  for (const [slug, bp] of Object.entries(catalog)) {
    const check = validateCustomMoveBlueprint(bp, slug, getVocabularyJson(), catalog);
    const errors = check.ok ? [] : [...check.errors];
    if (check.ok && seenIds.has(bp.id)) {
      errors.push(`duplicate move id ${bp.id}`);
    }
    if (errors.length > 0) {
      result.skippedInvalid++;
      result.errors.push(`${slug}: ${errors.join("; ")}`);
      console.warn(`[move-studio] skipping invalid move "${slug}": ${errors.join("; ")}`);
      continue;
    }
    seenIds.add(bp.id);
    try {
      const compiled = compileCustomMoveBlueprint(bp);
      (allMoves as Move[])[bp.id] = compiled;
      if (bp.mode === "custom") {
        const constKey = `ER_CUSTOM_MOVE_${snakeName(slug)}`;
        moveIdEnum[constKey] = bp.id;
        moveIdEnum[bp.id] = constKey;
        result.registered++;
      } else {
        result.overridden++;
      }
      if (bp.animSourceMoveId) {
        setCustomMoveAnimSource(bp.id, bp.animSourceMoveId);
      } else if (bp.baseMoveId) {
        setCustomMoveAnimSource(bp.id, bp.baseMoveId);
      }
      if (bp.chargeAnimSourceMoveId) {
        setCustomMoveChargeAnimSource(bp.id, bp.chargeAnimSourceMoveId);
      }
      const primaryAnimSrc = bp.animLayers?.[0]?.animSourceMoveId ?? bp.animSourceMoveId ?? bp.baseMoveId;
      if (primaryAnimSrc) {
        setCustomMoveAnimSource(bp.id, primaryAnimSrc);
      }
      const primaryChargeSrc = bp.chargeAnimLayers?.[0]?.animSourceMoveId ?? bp.chargeAnimSourceMoveId;
      if (primaryChargeSrc) {
        setCustomMoveChargeAnimSource(bp.id, primaryChargeSrc);
      }
      setCustomMoveAnimRecolor(bp.id, bp.animLayers?.[0]?.recolor ?? bp.animRecolor);
      setCustomMoveChargeAnimRecolor(bp.id, bp.chargeAnimLayers?.[0]?.recolor ?? bp.chargeAnimRecolor);
      setCustomMoveAnimLayers(bp.id, bp.animLayers);
      setCustomMoveChargeAnimLayers(bp.id, bp.chargeAnimLayers);
      registeredBlueprints.set(slug, bp);
      slugById.set(bp.id, slug);
    } catch (err) {
      result.skippedInvalid++;
      const msg = err instanceof Error ? err.message : String(err);
      result.errors.push(`${slug}: ${msg}`);
      console.warn(`[move-studio] failed to compile move "${slug}":`, err);
    }
  }
  return result;
}

/**
 * Applies optional level-up, egg-move, and TM learnset assignments from Move Studio blueprints.
 * Called right after `initEliteReduxMovesets()` / `initEliteReduxEggMoves()` / `initEliteReduxTmMoves()`.
 */
export function applyCustomMoveLearnsets(): { levelUp: number; eggMoves: number; tms: number } {
  const counts = { levelUp: 0, eggMoves: 0, tms: 0 };
  const levelMap = pokemonSpeciesLevelMoves as Record<number, [number, number][]>;
  const eggMap = speciesEggMoves as Record<number, number[]>;
  const tmMap = tmSpecies as Record<number, number[]>;

  for (const bp of registeredBlueprints.values()) {
    const la = bp.learnsetAssignments;
    if (!la) {
      continue;
    }
    for (const row of la.levelUp ?? []) {
      const list = (levelMap[row.speciesId] ??= []);
      if (!list.some(([lvl, mid]) => lvl === row.level && mid === bp.id)) {
        list.push([row.level, bp.id]);
        list.sort((a, b) => a[0] - b[0]);
        counts.levelUp++;
      }
    }
    for (const speciesId of la.eggMoves ?? []) {
      const list = (eggMap[speciesId] ??= []);
      if (!list.includes(bp.id)) {
        list.push(bp.id);
        counts.eggMoves++;
      }
    }
    if (la.tmCompatible && la.tmCompatible.length > 0) {
      const list = (tmMap[bp.id] ??= []);
      const invMap = speciesTmMoves as Record<number, number[]>;
      for (const speciesId of la.tmCompatible) {
        if (!list.includes(speciesId)) {
          list.push(speciesId);
          counts.tms++;
        }
        const inv = (invMap[speciesId] ??= []);
        if (!inv.includes(bp.id)) {
          inv.push(bp.id);
        }
      }
    }
  }
  return counts;
}
