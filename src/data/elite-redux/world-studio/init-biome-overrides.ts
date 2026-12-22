/*
 * SPDX-FileCopyrightText: 2024-2026 Pagefault Games
 *
 * SPDX-License-Identifier: AGPL-3.0-only
 */

// =============================================================================
// Biome & World Studio Boot Loader (`er-biome-overrides.json`).
//
// Applies sparse stock-biome overlays after `initBiomes()` and BEFORE
// `initCatchableSpecies()` / `initBiomeDepths()`, with safe-mode rollback
// if an invalid bundle ever slips through. With an empty overlay
// (`{ schema: 1, biomes: {} }`), game boot is byte-identical to vanilla.
// =============================================================================

import { allBiomes, allSpecies } from "#data/data-lists";
import { setErBiomeEconomyOverride } from "#data/elite-redux/er-biome-economy";
import { setErBiomeEncounterOverride } from "#data/elite-redux/er-biome-encounters";
import { setErBiomeItemFlavorOverride } from "#data/elite-redux/er-biome-item-flavor";
import { setErBiomeRuleOverride } from "#data/elite-redux/er-biome-rules";
import {
  type BiomeOverrideEntry,
  type BiomeOverridesBundle,
  computeBiomeBundleHash,
  STOCK_BIOME_ID_BY_KEY,
  STOCK_BIOME_KEY_BY_ID,
  validateBiomeOverridesDelta,
  validateWorld,
  type WorldBiomeSnapshot,
} from "#data/elite-redux/world-studio/er-world-core";
import type { BiomeId } from "#enums/biome-id";
import type { BiomePoolTier } from "#enums/biome-pool-tier";
import type { TimeOfDay } from "#enums/time-of-day";
import type { Biome, BiomeLinks, BiomePokemonPools, TerrainPool, TrainerPools, WeatherPool } from "#types/biomes";
import biomeOverridesJson from "../er-biome-overrides.json";

export interface BiomeOverridesInitResult {
  appliedBiomes: number;
  bundleHash: string;
  safeModeFallback: boolean;
  dailyDeferred: boolean;
  warnings: string[];
  errors: string[];
}

let activeBundleHash = "vanilla";
let activeDailyEffectiveFromUtc: string | null = null;
const vanillaBiomeLinksSnapshot = new Map<BiomeId, BiomeLinks>();
/** Stock pools of the biomes whose pools an overlay replaced. */
const replacedStockPools = new Map<BiomeId, BiomePokemonPools>();

/** Active deterministic hash of the loaded biome overrides bundle (`"vanilla"` if empty). */
export function getBiomeOverridesHash(): string {
  return activeBundleHash;
}

/** True when a non-empty valid biome override bundle is active. */
export function hasActiveBiomeOverrides(): boolean {
  return activeBundleHash !== "vanilla";
}

/**
 * Returns true if the current UTC clock is still BEFORE a depth-shifting
 * commit's scheduled Daily rollover timestamp — allowing Daily Runs to keep
 * vanilla biome depths until the next UTC day boundary.
 */
export function isDailyBiomeDepthDeferred(nowMs = Date.now()): boolean {
  if (!activeDailyEffectiveFromUtc) {
    return false;
  }
  const targetMs = Date.parse(activeDailyEffectiveFromUtc);
  return Number.isFinite(targetMs) && nowMs < targetMs;
}

/** Vanilla `biomeLinks` map captured before overlays mutate `allBiomes`. */
export function getVanillaBiomeLinksSnapshot(): ReadonlyMap<BiomeId, BiomeLinks> {
  return vanillaBiomeLinksSnapshot;
}

function clonePokemonPools(src: BiomePokemonPools): Record<number, Record<number, number[]>> {
  const out: Record<number, Record<number, number[]>> = {};
  for (const [tierKey, todMap] of Object.entries(src)) {
    const tOut: Record<number, number[]> = {};
    for (const [todKey, list] of Object.entries(todMap)) {
      tOut[Number(todKey)] = [...(list as readonly number[])];
    }
    out[Number(tierKey)] = tOut;
  }
  return out;
}

function cloneTrainerPools(src: TrainerPools): Record<number, number[]> {
  const out: Record<number, number[]> = {};
  for (const [tierKey, list] of Object.entries(src)) {
    out[Number(tierKey)] = [...(list as readonly number[])];
  }
  return out;
}

function buildClonedBiome(base: Biome, entry: BiomeOverrideEntry): Biome {
  const pokemonPool = clonePokemonPools(base.pokemonPool);
  if (entry.pokemonPool) {
    for (const [tierKey, todMap] of Object.entries(entry.pokemonPool)) {
      const tNum = Number(tierKey) as BiomePoolTier;
      if (!pokemonPool[tNum]) {
        pokemonPool[tNum] = {};
      }
      if (todMap && typeof todMap === "object") {
        for (const [todKey, list] of Object.entries(todMap)) {
          if (Array.isArray(list)) {
            pokemonPool[tNum][Number(todKey) as TimeOfDay] = [...list];
          }
        }
      }
    }
  }

  const trainerPool = cloneTrainerPools(base.trainerPool);
  if (entry.trainerPool) {
    for (const [tierKey, list] of Object.entries(entry.trainerPool)) {
      if (Array.isArray(list)) {
        trainerPool[Number(tierKey) as BiomePoolTier] = [...list];
      }
    }
  }

  const weatherPool: WeatherPool = entry.weatherPool
    ? (Object.fromEntries(Object.entries(entry.weatherPool).map(([k, v]) => [Number(k), v])) as WeatherPool)
    : base.weatherPool;

  const terrainPool: TerrainPool = entry.terrainPool
    ? (Object.fromEntries(Object.entries(entry.terrainPool).map(([k, v]) => [Number(k), v])) as TerrainPool)
    : base.terrainPool;

  const biomeLinks: BiomeLinks = entry.biomeLinks ? (entry.biomeLinks as unknown as BiomeLinks) : base.biomeLinks;
  const trainerChance = typeof entry.trainerChance === "number" ? entry.trainerChance : base.trainerChance;
  const bgm = entry.bgm === null ? undefined : typeof entry.bgm === "string" ? entry.bgm : base.bgm;

  return {
    ...base,
    pokemonPool: pokemonPool as unknown as BiomePokemonPools,
    trainerPool: trainerPool as unknown as TrainerPools,
    trainerChance,
    weatherPool,
    terrainPool,
    bgm,
    biomeLinks,
  };
}

/**
 * Boot-time application of `er-biome-overrides.json` onto `allBiomes` and the
 * ER biome identity/economy/encounter/flavor tables.
 *
 * Accepts an optional explicit bundle for unit tests; defaults to the bundled
 * `er-biome-overrides.json`.
 */
export function initBiomeOverrides(bundleOverride?: BiomeOverridesBundle): BiomeOverridesInitResult {
  // Capture untouched vanilla links once
  if (vanillaBiomeLinksSnapshot.size === 0) {
    for (const [id, biome] of allBiomes.entries()) {
      vanillaBiomeLinksSnapshot.set(id, biome.biomeLinks);
    }
  }

  const bundle = (bundleOverride ?? (biomeOverridesJson as unknown as BiomeOverridesBundle)) || {
    schema: 1,
    biomes: {},
  };

  const biomesMap = bundle.biomes ?? {};
  const keys = Object.keys(biomesMap);
  if (keys.length === 0) {
    activeBundleHash = "vanilla";
    activeDailyEffectiveFromUtc = null;
    return {
      appliedBiomes: 0,
      bundleHash: "vanilla",
      safeModeFallback: false,
      dailyDeferred: false,
      warnings: [],
      errors: [],
    };
  }

  const schemaCheck = validateBiomeOverridesDelta(bundle);
  if (!schemaCheck.ok) {
    console.warn(`[world-studio] invalid er-biome-overrides.json (safe-mode vanilla fallback): ${schemaCheck.error}`);
    activeBundleHash = "vanilla";
    activeDailyEffectiveFromUtc = null;
    return {
      appliedBiomes: 0,
      bundleHash: "vanilla",
      safeModeFallback: true,
      dailyDeferred: false,
      warnings: [],
      errors: [schemaCheck.error],
    };
  }

  // Build candidate merged biome objects & verify full-world graph/roster invariants BEFORE mutating live tables
  const candidateBiomes = new Map<BiomeId, Biome>();
  for (const [id, base] of allBiomes.entries()) {
    const key = STOCK_BIOME_KEY_BY_ID[id];
    const patch = key ? biomesMap[key] : undefined;
    candidateBiomes.set(id, patch ? buildClonedBiome(base, patch) : base);
  }

  const snapshots: WorldBiomeSnapshot[] = [];
  for (const [id, b] of candidateBiomes.entries()) {
    const key = STOCK_BIOME_KEY_BY_ID[id] ?? `BIOME_${id}`;
    const patch = biomesMap[key];
    snapshots.push({
      biomeId: id,
      key,
      biomeLinks: b.biomeLinks as readonly (number | readonly [number, number])[],
      pokemonPool: b.pokemonPool as unknown as Record<number, Record<number, readonly number[]>>,
      weatherPool: b.weatherPool as unknown as Record<number, number>,
      terrainPool: b.terrainPool as unknown as Record<number, number>,
      rules: patch?.rules ?? undefined,
      economy: patch?.economy ?? undefined,
      encounters: patch?.encounters ?? undefined,
    });
  }

  const worldCheck = validateWorld(snapshots);
  if (!worldCheck.ok) {
    const errMsgs = worldCheck.errors.map(e => `${e.code}: ${e.message}`);
    console.warn("[world-studio] world invariant failure (safe-mode vanilla fallback):", errMsgs);
    activeBundleHash = "vanilla";
    activeDailyEffectiveFromUtc = null;
    return {
      appliedBiomes: 0,
      bundleHash: "vanilla",
      safeModeFallback: true,
      dailyDeferred: false,
      warnings: worldCheck.warnings.map(w => w.message),
      errors: errMsgs,
    };
  }

  // All invariants green — commit overlays atomically
  let appliedCount = 0;
  for (const [biomeKey, patch] of Object.entries(biomesMap)) {
    if (!patch) {
      continue;
    }
    const biomeId = STOCK_BIOME_ID_BY_KEY[biomeKey] as BiomeId | undefined;
    if (biomeId === undefined) {
      continue;
    }
    const nextBiome = candidateBiomes.get(biomeId);
    if (nextBiome) {
      if (patch.pokemonPool) {
        replacedStockPools.set(biomeId, allBiomes.get(biomeId)!.pokemonPool);
      }
      allBiomes.set(biomeId, nextBiome);
    }
    if (patch.rules !== undefined) {
      setErBiomeRuleOverride(biomeId, patch.rules);
    }
    if (patch.economy !== undefined) {
      setErBiomeEconomyOverride(biomeId, patch.economy);
    }
    if (patch.encounters !== undefined) {
      setErBiomeEncounterOverride(biomeId, patch.encounters);
    }
    if (patch.itemFlavor !== undefined) {
      setErBiomeItemFlavorOverride(biomeId, patch.itemFlavor);
    }
    appliedCount++;
  }

  activeBundleHash = computeBiomeBundleHash(bundle);
  activeDailyEffectiveFromUtc =
    typeof bundle.meta?.dailyEffectiveFromUtc === "string" && bundle.meta.dailyEffectiveFromUtc.trim()
      ? bundle.meta.dailyEffectiveFromUtc.trim()
      : null;

  return {
    appliedBiomes: appliedCount,
    bundleHash: activeBundleHash,
    safeModeFallback: false,
    dailyDeferred: isDailyBiomeDepthDeferred(),
    warnings: worldCheck.warnings.map(w => w.message),
    errors: [],
  };
}

/**
 * Put the stock pool back on every overlaid biome that names a species the game
 * does not have. Separate from {@linkcode initBiomeOverrides}, which runs before
 * any species is registered.
 *
 * @returns The keys of the biomes that were reverted
 */
export function rejectUnknownBiomePoolSpecies(): string[] {
  const known = new Set<number>(allSpecies.map(s => s.speciesId));
  const rejected: string[] = [];
  for (const [biomeId, stockPool] of replacedStockPools) {
    const biome = allBiomes.get(biomeId)!;
    const unknown = Object.values(clonePokemonPools(biome.pokemonPool))
      .flatMap(timeMap => Object.values(timeMap).flat())
      .filter(id => !known.has(id));
    if (unknown.length === 0) {
      continue;
    }
    const key = STOCK_BIOME_KEY_BY_ID[biomeId];
    console.warn(`[world-studio] ${key}: unknown species ${[...new Set(unknown)].join(", ")}, using the stock pool`);
    allBiomes.set(biomeId, { ...biome, pokemonPool: stockPool });
    rejected.push(key);
  }
  replacedStockPools.clear();
  return rejected;
}
