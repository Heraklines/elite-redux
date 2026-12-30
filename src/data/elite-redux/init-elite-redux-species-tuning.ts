/*
 * SPDX-FileCopyrightText: 2024-2026 Pagefault Games
 *
 * SPDX-License-Identifier: AGPL-3.0-only
 */

// =============================================================================
// Elite Redux — editor-managed per-species tuning (egg tier + starter cost).
//
// The DATA lives in `er-species-tuning.json` (speciesConst → partial tuning)
// so the team balancing editor can read/write it without touching TypeScript:
//
//   { "SPECIES_PIKACHU": { "eggTier": 2, "cost": 5 } }
//
// Overrides are ADDITIVE: an absent species (or an absent field) means the
// vanilla / init-computed value stays untouched. `eggTier` is the serialized
// EggTier value (0 COMMON / 1 RARE / 2 EPIC / 3 LEGENDARY) — values map BY KEY
// onto the existing enum, never by repositioning.
//
// This pass runs LAST in the egg-tier/cost init chain (after
// initEliteReduxEggTiers + initEliteReduxStarterCosts), so a committed editor
// edit is the final word. It only overrides species that are STILL PRESENT in
// the respective table — species removed earlier (battle-only forms, egg-pool
// bans) are never re-added by a stale tuning entry.
//
// speciesConst → pokerogue id resolution mirrors init-elite-redux-egg-moves.ts:
//   - vanilla species → the `SpeciesId` enum (SPECIES_PIKACHU → SpeciesId.PIKACHU)
//   - ER customs      → the ER id-map (draft id → pokerogue id)
// =============================================================================

import { speciesEggTiers } from "#balance/species-egg-tiers";
import { speciesStarterCosts } from "#balance/starters";
import { allSpecies } from "#data/data-lists";
import { resolveErEditorSpeciesId } from "#data/elite-redux/er-editor-species-resolver";
import { ER_SPECIES } from "#data/elite-redux/er-species";
import { resolveErAltFormsOnBase } from "#data/elite-redux/init-elite-redux-pokedex-overrides";
import type { EggTier } from "#enums/egg-type";
import { PokemonType } from "#enums/pokemon-type";
import speciesTuningJson from "./er-species-tuning.json";

export interface ErSpeciesTuningEntry {
  /** Serialized EggTier value: 0 COMMON / 1 RARE / 2 EPIC / 3 LEGENDARY. */
  eggTier?: number;
  /** Starter-select point cost. */
  cost?: number;
  /** Base stats override: [hp, atk, def, spa, spd, spe], each integer 1-255. */
  baseStats?: number[];
  /** Type list override: 1-6 unique PokemonType names (e.g. ["DRAGON", "POISON", "WATER"]). */
  types?: string[];
  /** Optional display name override (1-40 printable characters, survives localize()). */
  name?: string;
}

export type ErSpeciesTuning = Record<string, ErSpeciesTuningEntry>;

export interface ErPreOverrideSpeciesTuningEntry {
  cost?: number;
  eggTier?: number;
  baseStats?: number[];
  types?: string[];
  name?: string;
}

/** True pre-override species tuning (first write per field wins). */
export const erPreOverrideSpeciesTuning: Record<number, ErPreOverrideSpeciesTuningEntry> = {};

export interface InitEliteReduxSpeciesTuningResult {
  /** Egg-tier overrides applied. */
  eggTiersApplied: number;
  /** Starter-cost overrides applied. */
  costsApplied: number;
  /** Base-stat overrides applied. */
  baseStatsApplied?: number;
  /** Type-list overrides applied. */
  typesApplied?: number;
  /** Display-name overrides applied. */
  namesApplied?: number;
  /** Entries skipped because the species is not (or no longer) in the target table. */
  skippedAbsent: number;
  /** speciesConsts that didn't resolve to a pokerogue id (id-map drift). */
  skippedUnmapped: number;
}

/** Resolve a speciesConst to its live pokerogue species id (vanilla, ER custom, newcomer, or pitch). */
function resolveSpeciesId(speciesConst: string, draftIdByConst: ReadonlyMap<string, number>): number | undefined {
  return resolveErEditorSpeciesId(speciesConst, draftIdByConst);
}

/**
 * Apply the editor-managed species tuning over the live egg-tier + starter-cost
 * tables. `tuning` is injectable for tests; production callers use the JSON.
 */
export function applyErSpeciesTuning(
  tuning: ErSpeciesTuning = speciesTuningJson as ErSpeciesTuning,
): InitEliteReduxSpeciesTuningResult {
  const result: InitEliteReduxSpeciesTuningResult = {
    eggTiersApplied: 0,
    costsApplied: 0,
    baseStatsApplied: 0,
    typesApplied: 0,
    namesApplied: 0,
    skippedAbsent: 0,
    skippedUnmapped: 0,
  };
  const speciesById = new Map(allSpecies.map(sp => [sp.speciesId, sp]));

  const draftIdByConst = new Map<string, number>();
  for (const draft of ER_SPECIES) {
    draftIdByConst.set(draft.speciesConst, draft.id);
  }

  const tiers = speciesEggTiers as Record<number, EggTier>;
  const costs = speciesStarterCosts as Record<number, number>;

  for (const [speciesConst, entry] of Object.entries(tuning)) {
    const pkrgId = resolveSpeciesId(speciesConst, draftIdByConst);
    if (pkrgId === undefined) {
      result.skippedUnmapped++;
      continue;
    }
    // A Mega is played as a form of its base species, so its edits must reach that form and not only the
    // standalone record. The species' own "" form is always included (Luxray Redux is both a form and a species).
    const altForms = resolveErAltFormsOnBase(speciesConst, draftIdByConst.get(speciesConst), draftIdByConst);
    const liveForms = [...altForms, { baseId: pkrgId, formKey: "" }].flatMap(
      ({ baseId, formKey }) => speciesById.get(baseId)?.forms.filter(form => form.formKey === formKey) ?? [],
    );
    if (typeof entry.eggTier === "number" && entry.eggTier >= 0 && entry.eggTier <= 3) {
      if (Object.hasOwn(tiers, pkrgId)) {
        const snap = (erPreOverrideSpeciesTuning[pkrgId] ??= {});
        if (snap.eggTier === undefined) {
          snap.eggTier = tiers[pkrgId];
        }
        tiers[pkrgId] = entry.eggTier as EggTier;
        result.eggTiersApplied++;
      } else {
        result.skippedAbsent++;
      }
    }
    if (typeof entry.cost === "number" && entry.cost > 0) {
      if (Object.hasOwn(costs, pkrgId)) {
        const snap = (erPreOverrideSpeciesTuning[pkrgId] ??= {});
        if (snap.cost === undefined) {
          snap.cost = costs[pkrgId];
        }
        costs[pkrgId] = entry.cost;
        result.costsApplied++;
      } else {
        result.skippedAbsent++;
      }
    }
    if (
      Array.isArray(entry.baseStats)
      && entry.baseStats.length === 6
      && entry.baseStats.every(v => Number.isInteger(v) && v >= 1 && v <= 255)
    ) {
      const sp = speciesById.get(pkrgId);
      if (sp) {
        const snap = (erPreOverrideSpeciesTuning[pkrgId] ??= {});
        if (snap.baseStats === undefined) {
          snap.baseStats = [...sp.baseStats];
        }
        for (const target of [sp, ...liveForms]) {
          Object.assign(target, {
            baseStats: [...entry.baseStats],
            baseTotal: entry.baseStats.reduce((a, b) => a + b, 0),
          });
        }
        result.baseStatsApplied = (result.baseStatsApplied ?? 0) + 1;
      } else {
        result.skippedAbsent++;
      }
    }
    if (Array.isArray(entry.types) && entry.types.length > 0 && entry.types.length <= 6) {
      const resolved: PokemonType[] = [];
      const seen = new Set<PokemonType>();
      let valid = true;
      for (const raw of entry.types) {
        const key = String(raw || "").toUpperCase();
        const t = (PokemonType as unknown as Record<string, PokemonType | undefined>)[key];
        if (typeof t !== "number" || t < 0 || t > 17 || seen.has(t)) {
          valid = false;
          break;
        }
        seen.add(t);
        resolved.push(t);
      }
      if (valid && resolved.length > 0) {
        const sp = speciesById.get(pkrgId);
        if (sp) {
          const snap = (erPreOverrideSpeciesTuning[pkrgId] ??= {});
          if (snap.types === undefined) {
            const orig: PokemonType[] = [sp.type1];
            if (sp.type2 !== null) {
              orig.push(sp.type2);
            }
            orig.push(...sp.getExtraTypes());
            snap.types = orig.map(t => PokemonType[t]).filter(Boolean);
          }
          (sp as unknown as { type1: PokemonType; type2: PokemonType | null }).type1 = resolved[0];
          (sp as unknown as { type1: PokemonType; type2: PokemonType | null }).type2 = resolved[1] ?? null;
          sp.setExtraTypes(resolved.slice(2));
          for (const liveForm of liveForms) {
            const formTypes = liveForm as unknown as {
              type1: PokemonType;
              type2: PokemonType | null;
              setExtraTypes: (e: readonly PokemonType[]) => void;
            };
            formTypes.type1 = resolved[0];
            formTypes.type2 = resolved[1] ?? null;
            formTypes.setExtraTypes(resolved.slice(2));
          }
          result.typesApplied = (result.typesApplied ?? 0) + 1;
        } else {
          result.skippedAbsent++;
        }
      }
    }
    if (typeof entry.name === "string") {
      const trimmed = entry.name.trim();
      if (trimmed.length > 0 && trimmed.length <= 40 && ![...trimmed].some(ch => ch.charCodeAt(0) < 32)) {
        const sp = speciesById.get(pkrgId);
        if (sp) {
          const snap = (erPreOverrideSpeciesTuning[pkrgId] ??= {});
          if (snap.name === undefined) {
            snap.name = sp.name;
          }
          sp.name = trimmed;
          // Preserve custom display name even if PokemonSpecies.localize() runs later.
          const spRec = sp as unknown as { __erOrigLocalize?: () => void };
          const origLocalize = spRec.__erOrigLocalize ?? sp.localize;
          spRec.__erOrigLocalize = origLocalize;
          sp.localize = function () {
            origLocalize.call(this);
            this.name = trimmed;
          };
          result.namesApplied = (result.namesApplied ?? 0) + 1;
        } else {
          result.skippedAbsent++;
        }
      }
    }
  }

  return result;
}

/** Init-chain entry point (uses the committed JSON). */
export function initEliteReduxSpeciesTuning(): InitEliteReduxSpeciesTuningResult {
  return applyErSpeciesTuning();
}
