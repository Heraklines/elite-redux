/**
 * Mystery Encounter Studio v1 — Boot Registration & Staging Playtest Hook.
 *
 * Loads `er-custom-encounters.json`, validates blueprints, populates bidirectional
 * `MysteryEncounterType` enum entries (`ER_CUSTOM_<SLUG>` <-> 40000..49999),
 * registers into `allMysteryEncounters` + `mysteryEncountersByBiome`, refreshes
 * Fortune Teller lookups, and provides the strictly non-prod `?testEncounter=<slug>` hook.
 */

import type { BiomeId } from "#enums/biome-id";
import { MysteryEncounterType } from "#enums/mystery-encounter-type";
import { registerFortuneTellerLookups } from "#mystery-encounters/fortune-teller-encounter";
import {
  allMysteryEncounters,
  CIVILIZATION_ENCOUNTER_BIOMES,
  EXTREME_ENCOUNTER_BIOMES,
  HUMAN_TRANSITABLE_BIOMES,
  mysteryEncountersByBiome,
  NON_EXTREME_ENCOUNTER_BIOMES,
} from "#mystery-encounters/mystery-encounters";
import customEncountersJson from "../er-custom-encounters.json";
import { compileCustomEncounter } from "./compile-custom-encounter";
import type { CustomEncounterBlueprint, CustomEncountersFile } from "./encounter-blueprint";
import { validateEncounterBlueprint } from "./validate-encounter";

export interface InitCustomEncountersResult {
  registered: number;
  enabledInPool: number;
  draftOnly: number;
  skippedInvalid: number;
}

const REGISTERED_BY_ID = new Map<number, CustomEncounterBlueprint>();
const REGISTERED_BY_SLUG = new Map<string, CustomEncounterBlueprint>();
let pendingStagingTestEncounterId: MysteryEncounterType | null | undefined;

export function makeCustomEncounterEnumKey(slug: string): string {
  return `ER_CUSTOM_${slug.toUpperCase().replace(/[^A-Z0-9]+/g, "_")}`;
}

/**
 * Returns `true` ONLY on local dev or beta staging hosts.
 * Strictly `false` on production hosts so `?testEncounter=` is impossible in prod.
 */
export function isStagingOrDevTestHost(): boolean {
  try {
    if (import.meta.env?.DEV) {
      return true;
    }
  } catch {
    // ignore outside Vite
  }
  if (typeof globalThis.location === "undefined") {
    return false;
  }
  const host = globalThis.location.hostname.toLowerCase();
  return (
    host === "localhost"
    || host === "127.0.0.1"
    || host === "elite-redux-staging.pages.dev"
    || host.endsWith(".elite-redux-staging.pages.dev")
  );
}

/** Reads `?testEncounter=<slug|id>` once on staging/dev hosts. */
function initStagingTestEncounterParam(): void {
  if (!isStagingOrDevTestHost() || typeof globalThis.location === "undefined") {
    pendingStagingTestEncounterId = null;
    return;
  }
  const raw = new URLSearchParams(globalThis.location.search).get("testEncounter")?.trim();
  if (!raw) {
    pendingStagingTestEncounterId = null;
    return;
  }
  // Match custom encounter slug first
  const bySlug = REGISTERED_BY_SLUG.get(raw.toLowerCase());
  if (bySlug) {
    pendingStagingTestEncounterId = bySlug.id as MysteryEncounterType;
    console.info(`[encounter-studio] Staging ?testEncounter armed -> ${bySlug.slug} (#${bySlug.id})`);
    return;
  }
  // Also allow numeric MysteryEncounterType ID (40000+ or built-in)
  const asNum = Number(raw);
  if (Number.isInteger(asNum) && Object.hasOwn(allMysteryEncounters, asNum)) {
    pendingStagingTestEncounterId = asNum as MysteryEncounterType;
    console.info(`[encounter-studio] Staging ?testEncounter armed -> #${asNum}`);
    return;
  }
  // Also allow enum key name (e.g. ER_INNATE_SHRINE)
  const byEnum = (MysteryEncounterType as unknown as Record<string, number | undefined>)[raw.toUpperCase()];
  if (typeof byEnum === "number" && Object.hasOwn(allMysteryEncounters, byEnum)) {
    pendingStagingTestEncounterId = byEnum as MysteryEncounterType;
    console.info(`[encounter-studio] Staging ?testEncounter armed -> ${raw.toUpperCase()} (#${byEnum})`);
    return;
  }
  pendingStagingTestEncounterId = null;
}

export function getStagingTestEncounterOverride(): MysteryEncounterType | null {
  if (!isStagingOrDevTestHost()) {
    return null;
  }
  if (pendingStagingTestEncounterId === undefined) {
    initStagingTestEncounterParam();
  }
  return pendingStagingTestEncounterId ?? null;
}

export function consumeStagingTestEncounterOverride(): MysteryEncounterType | null {
  const id = getStagingTestEncounterOverride();
  pendingStagingTestEncounterId = null;
  return id;
}

export function setStagingTestEncounterOverrideForTests(id: MysteryEncounterType | null): void {
  pendingStagingTestEncounterId = id;
}

export function getCustomEncounterWeightMultiplier(type: MysteryEncounterType): number {
  const bp = REGISTERED_BY_ID.get(type as number);
  return bp?.weightMultiplier ?? 1;
}

export function getCustomEncounterRegistry(): ReadonlyMap<string, CustomEncounterBlueprint> {
  return REGISTERED_BY_SLUG;
}

/** Resolve a registered custom encounter's numeric MysteryEncounterType by its slug. */
export function resolveCustomEncounterIdBySlug(slug: string | undefined): MysteryEncounterType | null {
  if (!slug) {
    return null;
  }
  const bp = REGISTERED_BY_SLUG.get(slug);
  return bp ? (bp.id as MysteryEncounterType) : null;
}

/**
 * Find a live (`enabled: true`) custom encounter configured with `guaranteedOnExactWaves`
 * whose `exactWaves` includes `waveIndex`, whose target biomes include `biomeId`, and
 * which passes `canSpawnFn` (mode/challenge/requirements/maxPerRun).
 */
export function findGuaranteedExactWaveCustomEncounter(
  waveIndex: number,
  biomeId: BiomeId,
  canSpawnFn: (type: MysteryEncounterType) => boolean,
): MysteryEncounterType | null {
  for (const bp of REGISTERED_BY_ID.values()) {
    if (!bp.enabled || !bp.guaranteedOnExactWaves || !bp.exactWaves?.includes(waveIndex)) {
      continue;
    }
    const id = bp.id as MysteryEncounterType;
    const biomeList = mysteryEncountersByBiome.get(biomeId);
    if (biomeList && !biomeList.includes(id)) {
      continue;
    }
    if (!canSpawnFn(id)) {
      continue;
    }
    return id;
  }
  return null;
}

function resolveTargetBiomes(bp: CustomEncounterBlueprint): BiomeId[] {
  switch (bp.biomeMode) {
    case "ANY":
      return Array.from(mysteryEncountersByBiome.keys());
    case "CIVILIZATION":
      return [...CIVILIZATION_ENCOUNTER_BIOMES];
    case "HUMAN_TRANSITABLE":
      return [...HUMAN_TRANSITABLE_BIOMES];
    case "EXTREME":
      return [...EXTREME_ENCOUNTER_BIOMES];
    case "NON_EXTREME":
      return [...NON_EXTREME_ENCOUNTER_BIOMES];
    case "CUSTOM":
      return (bp.biomes ?? []) as BiomeId[];
  }
}

export function initCustomEncounters(
  catalog: CustomEncountersFile = customEncountersJson as CustomEncountersFile,
): InitCustomEncountersResult {
  const result: InitCustomEncountersResult = {
    registered: 0,
    enabledInPool: 0,
    draftOnly: 0,
    skippedInvalid: 0,
  };

  REGISTERED_BY_ID.clear();
  REGISTERED_BY_SLUG.clear();
  pendingStagingTestEncounterId = undefined;

  if (!catalog || typeof catalog !== "object") {
    return result;
  }

  const enumObj = MysteryEncounterType as unknown as Record<string | number, string | number>;

  for (const [slug, bp] of Object.entries(catalog)) {
    const check = validateEncounterBlueprint(bp);
    if (!check.ok || bp.slug !== slug) {
      console.warn(`[encounter-studio] Skipping invalid custom encounter "${slug}":`, check.errors[0]?.message);
      result.skippedInvalid++;
      continue;
    }

    const id = bp.id as MysteryEncounterType;
    const enumKey = makeCustomEncounterEnumKey(slug);

    // Populate BOTH enum directions so reverse lookups (Fortune Teller, Co-op logs,
    // biome table logs, ER 10x weight prefix check) work without throwing.
    enumObj[enumKey] = id;
    enumObj[id] = enumKey;

    const compiled = compileCustomEncounter(bp);
    allMysteryEncounters[id] = compiled;
    REGISTERED_BY_ID.set(bp.id, bp);
    REGISTERED_BY_SLUG.set(slug, bp);
    result.registered++;

    if (bp.enabled) {
      const targetBiomes = resolveTargetBiomes(bp);
      for (const biome of targetBiomes) {
        const list = mysteryEncountersByBiome.get(biome);
        if (list && !list.includes(id)) {
          list.push(id);
        }
      }
      result.enabledInPool++;
    } else {
      result.draftOnly++;
    }
  }

  // Refresh Fortune Teller lookup table so foretelling includes custom encounters too
  registerFortuneTellerLookups(mysteryEncountersByBiome, allMysteryEncounters);

  // Arm ?testEncounter=<slug> if present on staging/dev
  initStagingTestEncounterParam();

  if (result.registered > 0) {
    console.info(
      `[encounter-studio] Registered ${result.registered} custom encounters (${result.enabledInPool} live, ${result.draftOnly} draft-only, ${result.skippedInvalid} skipped)`,
    );
  }
  return result;
}
