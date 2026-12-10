/*
 * SPDX-FileCopyrightText: 2024-2026 Pagefault Games
 *
 * SPDX-License-Identifier: AGPL-3.0-only
 */

// =============================================================================
// er-world-core — Pure, side-effect-free Biome & World engine module.
//
// Imported identically by:
//   1. Game Boot (`init-biome-depths.ts`, `init-biome-overrides.ts`, Co-op hash)
//   2. Publish Worker (`workers/er-editor-api/src/index.ts`)
//   3. Unit / Golden Parity Tests & Editor Data Generator
//
// Zero Phaser / globalScene / browser / Node imports so Depth Rings, graph
// invariants, habitat ripples, and bundle hashing can NEVER drift across layers.
// =============================================================================

export const BIOME_ID_TOWN = 0;
export const BIOME_ID_END = 50;

export const STOCK_BIOME_ID_BY_KEY: Readonly<Record<string, number>> = {
  TOWN: 0,
  PLAINS: 1,
  GRASS: 2,
  TALL_GRASS: 3,
  METROPOLIS: 4,
  FOREST: 5,
  SEA: 6,
  SWAMP: 7,
  BEACH: 8,
  LAKE: 9,
  SEABED: 10,
  MOUNTAIN: 11,
  BADLANDS: 12,
  CAVE: 13,
  DESERT: 14,
  ICE_CAVE: 15,
  MEADOW: 16,
  POWER_PLANT: 17,
  VOLCANO: 18,
  GRAVEYARD: 19,
  DOJO: 20,
  FACTORY: 21,
  RUINS: 22,
  WASTELAND: 23,
  ABYSS: 24,
  SPACE: 25,
  CONSTRUCTION_SITE: 26,
  JUNGLE: 27,
  FAIRY_CAVE: 28,
  TEMPLE: 29,
  SLUM: 30,
  SNOWY_FOREST: 31,
  ISLAND: 40,
  LABORATORY: 41,
  END: 50,
};

export const STOCK_BIOME_KEY_BY_ID: Readonly<Record<number, string>> = Object.fromEntries(
  Object.entries(STOCK_BIOME_ID_BY_KEY).map(([k, v]) => [v, k]),
);

export const STOCK_BIOME_IDS: readonly number[] = Object.values(STOCK_BIOME_ID_BY_KEY);

/** Mirrors `src/enums/time-of-day.ts` exactly (`ALL = -1`). */
export const WORLD_TIME_OF_DAY = {
  ALL: -1,
  DAWN: 0,
  DAY: 1,
  DUSK: 2,
  NIGHT: 3,
} as const;

export const SPECIFIC_TIMES_OF_DAY: readonly number[] = [
  WORLD_TIME_OF_DAY.DAWN,
  WORLD_TIME_OF_DAY.DAY,
  WORLD_TIME_OF_DAY.DUSK,
  WORLD_TIME_OF_DAY.NIGHT,
];

/** Mirrors `src/enums/biome-pool-tier.ts` (`0..8`). */
export const WORLD_POOL_TIERS: readonly number[] = [0, 1, 2, 3, 4, 5, 6, 7, 8];

export const WORLD_SHOP_CATEGORIES = [
  "HEAL",
  "BALLS",
  "BATTLE",
  "BERRY",
  "TM",
  "HELD",
  "EVO",
  "CANDY",
  "MINT",
  "PP",
  "VITAMIN",
  "ARCANE",
  "KEYSTONE",
] as const;

export type WorldShopCategory = (typeof WORLD_SHOP_CATEGORIES)[number];

export type WorldBiomeLink = number | readonly [number, number];

export type WorldPokemonPools = Record<number, Record<number, readonly number[]>>;
export type WorldTrainerPools = Record<number, readonly number[]>;

export interface WorldBiomeRuleOverride {
  weather?: number | null;
  terrain?: number | null;
  typeBoost?: { type: number; mult: number } | null;
  accuracyMult?: number | null;
  darkness?: boolean | null;
  groundedAccuracyMult?: number | null;
  swimmerSpdDrop?: boolean | null;
  groundedSpdDrop?: boolean | null;
  entryStatus?: { kind: "burn" | "frostbite"; chance: number } | null;
  bogChip?: boolean | null;
  perTurnHealFraction?: number | null;
  runNeverFails?: boolean | null;
  darkCritBoost?: boolean | null;
  fairyBlessing?: boolean | null;
  berrySaveChance?: number | null;
  statStageFreeze?: boolean | null;
  unresistedType?: number | null;
  moneyLossPctPerFaint?: number | null;
  shopNoHeal?: boolean | null;
  wildItemDropCount?: number | null;
  extraRewardSlots?: number | null;
  ambushChance?: number | null;
  ambushDefenseGate?: boolean | null;
  wildFusionChancePct?: number | null;
  wildItemCount?: { guaranteed: number; secondPct: number; thirdPct: number } | null;
  doubleBattleMult?: number | null;
  wildLevelBonus?: number | null;
  reduxFormBoost?: boolean | null;
  regionalBoost?: boolean | null;
}

export interface WorldBiomeEconomyOverride {
  cheap?: WorldShopCategory[];
  dear?: WorldShopCategory[];
  signature?: string[];
  priceMod?: number;
  buysDear?: WorldShopCategory | null;
  noShop?: boolean;
}

export interface WorldBiomeEncounterOverride {
  eventMult?: number | null;
  trainerMult?: number | null;
  bossPct?: number | null;
  bossEveryWave?: boolean | null;
  bossBars?: [number, number] | null;
  skipChance?: number | null;
  skipFallback?: { event: number; boss: number } | null;
}

export interface WorldBiomeItemFlavorOverride {
  pool: string[];
  chance: number;
}

export interface BiomeOverrideEntry {
  biomeLinks?: WorldBiomeLink[];
  pokemonPool?: Record<string, Record<string, number[]>>;
  trainerPool?: Record<string, number[]>;
  trainerChance?: number;
  weatherPool?: Record<string, number>;
  terrainPool?: Record<string, number>;
  bgm?: string | null;
  rules?: WorldBiomeRuleOverride | null;
  economy?: WorldBiomeEconomyOverride | null;
  encounters?: WorldBiomeEncounterOverride | null;
  itemFlavor?: WorldBiomeItemFlavorOverride | null;
}

export interface BiomeOverridesMeta {
  /** UTC ISO timestamp before which Daily Runs retain vanilla depths. */
  dailyEffectiveFromUtc?: string;
  /** Required staff note when acknowledging a Depth Shift warning. */
  lastAckReason?: string;
  /** Biome keys whose ring/weight changed on the acknowledged commit. */
  depthShiftedBiomes?: string[];
  updatedAt?: string;
}

export interface BiomeOverridesBundle {
  schema: 1;
  meta?: BiomeOverridesMeta;
  biomes: Record<string, BiomeOverrideEntry>;
}

export interface BiomeDepthTrace {
  parent: number | null;
  depth: number;
  linkWeight: number;
}

export interface BiomeDepthResult {
  depths: Record<number, [number, number]>;
  traces: Record<number, BiomeDepthTrace>;
  unreachable: number[];
}

export interface WorldBiomeSnapshot {
  biomeId: number;
  key: string;
  biomeLinks: readonly WorldBiomeLink[];
  pokemonPool: WorldPokemonPools;
  trainerPool?: WorldTrainerPools;
  trainerChance?: number;
  weatherPool?: Readonly<Record<number, number>>;
  terrainPool?: Readonly<Record<number, number>>;
  rules?: WorldBiomeRuleOverride;
  economy?: WorldBiomeEconomyOverride;
  encounters?: WorldBiomeEncounterOverride;
  itemFlavor?: WorldBiomeItemFlavorOverride | null;
  specialEntry?: boolean;
}

export type WorldIssueSeverity = "error" | "warning" | "info";

export interface WorldValidationIssue {
  code: string;
  severity: WorldIssueSeverity;
  biomeId?: number;
  biomeKey?: string;
  message: string;
  detail?: Record<string, unknown>;
}

export interface WorldDepthShiftEntry {
  biomeId: number;
  biomeKey: string;
  fromDepth: number | null;
  toDepth: number | null;
  fromWeight: number | null;
  toWeight: number | null;
}

export interface WorldValidationResult {
  ok: boolean;
  errors: WorldValidationIssue[];
  warnings: WorldValidationIssue[];
  infos: WorldValidationIssue[];
  depths: BiomeDepthResult;
  depthShifts: WorldDepthShiftEntry[];
  closedPockets: number[][];
}

export interface HabitatRippleResult {
  gained: { speciesId: number; biomeId: number }[];
  lost: { speciesId: number; biomeId: number }[];
  newlyCatchable: number[];
  orphaned: number[];
}

/**
 * Normalize a link entry into `[targetBiomeId, weight]` where unweighted links
 * have `weight = 1` ("always offered") and weighted tuples `[id, n]` mean
 * "offered 1 in n visits".
 */
export function normalizeBiomeLink(entry: WorldBiomeLink): [number, number] {
  if (Array.isArray(entry)) {
    return [Number(entry[0]), Math.max(1, Math.floor(Number(entry[1]) || 1))];
  }
  return [Number(entry), 1];
}

/**
 * Exact extraction of `src/init/init-biome-depths.ts`:
 * Recursive relaxation walk from `BiomeId.TOWN = [0, 1]`.
 * Prefers lower link weight first, then shallower depth (using the exact
 * `depth < existingDepth && weight === existingWeight` tie-break of upstream),
 * and assigns `BiomeId.END = [maxDepth + 1, 1]` synthetically afterward.
 */
export function computeBiomeDepths(
  linksByBiome: ReadonlyMap<number, readonly WorldBiomeLink[]> | Record<number, readonly WorldBiomeLink[]>,
  options?: { allBiomeIds?: readonly number[]; specialEntryIds?: ReadonlySet<number> },
): BiomeDepthResult {
  const getLinks = (id: number): readonly WorldBiomeLink[] => {
    if (linksByBiome instanceof Map) {
      return linksByBiome.get(id) ?? [];
    }
    return linksByBiome[id] ?? [];
  };

  const depths: Record<number, [number, number]> = {};
  const traces: Record<number, BiomeDepthTrace> = {};
  depths[BIOME_ID_TOWN] = [0, 1];
  traces[BIOME_ID_TOWN] = { parent: null, depth: 0, linkWeight: 1 };

  const traverse = (biomeId: number, depth: number, stackDepth: number): void => {
    if (stackDepth > 256 || biomeId === BIOME_ID_END) {
      return;
    }
    const links = getLinks(biomeId);
    for (const linkedEntry of links) {
      const [linkedBiome, biomeChance] = normalizeBiomeLink(linkedEntry);
      if (linkedBiome === BIOME_ID_END || !Number.isFinite(linkedBiome)) {
        continue;
      }
      const existing = depths[linkedBiome];
      if (!existing || biomeChance < existing[1] || (depth < existing[0] && biomeChance === existing[1])) {
        depths[linkedBiome] = [depth + 1, biomeChance];
        traces[linkedBiome] = { parent: biomeId, depth: depth + 1, linkWeight: biomeChance };
        traverse(linkedBiome, depth + 1, stackDepth + 1);
      }
    }
  };

  traverse(BIOME_ID_TOWN, 0, 0);

  let maxDepth = 0;
  for (const val of Object.values(depths)) {
    if (val[0] > maxDepth) {
      maxDepth = val[0];
    }
  }
  depths[BIOME_ID_END] = [maxDepth + 1, 1];
  traces[BIOME_ID_END] = { parent: null, depth: maxDepth + 1, linkWeight: 1 };

  const candidateIds =
    options?.allBiomeIds
    ?? (linksByBiome instanceof Map ? [...linksByBiome.keys()] : Object.keys(linksByBiome).map(Number));
  const specialSet = options?.specialEntryIds;
  const unreachable: number[] = [];
  for (const id of candidateIds) {
    if (id === BIOME_ID_END || specialSet?.has(id)) {
      continue;
    }
    if (!Object.hasOwn(depths, id)) {
      unreachable.push(id);
    }
  }

  return { depths, traces, unreachable };
}

/**
 * Tarjan strongly-connected-components finder that identifies closed sink pockets:
 * small closed subgraphs of non-END biomes whose outgoing links stay entirely
 * inside the pocket (meaning players can only escape via surprise nodes or finale routing).
 */
export function findClosedPockets(
  linksByBiome: ReadonlyMap<number, readonly WorldBiomeLink[]> | Record<number, readonly WorldBiomeLink[]>,
  biomeIds: readonly number[],
): number[][] {
  const getLinks = (id: number): readonly WorldBiomeLink[] => {
    if (linksByBiome instanceof Map) {
      return linksByBiome.get(id) ?? [];
    }
    return linksByBiome[id] ?? [];
  };

  const nodes = biomeIds.filter(id => id !== BIOME_ID_END);
  const nodeSet = new Set(nodes);
  let indexCounter = 0;
  const indices = new Map<number, number>();
  const lowlink = new Map<number, number>();
  const onStack = new Set<number>();
  const stack: number[] = [];
  const sccs: number[][] = [];

  const strongConnect = (v: number): void => {
    indices.set(v, indexCounter);
    lowlink.set(v, indexCounter);
    indexCounter++;
    stack.push(v);
    onStack.add(v);

    for (const entry of getLinks(v)) {
      const [w] = normalizeBiomeLink(entry);
      if (!nodeSet.has(w)) {
        continue;
      }
      if (!indices.has(w)) {
        strongConnect(w);
        lowlink.set(v, Math.min(lowlink.get(v)!, lowlink.get(w)!));
      } else if (onStack.has(w)) {
        lowlink.set(v, Math.min(lowlink.get(v)!, indices.get(w)!));
      }
    }

    if (lowlink.get(v) === indices.get(v)) {
      const comp: number[] = [];
      let w = -1;
      do {
        w = stack.pop()!;
        onStack.delete(w);
        comp.push(w);
      } while (w !== v);
      sccs.push(comp);
    }
  };

  for (const id of nodes) {
    if (!indices.has(id)) {
      strongConnect(id);
    }
  }

  const pockets: number[][] = [];
  const maxPocketSize = Math.max(2, Math.floor(nodes.length * 0.45));
  for (const comp of sccs) {
    if (comp.length < 2 || comp.length > maxPocketSize) {
      continue;
    }
    const compSet = new Set(comp);
    let hasEscape = false;
    for (const v of comp) {
      for (const entry of getLinks(v)) {
        const [w] = normalizeBiomeLink(entry);
        if (nodeSet.has(w) && !compSet.has(w)) {
          hasEscape = true;
          break;
        }
      }
      if (hasEscape) {
        break;
      }
    }
    if (!hasEscape) {
      pockets.push([...comp].sort((a, b) => a - b));
    }
  }

  return pockets;
}

/** Compute effective wild species list for a biome at a specific time of day (`ALL ∪ time`). */
export function effectiveRoster(pokemonPool: WorldPokemonPools, timeOfDay: number): Record<number, number[]> {
  const out: Record<number, number[]> = {};
  for (const tier of WORLD_POOL_TIERS) {
    const tierMap = pokemonPool[tier] ?? {};
    const allList = tierMap[WORLD_TIME_OF_DAY.ALL] ?? [];
    if (timeOfDay === WORLD_TIME_OF_DAY.ALL) {
      out[tier] = [...allList];
    } else {
      const timeList = tierMap[timeOfDay] ?? [];
      const seen = new Set<number>(allList);
      const merged = [...allList];
      for (const sp of timeList) {
        if (!seen.has(sp)) {
          seen.add(sp);
          merged.push(sp);
        }
      }
      out[tier] = merged;
    }
  }
  return out;
}

/** Pure equivalent of `initCatchableSpecies()`: speciesId → set of biomeIds hosting it. */
export function catchableFromPools(
  biomes: readonly Pick<WorldBiomeSnapshot, "biomeId" | "pokemonPool">[],
): Map<number, Set<number>> {
  const result = new Map<number, Set<number>>();
  for (const b of biomes) {
    for (const tier of WORLD_POOL_TIERS) {
      const tierMap = b.pokemonPool[tier];
      if (!tierMap) {
        continue;
      }
      for (const list of Object.values(tierMap)) {
        if (!Array.isArray(list)) {
          continue;
        }
        for (const speciesId of list) {
          let set = result.get(speciesId);
          if (!set) {
            set = new Set<number>();
            result.set(speciesId, set);
          }
          set.add(b.biomeId);
        }
      }
    }
  }
  return result;
}

/** Computes downstream Pokédex habitat deltas between vanilla and edited biome pools. */
export function computeHabitatRipple(
  vanillaBiomes: readonly Pick<WorldBiomeSnapshot, "biomeId" | "pokemonPool">[],
  draftBiomes: readonly Pick<WorldBiomeSnapshot, "biomeId" | "pokemonPool">[],
): HabitatRippleResult {
  const baseMap = catchableFromPools(vanillaBiomes);
  const draftMap = catchableFromPools(draftBiomes);
  const allSpecies = new Set<number>([...baseMap.keys(), ...draftMap.keys()]);

  const gained: { speciesId: number; biomeId: number }[] = [];
  const lost: { speciesId: number; biomeId: number }[] = [];
  const newlyCatchable: number[] = [];
  const orphaned: number[] = [];

  for (const sp of allSpecies) {
    const before = baseMap.get(sp) ?? new Set<number>();
    const after = draftMap.get(sp) ?? new Set<number>();
    for (const bid of after) {
      if (!before.has(bid)) {
        gained.push({ speciesId: sp, biomeId: bid });
      }
    }
    for (const bid of before) {
      if (!after.has(bid)) {
        lost.push({ speciesId: sp, biomeId: bid });
      }
    }
    if (before.size === 0 && after.size > 0) {
      newlyCatchable.push(sp);
    } else if (before.size > 0 && after.size === 0) {
      orphaned.push(sp);
    }
  }

  return { gained, lost, newlyCatchable, orphaned };
}

/**
 * Canonical world validator shared across Editor Web Worker, Publish Worker,
 * and Game Boot safe-mode check.
 */
export function validateWorld(
  biomes: readonly WorldBiomeSnapshot[],
  options?: {
    vanillaDepths?: Readonly<Record<number, [number, number]>>;
    vanillaBiomes?: readonly Pick<WorldBiomeSnapshot, "biomeId" | "pokemonPool">[];
    healSignatureKeys?: ReadonlySet<string>;
  },
): WorldValidationResult {
  const errors: WorldValidationIssue[] = [];
  const warnings: WorldValidationIssue[] = [];
  const infos: WorldValidationIssue[] = [];

  const byId = new Map<number, WorldBiomeSnapshot>();
  const linksMap = new Map<number, readonly WorldBiomeLink[]>();
  const specialIds = new Set<number>();

  for (const b of biomes) {
    byId.set(b.biomeId, b);
    linksMap.set(b.biomeId, b.biomeLinks ?? []);
    if (b.specialEntry) {
      specialIds.add(b.biomeId);
    }
  }

  const allIds = biomes.map(b => b.biomeId);
  const depths = computeBiomeDepths(linksMap, { allBiomeIds: allIds, specialEntryIds: specialIds });
  const closedPockets = findClosedPockets(linksMap, allIds);

  for (const id of depths.unreachable) {
    const b = byId.get(id);
    errors.push({
      code: "UNREACHABLE_FROM_TOWN",
      severity: "error",
      biomeId: id,
      biomeKey: b?.key ?? STOCK_BIOME_KEY_BY_ID[id],
      message: `${b?.key ?? `#${id}`} is unreachable from TOWN (drifted into Lost Lands).`,
    });
  }

  for (const b of biomes) {
    const links = b.biomeLinks ?? [];

    for (const raw of links) {
      const [targetId, weight] = normalizeBiomeLink(raw);
      if (targetId === BIOME_ID_END) {
        errors.push({
          code: "LINK_INTO_END",
          severity: "error",
          biomeId: b.biomeId,
          biomeKey: b.key,
          message: `${b.key} links into END. END is entered only via finale wave routing.`,
        });
      } else if (!byId.has(targetId)) {
        errors.push({
          code: "UNKNOWN_LINK_TARGET",
          severity: "error",
          biomeId: b.biomeId,
          biomeKey: b.key,
          message: `${b.key} links to unknown biome #${targetId}.`,
        });
      }
      if (!Number.isFinite(weight) || weight < 1) {
        errors.push({
          code: "INVALID_LINK_WEIGHT",
          severity: "error",
          biomeId: b.biomeId,
          biomeKey: b.key,
          message: `${b.key} has an invalid link weight (${String(weight)}).`,
        });
      }
    }

    if (b.biomeId !== BIOME_ID_END) {
      const liveExits = links.filter(e => {
        const [tid] = normalizeBiomeLink(e);
        return tid !== BIOME_ID_END && byId.has(tid);
      });
      if (liveExits.length === 0) {
        errors.push({
          code: "DEAD_END",
          severity: "error",
          biomeId: b.biomeId,
          biomeKey: b.key,
          message: `${b.key} has no outgoing exits — runs entering cannot move on.`,
        });
      } else if (liveExits.every(e => normalizeBiomeLink(e)[1] > 1)) {
        warnings.push({
          code: "ALL_EXITS_WEIGHTED",
          severity: "warning",
          biomeId: b.biomeId,
          biomeKey: b.key,
          message: `Every exit from ${b.key} is 1-in-n weighted; visits may roll zero base exits.`,
        });
      }
    }

    if (b.pokemonPool) {
      for (const tod of SPECIFIC_TIMES_OF_DAY) {
        const eff = effectiveRoster(b.pokemonPool, tod);
        const total = Object.values(eff).reduce((acc, list) => acc + list.length, 0);
        if (total === 0) {
          const todLabel = ["Dawn", "Day", "Dusk", "Night"][tod] ?? String(tod);
          errors.push({
            code: "EMPTY_ROSTER_AT_TIME",
            severity: "error",
            biomeId: b.biomeId,
            biomeKey: b.key,
            message: `${b.key} has zero wild Pokémon available during ${todLabel}.`,
            detail: { timeOfDay: tod },
          });
        }
      }
    }

    if (b.weatherPool) {
      const sum = Object.values(b.weatherPool).reduce((acc, w) => acc + (Number(w) > 0 ? Number(w) : 0), 0);
      if (sum <= 0) {
        errors.push({
          code: "EMPTY_WEATHER_POOL",
          severity: "error",
          biomeId: b.biomeId,
          biomeKey: b.key,
          message: `${b.key} weather pool weights sum to 0.`,
        });
      } else if (b.rules?.weather !== undefined && b.rules?.weather !== null) {
        const nonNoneEntries = Object.entries(b.weatherPool).filter(([k, w]) => Number(k) !== 0 && Number(w) > 0);
        if (nonNoneEntries.length > 0) {
          infos.push({
            code: "FORCED_WEATHER_SHADOWS_POOL",
            severity: "info",
            biomeId: b.biomeId,
            biomeKey: b.key,
            message: `${b.key} forces ambient weather, shadowing its weather pool.`,
          });
        }
      }
    }

    if (b.terrainPool) {
      const sum = Object.values(b.terrainPool).reduce((acc, w) => acc + (Number(w) > 0 ? Number(w) : 0), 0);
      if (sum <= 0) {
        errors.push({
          code: "EMPTY_TERRAIN_POOL",
          severity: "error",
          biomeId: b.biomeId,
          biomeKey: b.key,
          message: `${b.key} terrain pool weights sum to 0.`,
        });
      } else if (b.rules?.terrain !== undefined && b.rules?.terrain !== null) {
        const nonNoneEntries = Object.entries(b.terrainPool).filter(([k, w]) => Number(k) !== 0 && Number(w) > 0);
        if (nonNoneEntries.length > 0) {
          infos.push({
            code: "FORCED_TERRAIN_SHADOWS_POOL",
            severity: "info",
            biomeId: b.biomeId,
            biomeKey: b.key,
            message: `${b.key} forces ambient terrain, shadowing its terrain pool.`,
          });
        }
      }
    }

    const accFactors: number[] = [];
    if (b.rules?.darkness) {
      accFactors.push(0.9);
    }
    if (typeof b.rules?.accuracyMult === "number" && b.rules.accuracyMult !== 1) {
      accFactors.push(b.rules.accuracyMult);
    }
    if (typeof b.rules?.groundedAccuracyMult === "number" && b.rules.groundedAccuracyMult !== 1) {
      accFactors.push(b.rules.groundedAccuracyMult);
    }
    if (accFactors.length >= 2) {
      const combined = accFactors.reduce((a, c) => a * c, 1);
      infos.push({
        code: "STACKED_ACCURACY_MODS",
        severity: "info",
        biomeId: b.biomeId,
        biomeKey: b.key,
        message: `${b.key} stacks multiple accuracy modifiers (combined ×${combined.toFixed(2)}).`,
        detail: { combined },
      });
    }

    if (b.rules?.entryStatus && b.rules.entryStatus.chance <= 0) {
      infos.push({
        code: "ZERO_EFFECT_RULE",
        severity: "info",
        biomeId: b.biomeId,
        biomeKey: b.key,
        message: `${b.key} entry status chance is 0% (rule has no effect).`,
      });
    }
    if (typeof b.rules?.ambushChance === "number" && b.rules.ambushChance <= 0) {
      infos.push({
        code: "ZERO_EFFECT_RULE",
        severity: "info",
        biomeId: b.biomeId,
        biomeKey: b.key,
        message: `${b.key} ambush chance is 0% (rule has no effect).`,
      });
    }

    if (b.economy?.noShop && (b.economy.signature?.length ?? 0) > 0) {
      warnings.push({
        code: "SIGNATURE_SUPPRESSED_NO_SHOP",
        severity: "warning",
        biomeId: b.biomeId,
        biomeKey: b.key,
        message: `${b.key} has No Shop enabled; its ${b.economy.signature!.length} signature item(s) will never stock.`,
      });
    } else if (b.rules?.shopNoHeal && options?.healSignatureKeys && b.economy?.signature) {
      const blocked = b.economy.signature.filter(k => options.healSignatureKeys!.has(k));
      if (blocked.length > 0) {
        warnings.push({
          code: "SIGNATURE_SUPPRESSED_NO_HEAL",
          severity: "warning",
          biomeId: b.biomeId,
          biomeKey: b.key,
          message: `${b.key} has Shop No-Heal enabled; healing signature(s) (${blocked.join(", ")}) will never appear.`,
        });
      }
    }

    if (b.encounters?.bossEveryWave) {
      warnings.push({
        code: "BOSS_EVERY_WAVE_PACING",
        severity: "warning",
        biomeId: b.biomeId,
        biomeKey: b.key,
        message: `${b.key} runs Boss Every Wave — long rolled visits (up to 25 waves) create an intense boss gauntlet.`,
      });
    }
  }

  for (const pocket of closedPockets) {
    const names = pocket.map(id => byId.get(id)?.key ?? `#${id}`).join(" ⇄ ");
    warnings.push({
      code: "CLOSED_POCKET",
      severity: "warning",
      biomeId: pocket[0],
      biomeKey: byId.get(pocket[0])?.key,
      message: `Closed pocket (${names}): can only exit via surprise routes or finale routing.`,
      detail: { pocket },
    });
  }

  const depthShifts: WorldDepthShiftEntry[] = [];
  if (options?.vanillaDepths) {
    for (const b of biomes) {
      const prev = options.vanillaDepths[b.biomeId];
      const next = depths.depths[b.biomeId];
      const prevD = prev ? prev[0] : null;
      const nextD = next ? next[0] : null;
      const prevW = prev ? prev[1] : null;
      const nextW = next ? next[1] : null;
      if (prevD !== nextD || prevW !== nextW) {
        depthShifts.push({
          biomeId: b.biomeId,
          biomeKey: b.key,
          fromDepth: prevD,
          toDepth: nextD,
          fromWeight: prevW,
          toWeight: nextW,
        });
      }
    }
    if (depthShifts.length > 0) {
      warnings.push({
        code: "DEPTH_SHIFT",
        severity: "warning",
        message: `Depth Shift: ${depthShifts.length} biome(s) changed ring/weight — Daily Run & random-biome weighting will shift.`,
        detail: { shifts: depthShifts },
      });
    }
  }

  if (options?.vanillaBiomes) {
    const ripple = computeHabitatRipple(options.vanillaBiomes, biomes);
    if (ripple.orphaned.length > 0) {
      warnings.push({
        code: "SPECIES_LOST_LAST_HABITAT",
        severity: "warning",
        message: `${ripple.orphaned.length} species lost their last wild habitat.`,
        detail: { speciesIds: ripple.orphaned },
      });
    }
  }

  return {
    ok: errors.length === 0,
    errors,
    warnings,
    infos,
    depths,
    depthShifts,
    closedPockets,
  };
}

const VALID_SHOP_CATEGORY_SET = new Set<string>(WORLD_SHOP_CATEGORIES);

function isPlainRecord(v: unknown): v is Record<string, unknown> {
  return typeof v === "object" && v !== null && !Array.isArray(v);
}

/**
 * Validates a `biome-overrides.json` payload or delta for the publish worker
 * and game boot loader. Enforces structural schema, valid biome keys/IDs,
 * link invariants (no authored link into END, valid weight >= 1), and value bounds.
 */
export function validateBiomeOverridesDelta(delta: unknown): { ok: true } | { ok: false; error: string } {
  if (!isPlainRecord(delta)) {
    return { ok: false, error: "biome-overrides payload must be a JSON object." };
  }
  if (delta.schema !== undefined && delta.schema !== 1) {
    return { ok: false, error: `Unsupported biome-overrides schema version: ${String(delta.schema)}` };
  }
  if (delta.meta !== undefined && delta.meta !== null && !isPlainRecord(delta.meta)) {
    return { ok: false, error: "biome-overrides.meta must be an object." };
  }
  const biomes = delta.biomes;
  if (biomes === undefined) {
    return { ok: true };
  }
  if (!isPlainRecord(biomes)) {
    return { ok: false, error: "biome-overrides.biomes must be an object keyed by BiomeId name." };
  }

  for (const [biomeKey, entry] of Object.entries(biomes)) {
    if (!Object.hasOwn(STOCK_BIOME_ID_BY_KEY, biomeKey)) {
      return { ok: false, error: `Unknown stock biome key "${biomeKey}".` };
    }
    if (entry === null) {
      continue;
    }
    if (!isPlainRecord(entry)) {
      return { ok: false, error: `${biomeKey}: override entry must be an object or null.` };
    }

    if (entry.biomeLinks !== undefined && entry.biomeLinks !== null) {
      if (!Array.isArray(entry.biomeLinks)) {
        return { ok: false, error: `${biomeKey}.biomeLinks must be an array.` };
      }
      const biomeId = STOCK_BIOME_ID_BY_KEY[biomeKey];
      if (biomeId === BIOME_ID_END && entry.biomeLinks.length > 0) {
        return { ok: false, error: "END cannot have outgoing graph links." };
      }
      if (biomeId !== BIOME_ID_END && entry.biomeLinks.length === 0) {
        return { ok: false, error: `${biomeKey}: cannot remove all outgoing exits (dead end).` };
      }
      for (const link of entry.biomeLinks) {
        const [targetId, weight] = Array.isArray(link) ? [Number(link[0]), Number(link[1])] : [Number(link), 1];
        if (!Object.hasOwn(STOCK_BIOME_KEY_BY_ID, targetId)) {
          return { ok: false, error: `${biomeKey}.biomeLinks references unknown biome #${String(targetId)}.` };
        }
        if (targetId === BIOME_ID_END) {
          return { ok: false, error: `${biomeKey}.biomeLinks cannot link into END (finale routing only).` };
        }
        if (!Number.isInteger(weight) || weight < 1 || weight > 100) {
          return {
            ok: false,
            error: `${biomeKey}.biomeLinks has invalid rarity denominator ${String(weight)} (must be integer 1..100).`,
          };
        }
      }
    }

    if (entry.pokemonPool !== undefined && entry.pokemonPool !== null) {
      if (!isPlainRecord(entry.pokemonPool)) {
        return { ok: false, error: `${biomeKey}.pokemonPool must be an object.` };
      }
      for (const [tierKey, timeMap] of Object.entries(entry.pokemonPool)) {
        const tierNum = Number(tierKey);
        if (!Number.isInteger(tierNum) || tierNum < 0 || tierNum > 8) {
          return { ok: false, error: `${biomeKey}.pokemonPool has invalid tier "${tierKey}".` };
        }
        if (timeMap === null) {
          continue;
        }
        if (!isPlainRecord(timeMap)) {
          return { ok: false, error: `${biomeKey}.pokemonPool[${tierKey}] must be an object.` };
        }
        for (const [todKey, spList] of Object.entries(timeMap)) {
          const todNum = Number(todKey);
          if (!Number.isInteger(todNum) || todNum < -1 || todNum > 3) {
            return { ok: false, error: `${biomeKey}.pokemonPool[${tierKey}] has invalid TimeOfDay "${todKey}".` };
          }
          if (spList === null) {
            continue;
          }
          if (!Array.isArray(spList) || spList.some(id => !Number.isInteger(id) || id <= 0)) {
            return {
              ok: false,
              error: `${biomeKey}.pokemonPool[${tierKey}][${todKey}] must be an array of positive species IDs.`,
            };
          }
        }
      }
    }

    if (entry.trainerPool !== undefined && entry.trainerPool !== null) {
      if (!isPlainRecord(entry.trainerPool)) {
        return { ok: false, error: `${biomeKey}.trainerPool must be an object.` };
      }
      for (const [tierKey, trList] of Object.entries(entry.trainerPool)) {
        const tierNum = Number(tierKey);
        if (!Number.isInteger(tierNum) || tierNum < 0 || tierNum > 8) {
          return { ok: false, error: `${biomeKey}.trainerPool has invalid tier "${tierKey}".` };
        }
        if (trList === null) {
          continue;
        }
        if (!Array.isArray(trList) || trList.some(id => !Number.isInteger(id) || id < 0)) {
          return { ok: false, error: `${biomeKey}.trainerPool[${tierKey}] must be an array of trainer IDs.` };
        }
      }
    }

    if (
      entry.trainerChance !== undefined
      && entry.trainerChance !== null
      && (typeof entry.trainerChance !== "number"
        || !Number.isFinite(entry.trainerChance)
        || entry.trainerChance < 0
        || entry.trainerChance > 1000)
    ) {
      return { ok: false, error: `${biomeKey}.trainerChance must be a number between 0 and 1000.` };
    }

    for (const poolKey of ["weatherPool", "terrainPool"] as const) {
      const pool = entry[poolKey];
      if (pool !== undefined && pool !== null) {
        if (!isPlainRecord(pool)) {
          return { ok: false, error: `${biomeKey}.${poolKey} must be an object.` };
        }
        let sum = 0;
        for (const [k, w] of Object.entries(pool)) {
          if (!Number.isInteger(Number(k)) || Number(k) < 0) {
            return { ok: false, error: `${biomeKey}.${poolKey} has invalid key "${k}".` };
          }
          if (typeof w !== "number" || !Number.isFinite(w) || w < 0) {
            return { ok: false, error: `${biomeKey}.${poolKey}[${k}] weight must be a non-negative number.` };
          }
          sum += w;
        }
        if (sum <= 0) {
          return { ok: false, error: `${biomeKey}.${poolKey} total weight must be > 0.` };
        }
      }
    }

    if (entry.economy !== undefined && entry.economy !== null) {
      if (!isPlainRecord(entry.economy)) {
        return { ok: false, error: `${biomeKey}.economy must be an object.` };
      }
      for (const catArrKey of ["cheap", "dear"] as const) {
        const arr = entry.economy[catArrKey];
        if (
          arr !== undefined
          && arr !== null
          && (!Array.isArray(arr) || arr.some(c => typeof c !== "string" || !VALID_SHOP_CATEGORY_SET.has(c)))
        ) {
          return { ok: false, error: `${biomeKey}.economy.${catArrKey} contains an unknown shop category.` };
        }
      }
      if (
        entry.economy.buysDear !== undefined
        && entry.economy.buysDear !== null
        && (typeof entry.economy.buysDear !== "string" || !VALID_SHOP_CATEGORY_SET.has(entry.economy.buysDear))
      ) {
        return { ok: false, error: `${biomeKey}.economy.buysDear is not a valid shop category.` };
      }
      if (entry.economy.priceMod !== undefined && entry.economy.priceMod !== null) {
        const pm = entry.economy.priceMod;
        if (typeof pm !== "number" || !Number.isFinite(pm) || pm < 0.25 || pm > 4) {
          return { ok: false, error: `${biomeKey}.economy.priceMod must be between 0.25 and 4.0.` };
        }
      }
      if (
        entry.economy.signature !== undefined
        && entry.economy.signature !== null
        && (!Array.isArray(entry.economy.signature)
          || entry.economy.signature.some(s => typeof s !== "string" || !s.trim()))
      ) {
        return { ok: false, error: `${biomeKey}.economy.signature must be an array of non-empty item keys.` };
      }
    }

    if (entry.encounters !== undefined && entry.encounters !== null) {
      if (!isPlainRecord(entry.encounters)) {
        return { ok: false, error: `${biomeKey}.encounters must be an object.` };
      }
      for (const numField of ["eventMult", "trainerMult", "bossPct", "skipChance"] as const) {
        const val = entry.encounters[numField];
        if (val !== undefined && val !== null && (typeof val !== "number" || !Number.isFinite(val) || val < 0)) {
          return { ok: false, error: `${biomeKey}.encounters.${numField} must be a non-negative number.` };
        }
      }
      if (entry.encounters.bossBars !== undefined && entry.encounters.bossBars !== null) {
        const bb = entry.encounters.bossBars;
        if (
          !Array.isArray(bb)
          || bb.length !== 2
          || !Number.isInteger(bb[0])
          || !Number.isInteger(bb[1])
          || bb[0] < 1
          || bb[1] < bb[0]
        ) {
          return { ok: false, error: `${biomeKey}.encounters.bossBars must be [min, max] with 1 <= min <= max.` };
        }
      }
    }
  }

  return { ok: true };
}

/** Canonical deterministic JSON stringifier for stable co-op bundle hashing. */
function canonicalJson(value: unknown): string {
  if (value === null || typeof value !== "object") {
    return JSON.stringify(value);
  }
  if (Array.isArray(value)) {
    return `[${value.map(v => canonicalJson(v)).join(",")}]`;
  }
  const obj = value as Record<string, unknown>;
  const keys = Object.keys(obj)
    .filter(k => obj[k] !== undefined)
    .sort();
  return `{${keys.map(k => `${JSON.stringify(k)}:${canonicalJson(obj[k])}`).join(",")}}`;
}

/**
 * Pure synchronous deterministic 64-bit hex digest of the active biome overrides
 * bundle (excluding editor-only metadata timestamps so identical gameplay rules
 * always hash identically across peers). Returns `"vanilla"` when no biome
 * overrides are active.
 */
export function computeBiomeBundleHash(bundle: BiomeOverridesBundle | null | undefined): string {
  if (!bundle || !isPlainRecord(bundle.biomes) || Object.keys(bundle.biomes).length === 0) {
    return "vanilla";
  }
  const payload = canonicalJson({ schema: bundle.schema ?? 1, biomes: bundle.biomes });
  let h1 = 0x811c9dc5;
  let h2 = 0x9e3779b9;
  for (let i = 0; i < payload.length; i++) {
    const ch = payload.charCodeAt(i);
    h1 ^= ch;
    h1 = Math.imul(h1, 0x01000193);
    h2 ^= ch ^ ((i & 0xff) + 17);
    h2 = Math.imul(h2, 0x85ebca6b);
  }
  const hex1 = (h1 >>> 0).toString(16).padStart(8, "0");
  const hex2 = (h2 >>> 0).toString(16).padStart(8, "0");
  return `${hex1}${hex2}`;
}

function seededNext(state: { s: number }): number {
  state.s = (Math.imul(state.s, 1664525) + 1013904223) >>> 0;
  return state.s / 0x100000000;
}

function hashSeed(seed: string): number {
  let h = 2166136261;
  for (let i = 0; i < seed.length; i++) {
    h ^= seed.charCodeAt(i);
    h = Math.imul(h, 16777619);
  }
  return h >>> 0 || 1;
}

export interface SimulatedMapNode {
  biomeId: number;
  source: "base" | "surprise";
  weight: number;
  revealed: boolean;
}

/**
 * Mirrors `er-biome-routing.ts` (base links + up to 3 surprise nodes at 50% each,
 * excluding current & immediate loopback biome, revealing `2 + mapTier` nodes).
 */
export function simulateOfferedNodes(
  seed: string,
  currentBiomeId: number,
  linksByBiome: ReadonlyMap<number, readonly WorldBiomeLink[]> | Record<number, readonly WorldBiomeLink[]>,
  allBiomeIds: readonly number[],
  options?: {
    prevBiomeId?: number | null;
    mapTier?: number;
    extraNodeChance?: number;
    maxExtraNodes?: number;
    baseVisibleNodes?: number;
  },
): SimulatedMapNode[] {
  const rng = { s: hashSeed(`${seed}:${currentBiomeId}:${options?.prevBiomeId ?? -1}`) };
  const extraChance = (options?.extraNodeChance ?? 50) / 100;
  const maxExtra = options?.maxExtraNodes ?? 3;
  const visibleLimit = (options?.baseVisibleNodes ?? 2) + Math.max(0, options?.mapTier ?? 0);
  const excluded = new Set<number>([currentBiomeId, BIOME_ID_TOWN, BIOME_ID_END]);
  if (options?.prevBiomeId !== undefined && options.prevBiomeId !== null) {
    excluded.add(options.prevBiomeId);
  }

  const rawLinks =
    linksByBiome instanceof Map ? (linksByBiome.get(currentBiomeId) ?? []) : (linksByBiome[currentBiomeId] ?? []);
  const nodes: SimulatedMapNode[] = [];
  const chosen = new Set<number>();

  for (const entry of rawLinks) {
    const [targetId, weight] = normalizeBiomeLink(entry);
    if (excluded.has(targetId) || chosen.has(targetId)) {
      continue;
    }
    const offered = weight <= 1 || Math.floor(seededNext(rng) * weight) === 0;
    if (offered) {
      chosen.add(targetId);
      nodes.push({ biomeId: targetId, source: "base", weight, revealed: false });
    }
  }

  if (nodes.length === 0 && rawLinks.length > 0) {
    for (const entry of rawLinks) {
      const [targetId, weight] = normalizeBiomeLink(entry);
      if (!excluded.has(targetId) && !chosen.has(targetId)) {
        chosen.add(targetId);
        nodes.push({ biomeId: targetId, source: "base", weight, revealed: false });
        break;
      }
    }
  }

  const surprisePool = allBiomeIds.filter(id => !excluded.has(id) && !chosen.has(id));
  let addedExtras = 0;
  for (let i = 0; i < maxExtra && surprisePool.length > 0; i++) {
    if (seededNext(rng) < extraChance) {
      const idx = Math.floor(seededNext(rng) * surprisePool.length);
      const picked = surprisePool.splice(idx, 1)[0];
      chosen.add(picked);
      nodes.push({ biomeId: picked, source: "surprise", weight: 2, revealed: false });
      addedExtras++;
    }
    if (addedExtras >= maxExtra) {
      break;
    }
  }

  return nodes.map((n, idx) => ({ ...n, revealed: idx < visibleLimit }));
}
