/*
 * SPDX-FileCopyrightText: 2024-2026 Pagefault Games
 *
 * SPDX-License-Identifier: AGPL-3.0-only
 */

import { allBiomes, allSpecies, biomeDepths, catchableSpecies } from "#data/data-lists";
import { ER_BIOME_ECONOMY, resetErBiomeEconomyOverrides } from "#data/elite-redux/er-biome-economy";
import { getErBiomeEncounter, resetErBiomeEncounterOverrides } from "#data/elite-redux/er-biome-encounters";
import { getErBiomeItemFlavor, resetErBiomeItemFlavorOverrides } from "#data/elite-redux/er-biome-item-flavor";
import { getErBiomeRule, resetErBiomeRuleOverrides } from "#data/elite-redux/er-biome-rules";
import {
  BIOME_ID_END,
  BIOME_ID_TOWN,
  type BiomeOverridesBundle,
  computeBiomeBundleHash,
  computeBiomeDepths,
  computeHabitatRipple,
  effectiveRoster,
  findClosedPockets,
  STOCK_BIOME_IDS,
  STOCK_BIOME_KEY_BY_ID,
  simulateOfferedNodes,
  validateBiomeOverridesDelta,
  validateWorld,
  WORLD_TIME_OF_DAY,
  type WorldBiomeSnapshot,
} from "#data/elite-redux/world-studio/er-world-core";
import {
  getBiomeOverridesHash,
  hasActiveBiomeOverrides,
  initBiomeOverrides,
  isDailyBiomeDepthDeferred,
  rejectUnknownBiomePoolSpecies,
} from "#data/elite-redux/world-studio/init-biome-overrides";
import { getPacingContract, registerPacingContractProvider } from "#data/elite-redux/world-studio/pacing-contract";
import { BiomeId } from "#enums/biome-id";
import { BiomePoolTier } from "#enums/biome-pool-tier";
import { SpeciesId } from "#enums/species-id";
import { TimeOfDay } from "#enums/time-of-day";
import { initBiomeDepths } from "#init/init-biome-depths";
import { initBiomes } from "#init/init-biomes";
import { initCatchableSpecies } from "#init/init-catchable-species";
import { getEnumValues } from "#utils/enums";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import editorSpecies from "../../../../editor/data/all-species.json";

/** Reference upstream recursive walk (pre-extraction) used for golden parity testing. */
function legacyUpstreamBiomeDepths(): Record<number, [number, number]> {
  const out: Record<number, [number, number]> = {};
  out[BiomeId.TOWN] = [0, 1];
  const walk = (biomeId: BiomeId, depth: number): void => {
    const { biomeLinks } = allBiomes.get(biomeId)!;
    for (const linkedBiomeEntry of biomeLinks) {
      const linkedBiome = Array.isArray(linkedBiomeEntry) ? linkedBiomeEntry[0] : linkedBiomeEntry;
      const biomeChance = Array.isArray(linkedBiomeEntry) ? linkedBiomeEntry[1] : 1;
      if (
        !Object.hasOwn(out, linkedBiome)
        || biomeChance < out[linkedBiome][1]
        || (depth < out[linkedBiome][0] && biomeChance === out[linkedBiome][1])
      ) {
        out[linkedBiome] = [depth + 1, biomeChance];
        walk(linkedBiome as BiomeId, depth + 1);
      }
    }
  };
  walk(BiomeId.TOWN, 0);
  out[BiomeId.END] = [
    Object.values(out)
      .map(d => d[0])
      .reduce((max, val) => Math.max(max, val), 0) + 1,
    1,
  ];
  return out;
}

function snapshotStockBiomes(): WorldBiomeSnapshot[] {
  const out: WorldBiomeSnapshot[] = [];
  for (const [id, b] of allBiomes.entries()) {
    out.push({
      biomeId: id,
      key: STOCK_BIOME_KEY_BY_ID[id] ?? `BIOME_${id}`,
      biomeLinks: b.biomeLinks as readonly (number | readonly [number, number])[],
      pokemonPool: b.pokemonPool as unknown as Record<number, Record<number, readonly number[]>>,
      weatherPool: b.weatherPool as unknown as Record<number, number>,
      terrainPool: b.terrainPool as unknown as Record<number, number>,
    });
  }
  return out;
}

describe("Biome & World Studio — Phase 0 Core & Golden Parity", () => {
  beforeEach(() => {
    allBiomes.clear();
    initBiomes();
    resetErBiomeRuleOverrides();
    resetErBiomeEconomyOverrides();
    resetErBiomeEncounterOverrides();
    resetErBiomeItemFlavorOverrides();
  });

  afterEach(() => {
    registerPacingContractProvider(null);
    resetErBiomeRuleOverrides();
    resetErBiomeEconomyOverrides();
    resetErBiomeEncounterOverrides();
    resetErBiomeItemFlavorOverrides();
  });

  it("GOLDEN PARITY: computeBiomeDepths matches legacy initBiomeDepths byte-for-byte on all 35 stock biomes", () => {
    const legacy = legacyUpstreamBiomeDepths();
    initBiomeDepths();

    expect(Object.keys(biomeDepths).length).toBe(STOCK_BIOME_IDS.length);
    for (const id of STOCK_BIOME_IDS) {
      expect(biomeDepths[id]).toEqual(legacy[id]);
    }
    expect(biomeDepths[BIOME_ID_TOWN]).toEqual([0, 1]);
    const maxNonEnd = Math.max(...STOCK_BIOME_IDS.filter(id => id !== BIOME_ID_END).map(id => biomeDepths[id][0]));
    expect(biomeDepths[BIOME_ID_END]).toEqual([maxNonEnd + 1, 1]);
  });

  it("empty overlay is byte-identical to vanilla and hashes to 'vanilla'", () => {
    const before = legacyUpstreamBiomeDepths();
    const res = initBiomeOverrides({ schema: 1, meta: {}, biomes: {} });
    expect(res.appliedBiomes).toBe(0);
    expect(res.safeModeFallback).toBe(false);
    expect(res.bundleHash).toBe("vanilla");
    expect(getBiomeOverridesHash()).toBe("vanilla");
    expect(hasActiveBiomeOverrides()).toBe(false);

    initBiomeDepths();
    for (const id of STOCK_BIOME_IDS) {
      expect(biomeDepths[id]).toEqual(before[id]);
    }
  });

  it("applies valid sparse stock overlay cleanly and computes deterministic co-op bundle hash", () => {
    const bundle: BiomeOverridesBundle = {
      schema: 1,
      meta: {
        lastAckReason: "Test Volcano night shift",
        dailyEffectiveFromUtc: new Date(Date.now() + 3600_000).toISOString(),
      },
      biomes: {
        VOLCANO: {
          biomeLinks: [BiomeId.BEACH, BiomeId.ICE_CAVE],
          pokemonPool: {
            [String(BiomePoolTier.RARE)]: {
              [String(TimeOfDay.NIGHT)]: [SpeciesId.LARVESTA],
            },
          },
          trainerChance: 10,
          rules: { entryStatus: { kind: "burn", chance: 15 } },
          economy: { dear: ["EVO"], priceMod: 1.15 },
          encounters: { bossPct: 60 },
          itemFlavor: { pool: ["ER_FIRE_GEM", "ER_CHARCOAL"], chance: 30 },
        },
      },
    };

    const res = initBiomeOverrides(bundle);
    expect(res.safeModeFallback).toBe(false);
    expect(res.appliedBiomes).toBe(1);
    expect(res.dailyDeferred).toBe(true);
    expect(isDailyBiomeDepthDeferred()).toBe(true);
    expect(hasActiveBiomeOverrides()).toBe(true);
    expect(getBiomeOverridesHash()).toBe(computeBiomeBundleHash(bundle));
    expect(getBiomeOverridesHash()).not.toBe("vanilla");

    const volcano = allBiomes.get(BiomeId.VOLCANO)!;
    expect(volcano.biomeLinks).toEqual([BiomeId.BEACH, BiomeId.ICE_CAVE]);
    expect(volcano.trainerChance).toBe(10);
    expect(volcano.pokemonPool[BiomePoolTier.RARE][TimeOfDay.NIGHT]).toEqual([SpeciesId.LARVESTA]);
    expect(getErBiomeRule(BiomeId.VOLCANO)?.entryStatus).toEqual({ kind: "burn", chance: 15 });
    expect(ER_BIOME_ECONOMY[BiomeId.VOLCANO]?.priceMod).toBe(1.15);
    expect(getErBiomeEncounter(BiomeId.VOLCANO)?.bossPct).toBe(60);
    expect(getErBiomeItemFlavor(BiomeId.VOLCANO)).toEqual({ pool: ["ER_FIRE_GEM", "ER_CHARCOAL"], chance: 30 });
  });

  it("safe-mode rollback rejects links into END and leaves vanilla intact", () => {
    const originalLinks = allBiomes.get(BiomeId.VOLCANO)!.biomeLinks;
    const badBundle: BiomeOverridesBundle = {
      schema: 1,
      biomes: {
        VOLCANO: {
          biomeLinks: [BiomeId.BEACH, BIOME_ID_END],
        },
      },
    };

    expect(validateBiomeOverridesDelta(badBundle).ok).toBe(false);
    const res = initBiomeOverrides(badBundle);
    expect(res.safeModeFallback).toBe(true);
    expect(res.appliedBiomes).toBe(0);
    expect(getBiomeOverridesHash()).toBe("vanilla");
    expect(allBiomes.get(BiomeId.VOLCANO)!.biomeLinks).toEqual(originalLinks);
  });

  it("validateWorld catches unreachable biomes, dead ends, depth shifts, closed pockets, and habitat orphans", () => {
    const vanilla = snapshotStockBiomes();
    const vanillaLinks = new Map(vanilla.map(b => [b.biomeId, b.biomeLinks]));
    const vanillaDepths = computeBiomeDepths(vanillaLinks, { allBiomeIds: STOCK_BIOME_IDS }).depths;

    // 1. Clean vanilla world passes with 0 errors and 0 depth shifts
    const clean = validateWorld(vanilla, { vanillaDepths, vanillaBiomes: vanilla });
    expect(clean.ok).toBe(true);
    expect(clean.depthShifts).toHaveLength(0);

    // 2. Link TOWN directly to VOLCANO (weight 1) -> shifts VOLCANO to ring 1 (DEPTH_SHIFT warning)
    const shifted = vanilla.map(b =>
      b.biomeId === BiomeId.TOWN ? { ...b, biomeLinks: [...b.biomeLinks, BiomeId.VOLCANO] } : b,
    );
    const shiftedRes = validateWorld(shifted, { vanillaDepths, vanillaBiomes: vanilla });
    expect(shiftedRes.ok).toBe(true);
    expect(shiftedRes.depthShifts.length).toBeGreaterThan(0);
    expect(shiftedRes.warnings.some(w => w.code === "DEPTH_SHIFT")).toBe(true);

    // 3. Closed pocket detection (two nodes only linking to each other)
    const pockets = findClosedPockets(
      {
        [BiomeId.TOWN]: [BiomeId.PLAINS],
        [BiomeId.PLAINS]: [BiomeId.FAIRY_CAVE, BiomeId.GRASS],
        [BiomeId.GRASS]: [BiomeId.PLAINS],
        [BiomeId.FAIRY_CAVE]: [BiomeId.ICE_CAVE],
        [BiomeId.ICE_CAVE]: [BiomeId.FAIRY_CAVE],
      },
      [BiomeId.TOWN, BiomeId.PLAINS, BiomeId.GRASS, BiomeId.FAIRY_CAVE, BiomeId.ICE_CAVE],
    );
    expect(pockets).toEqual([[BiomeId.ICE_CAVE, BiomeId.FAIRY_CAVE]]);

    // 4. Effective roster & habitat ripple
    const effNight = effectiveRoster(
      {
        0: {
          [WORLD_TIME_OF_DAY.ALL]: [SpeciesId.VULPIX],
          [WORLD_TIME_OF_DAY.NIGHT]: [SpeciesId.LARVESTA],
        },
      },
      WORLD_TIME_OF_DAY.NIGHT,
    );
    expect(effNight[0]).toEqual([SpeciesId.VULPIX, SpeciesId.LARVESTA]);

    const ripple = computeHabitatRipple(
      [{ biomeId: BiomeId.VOLCANO, pokemonPool: { 0: { [WORLD_TIME_OF_DAY.ALL]: [SpeciesId.VULPIX] } } }],
      [{ biomeId: BiomeId.VOLCANO, pokemonPool: { 0: { [WORLD_TIME_OF_DAY.ALL]: [SpeciesId.LARVESTA] } } }],
    );
    expect(ripple.orphaned).toEqual([SpeciesId.VULPIX]);
    expect(ripple.newlyCatchable).toEqual([SpeciesId.LARVESTA]);
  });

  it("simulateOfferedNodes is deterministic and obeys visibility + no-loopback", () => {
    const linksMap = new Map(
      STOCK_BIOME_IDS.map(id => [id, allBiomes.get(id)!.biomeLinks as readonly (number | readonly [number, number])[]]),
    );
    const a = simulateOfferedNodes("seed-123", BiomeId.VOLCANO, linksMap, STOCK_BIOME_IDS, {
      prevBiomeId: BiomeId.BEACH,
      mapTier: 1,
    });
    const b = simulateOfferedNodes("seed-123", BiomeId.VOLCANO, linksMap, STOCK_BIOME_IDS, {
      prevBiomeId: BiomeId.BEACH,
      mapTier: 1,
    });
    expect(a).toEqual(b);
    expect(
      a.every(n => n.biomeId !== BiomeId.BEACH && n.biomeId !== BiomeId.VOLCANO && n.biomeId !== BiomeId.END),
    ).toBe(true);
    expect(a.filter(n => n.revealed).length).toBeLessThanOrEqual(3);
  });

  it("PacingContract stub reflects er-run-pacing constants and 40-wave arena clock", () => {
    const pacing = getPacingContract();
    expect(pacing.finalWave).toEqual({ classic: 200, sprint: 100 });
    expect(pacing.lateGameMargin).toBe(30);
    expect(pacing.endEntryWave("classic")).toBe(191);
    expect(pacing.isFinaleZone(140, "classic")).toBe(false);
    expect(pacing.isFinaleZone(170, "classic")).toBe(true);
    expect(pacing.clockPhase(0)).toBe("DAY");
    expect(pacing.clockPhase(15)).toBe("DUSK");
    expect(pacing.clockPhase(20)).toBe("NIGHT");
    expect(pacing.clockPhase(35)).toBe("DAWN");
    expect(pacing.clockPhase(140)).toBe("NIGHT");
    expect(pacing.clockPhase(140, 15)).toBe("DAWN");
  });
});

describe("biome pools naming species outside the SpeciesId enum", () => {
  const pool = (id: number): BiomeOverridesBundle => ({
    schema: 1,
    biomes: { PLAINS: { pokemonPool: { [BiomePoolTier.COMMON]: { [TimeOfDay.ALL]: [id] } } } },
  });
  afterEach(() => {
    initBiomes();
    initCatchableSpecies();
  });

  it("boots with an Elite Redux species in a pool", () => {
    const enumIds = new Set<number>(getEnumValues(SpeciesId));
    const erId = allSpecies.find(s => !enumIds.has(s.speciesId))!.speciesId;
    initBiomes();
    initBiomeOverrides(pool(erId));

    expect(rejectUnknownBiomePoolSpecies()).toEqual([]);
    initCatchableSpecies();

    expect((catchableSpecies as unknown as Record<number, unknown[]>)[erId]).toHaveLength(1);
  });

  it("uses the stock pool when a pool names no real species", () => {
    initBiomes();
    const stock = allBiomes.get(BiomeId.PLAINS)!.pokemonPool;
    initBiomeOverrides(pool(999999));
    const warn = vi.spyOn(console, "warn").mockImplementation(() => {});

    expect(rejectUnknownBiomePoolSpecies()).toEqual(["PLAINS"]);

    expect(allBiomes.get(BiomeId.PLAINS)!.pokemonPool).toBe(stock);
    expect(warn).toHaveBeenCalledWith(expect.stringContaining("999999"));
    warn.mockRestore();
  });

  it("is refused by the publish validator, which knows every stock pool species", () => {
    const known = new Set(editorSpecies.map(s => s.id));
    expect(validateBiomeOverridesDelta(pool(999999), known).ok).toBe(false);
    expect(validateBiomeOverridesDelta(pool(SpeciesId.PIKACHU), known).ok).toBe(true);
    initBiomes();
    const stockIds = [...allBiomes.values()].flatMap(b =>
      Object.values(b.pokemonPool).flatMap(timeMap => Object.values(timeMap).flat() as number[]),
    );
    expect(stockIds.filter(id => !known.has(id))).toEqual([]);
  });
});
