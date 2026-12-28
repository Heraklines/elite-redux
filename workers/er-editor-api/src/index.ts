/*
 * SPDX-FileCopyrightText: 2024-2026 Pagefault Games
 *
 * SPDX-License-Identifier: AGPL-3.0-only
 */

// =============================================================================
// Elite Redux — team data editor backend (Cloudflare Worker).
//
// The static editor SPA reads game data straight from the public GitHub raw
// URLs; only WRITES go through this Worker, which holds a single GitHub token
// (secret) and commits the edited JSON to the configured branch via the GitHub
// Contents API. Access is gated by a shared editor password.
//
// Editable files are an explicit WHITELIST (EDITABLE_FILES) — the Worker never
// writes any other repo path. Every save is a DELTA the Worker merges into the
// live file (concurrent editors don't clobber each other's untouched keys).
//
// Endpoints:
//   GET  /health        — liveness
//   POST /save          — { password, file, delta, author?, deploy? }
//                          `file` is a whitelist key (egg-moves, species-tuning,
//                          item-tuning, trainer-tuning, custom-trainers,
//                          custom-trainers-config, …); `delta` is deep-merged
//                          into the live JSON (null deletes a key; arrays
//                          replace wholesale), then committed. If deploy, also
//                          triggers the staging rebuild+deploy workflow.
//   POST /save-batch    — { password, author?, files: { fileKey: delta }, deploy?,
//                          note? } — mode-timeline-overrides / balance-tuning /
//                          trainer-tuning / custom-trainers-config only; every
//                          delta + the merged timeline collisions are validated
//                          before ONE Git Data API commit lands all files.
//   POST /egg-moves     — back-compat alias: { password, eggMoves, author?,
//                          deploy? } → same as /save with file=egg-moves.
//   POST /deploy        — { password } → triggers the staging deploy workflow
//                          only (redeploy current branch without an edit).
//
// Secrets/vars (wrangler):
//   GITHUB_TOKEN (secret) — fine-grained PAT with Contents:read+write AND
//                           Actions:read+write (workflow dispatch) on the repo
//   GITHUB_REPO           — "Heraklines/elite-redux"
//   GITHUB_BRANCH         — e.g. "feat/elite-redux-port"
//   GITHUB_WORKFLOW_FILE  — deploy workflow filename (default "deploy-staging.yml")
//   EDITOR_PASSWORD (secret) — shared team password (unset = every password-gated route refuses)
//   ALLOWED_ORIGIN        — the editor's origin (or "*")
// =============================================================================

// The pure, game-free vocabulary (spec section 5): the validator core takes the vocabulary as an argument and
// imports no registry, and the vocabulary itself is the bundled JSON the catalog generator writes. A drift
// test (test/tests/elite-redux/decomp/catalog.test.ts) compares its hash with the one the game computes.
import bundledSpecies from "../../../editor/data/all-species.json";
import biomeCatalog from "../../../editor/data/biome-catalog.json";
import bundledVocabulary from "../../../editor/data/vocabulary.json";
import { validateCompositionWith } from "../../../src/data/elite-redux/ability-studio/vocabulary/validate-core";
import type { VocabularyJson } from "../../../src/data/elite-redux/ability-studio/vocabulary/vocabulary-json";
import type { CustomConditionCatalog } from "../../../src/data/elite-redux/condition-studio/condition-blueprint";
import {
  augmentVocabularyWithCustomConditions,
  validateCustomConditionsDelta,
} from "../../../src/data/elite-redux/condition-studio/validate-condition";
import type { CustomEncountersFile } from "../../../src/data/elite-redux/encounter-studio/encounter-blueprint";
import { validateCustomEncountersDelta } from "../../../src/data/elite-redux/encounter-studio/validate-encounter";
import { validateCustomMovesDelta } from "../../../src/data/elite-redux/move-studio/validate-move";
import {
  type ErModeTimelineOverrides,
  resolveTimeline,
  stampTimelineDailyMeta,
  type TimelineIssue,
  validateTimelineCollisions,
  validateTimelineOverridesDelta,
} from "../../../src/data/elite-redux/timeline-studio/er-timeline-core";
import {
  type BiomeOverrideEntry,
  validateBiomeOverridesDelta,
  validateWorld,
  type WorldBiomeSnapshot,
} from "../../../src/data/elite-redux/world-studio/er-world-core";
import {
  type CustomTrainerConflict,
  commitCustomTrainersWithRetry,
  mergeCustomTrainersDelta,
  stableStringify,
} from "./custom-trainers-merge";
import {
  type CodeFileDiffSummary,
  type CommitDiffResponse,
  computeSurgicalRevertResult,
  computeTimelineRevertResult,
  diffManagedJsonFile,
  getAtPath,
  type HistoryCommitSummary,
  linkCommitReversions,
  parseCommitMessage,
  type SemanticChangeEntry,
  TIMELINE_FILE_KEY,
  timelineRevertCompanions,
} from "./history";
import { isValidTrainerClassName } from "./trainer-class-validation";

interface Env {
  GITHUB_TOKEN: string;
  GITHUB_REPO: string;
  GITHUB_BRANCH: string;
  GITHUB_WORKFLOW_FILE?: string;
  /** Workflow that imports YouTube links or uploaded media into the BGM catalog. */
  MEDIA_IMPORT_WORKFLOW_FILE?: string;
  /** Optional branch used only by media workflow dispatches. */
  MEDIA_IMPORT_BRANCH?: string;
  /** Private temporary storage for direct audio/video uploads. */
  MEDIA_UPLOADS?: R2BucketLike;
  EDITOR_PASSWORD: string;
  SUGGESTIONS_DB?: SuggestionDatabase;
  ALLOWED_ORIGIN: string;
  /** Sprite asset repo for /upload-assets (default "Heraklines/er-assets").
   * The GITHUB_TOKEN PAT must ALSO have Contents read+write on this repo. */
  ASSETS_REPO?: string;
  /** Branch of ASSETS_REPO to commit sprites to (default "main"). */
  ASSETS_BRANCH?: string;
}

interface SuggestionDatabase {
  prepare(query: string): {
    bind(...values: (string | number)[]): {
      run(): Promise<{ meta: { changes: number } }>;
    };
  };
}

interface R2UploadedPartLike {
  partNumber: number;
  etag: string;
}

interface R2MultipartUploadLike {
  uploadId: string;
  uploadPart(partNumber: number, value: ReadableStream): Promise<R2UploadedPartLike>;
  complete(parts: R2UploadedPartLike[]): Promise<unknown>;
  abort(): Promise<void>;
}

interface R2ObjectLike {
  body: ReadableStream;
  size: number;
  httpEtag: string;
  httpMetadata?: { contentType?: string };
  customMetadata?: Record<string, string>;
}

interface R2BucketLike {
  createMultipartUpload(
    key: string,
    options?: {
      httpMetadata?: { contentType?: string };
      customMetadata?: Record<string, string>;
    },
  ): Promise<R2MultipartUploadLike>;
  resumeMultipartUpload(key: string, uploadId: string): R2MultipartUploadLike;
  get(key: string): Promise<R2ObjectLike | null>;
  head(key: string): Promise<Omit<R2ObjectLike, "body"> | null>;
  delete(key: string): Promise<void>;
}

const DEFAULT_WORKFLOW_FILE = "deploy-staging.yml";

type ValidationResult = { ok: true } | { ok: false; error: string };

/** The vocabulary the worker validates `composition` against (bundled at deploy time, never read from the game). */
export const BUNDLED_VOCABULARY = bundledVocabulary as unknown as VocabularyJson;

/**
 * Plain-language problems with a V2 `composition` array (block ids exist, params match their schema and range,
 * `requires` is covered by what the trigger provides, no unknown fields); empty when valid.
 */
export function validateComposition(
  rules: unknown,
  path = "composition",
  vocabulary: VocabularyJson = BUNDLED_VOCABULARY,
): string[] {
  return validateCompositionWith(rules, vocabulary, path);
}

interface EditableFile {
  /** Repo path the delta is merged into (the ONLY paths this Worker writes). */
  path: string;
  /** Human label for commit messages. */
  label: string;
  /** Validates a posted delta BEFORE it is merged. */
  validate: (delta: unknown) => ValidationResult;
}

const SPECIES_CONST_RE = /^SPECIES_[A-Z0-9_]+$/;
const ITEM_KEY_RE = /^[A-Z][A-Z0-9_]*$/;
const TIER_NAMES = new Set(["COMMON", "GREAT", "ULTRA", "ROGUE", "MASTER"]);
const DIFFICULTIES = new Set(["youngster", "ace", "elite", "hell"]);

function isPlainObject(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

function isFiniteNumber(value: unknown): value is number {
  return typeof value === "number" && Number.isFinite(value);
}

/** speciesConst → 1..4 move-name strings (the original egg-move semantics). */
function validateEggMovesDelta(delta: unknown): ValidationResult {
  if (!isPlainObject(delta)) {
    return { ok: false, error: "delta must be an object" };
  }
  for (const [key, moves] of Object.entries(delta)) {
    if (!SPECIES_CONST_RE.test(key)) {
      return { ok: false, error: `bad species key: ${key}` };
    }
    if (!Array.isArray(moves) || moves.length === 0 || moves.length > 4) {
      return { ok: false, error: `${key}: must have 1-4 moves` };
    }
    for (const mv of moves) {
      if (typeof mv !== "string" || !/^[A-Z0-9_]+$/.test(mv)) {
        return { ok: false, error: `${key}: bad move name "${String(mv)}"` };
      }
    }
  }
  return { ok: true };
}

/** speciesConst → { eggTier?: 0..3, cost?: 1..50 } (null deletes). */
function validateSpeciesTuningDelta(delta: unknown): ValidationResult {
  if (!isPlainObject(delta)) {
    return { ok: false, error: "delta must be an object" };
  }
  for (const [key, entry] of Object.entries(delta)) {
    if (!SPECIES_CONST_RE.test(key)) {
      return { ok: false, error: `bad species key: ${key}` };
    }
    if (entry === null) {
      continue; // delete the whole override
    }
    if (!isPlainObject(entry)) {
      return { ok: false, error: `${key}: must be an object or null` };
    }
    for (const [field, value] of Object.entries(entry)) {
      if (field === "eggTier") {
        if (value !== null && !(Number.isInteger(value) && (value as number) >= 0 && (value as number) <= 3)) {
          return { ok: false, error: `${key}.eggTier: must be 0-3 or null` };
        }
      } else if (field === "cost") {
        if (value !== null && !(isFiniteNumber(value) && value >= 1 && value <= 50)) {
          return { ok: false, error: `${key}.cost: must be 1-50 or null` };
        }
      } else if (field === "baseStats") {
        if (
          value !== null
          && !(
            Array.isArray(value)
            && value.length === 6
            && value.every(v => Number.isInteger(v) && (v as number) >= 1 && (v as number) <= 255)
          )
        ) {
          return { ok: false, error: `${key}.baseStats: must be 6 integers 1-255 or null` };
        }
      } else if (field === "types") {
        const VALID_TYPES = new Set([
          "NORMAL",
          "FIGHTING",
          "FLYING",
          "POISON",
          "GROUND",
          "ROCK",
          "BUG",
          "GHOST",
          "STEEL",
          "FIRE",
          "WATER",
          "GRASS",
          "ELECTRIC",
          "PSYCHIC",
          "ICE",
          "DRAGON",
          "DARK",
          "FAIRY",
        ]);
        if (
          value !== null
          && !(
            Array.isArray(value)
            && value.length > 0
            && value.length <= 6
            && new Set(value).size === value.length
            && value.every(v => typeof v === "string" && VALID_TYPES.has(v.toUpperCase()))
          )
        ) {
          return { ok: false, error: `${key}.types: must be 1-6 unique Pokémon type names or null` };
        }
      } else if (field === "name") {
        if (
          value !== null
          && !(
            typeof value === "string"
            && value.trim().length > 0
            && value.trim().length <= 40
            && ![...value.trim()].some(ch => ch.charCodeAt(0) < 32)
          )
        ) {
          return { ok: false, error: `${key}.name: must be 1-40 printable characters or null` };
        }
      } else {
        return { ok: false, error: `${key}: unknown field "${field}"` };
      }
    }
  }
  return { ok: true };
}

/** itemKey → { tier?, weight?, maxWeight?, maxStack? } (null deletes). */
function validateItemTuningDelta(delta: unknown): ValidationResult {
  if (!isPlainObject(delta)) {
    return { ok: false, error: "delta must be an object" };
  }
  for (const [key, entry] of Object.entries(delta)) {
    if (!ITEM_KEY_RE.test(key)) {
      return { ok: false, error: `bad item key: ${key}` };
    }
    if (entry === null) {
      continue;
    }
    if (!isPlainObject(entry)) {
      return { ok: false, error: `${key}: must be an object or null` };
    }
    for (const [field, value] of Object.entries(entry)) {
      if (field === "tier") {
        if (value !== null && !(typeof value === "string" && TIER_NAMES.has(value))) {
          return { ok: false, error: `${key}.tier: must be one of ${[...TIER_NAMES].join("/")} or null` };
        }
      } else if (field === "weight" || field === "maxWeight") {
        if (value !== null && !(isFiniteNumber(value) && value >= 0 && value <= 1000)) {
          return { ok: false, error: `${key}.${field}: must be 0-1000 or null` };
        }
      } else if (field === "maxStack") {
        if (value !== null && !(Number.isInteger(value) && (value as number) >= 1 && (value as number) <= 99)) {
          return { ok: false, error: `${key}.maxStack: must be 1-99 or null` };
        }
      } else {
        return { ok: false, error: `${key}: unknown field "${field}"` };
      }
    }
  }
  return { ok: true };
}

/** { frequency?: { <difficulty>: { trainerCadence?, factoryTeamPct? } }, sets?: { factoryExcludeSpecies?: [] } } */
function validateTrainerTuningDelta(delta: unknown): ValidationResult {
  if (!isPlainObject(delta)) {
    return { ok: false, error: "delta must be an object" };
  }
  for (const [section, value] of Object.entries(delta)) {
    if (section === "frequency") {
      if (value === null) {
        continue;
      }
      if (!isPlainObject(value)) {
        return { ok: false, error: "frequency: must be an object or null" };
      }
      for (const [difficulty, knobs] of Object.entries(value)) {
        if (!DIFFICULTIES.has(difficulty)) {
          return { ok: false, error: `frequency: unknown difficulty "${difficulty}"` };
        }
        if (knobs === null) {
          continue;
        }
        if (!isPlainObject(knobs)) {
          return { ok: false, error: `frequency.${difficulty}: must be an object or null` };
        }
        for (const [field, knobValue] of Object.entries(knobs)) {
          if (field === "trainerCadence") {
            if (
              knobValue !== null
              && !(Number.isInteger(knobValue) && (knobValue as number) >= 1 && (knobValue as number) <= 50)
            ) {
              return { ok: false, error: `frequency.${difficulty}.trainerCadence: must be 1-50 or null` };
            }
          } else if (field === "factoryTeamPct") {
            if (knobValue !== null && !(isFiniteNumber(knobValue) && knobValue >= 0 && knobValue <= 100)) {
              return { ok: false, error: `frequency.${difficulty}.factoryTeamPct: must be 0-100 or null` };
            }
          } else {
            return { ok: false, error: `frequency.${difficulty}: unknown field "${field}"` };
          }
        }
      }
    } else if (section === "sets") {
      if (value === null) {
        continue;
      }
      if (!isPlainObject(value)) {
        return { ok: false, error: "sets: must be an object or null" };
      }
      for (const [field, fieldValue] of Object.entries(value)) {
        if (field === "factoryExcludeSpecies") {
          if (fieldValue === null) {
            continue;
          }
          if (!Array.isArray(fieldValue) || fieldValue.some(s => typeof s !== "string" || !SPECIES_CONST_RE.test(s))) {
            return { ok: false, error: "sets.factoryExcludeSpecies: must be a list of SPECIES_* consts or null" };
          }
        } else if (field === "factorySetOverrides") {
          if (fieldValue === null) {
            continue;
          }
          if (!isPlainObject(fieldValue)) {
            return { ok: false, error: "sets.factorySetOverrides: must be an object or null" };
          }
          for (const [speciesKey, sets] of Object.entries(fieldValue)) {
            if (!SPECIES_CONST_RE.test(speciesKey)) {
              return { ok: false, error: `factorySetOverrides: bad species key ${speciesKey}` };
            }
            if (sets === null) {
              continue; // back to the shipped sets
            }
            if (!Array.isArray(sets) || sets.length > 10) {
              return { ok: false, error: `${speciesKey}: must be a list of up to 10 sets or null` };
            }
            for (const set of sets) {
              if (!isPlainObject(set)) {
                return { ok: false, error: `${speciesKey}: each set must be an object` };
              }
              const moves = (set as { moves?: unknown }).moves;
              const abilitySlot = (set as { abilitySlot?: unknown }).abilitySlot;
              if (
                !Array.isArray(moves)
                || moves.length === 0
                || moves.length > 4
                || moves.some(m => typeof m !== "string" || !/^[A-Z0-9_]+$/.test(m))
              ) {
                return { ok: false, error: `${speciesKey}: each set needs 1-4 move names` };
              }
              if (abilitySlot !== 0 && abilitySlot !== 1 && abilitySlot !== 2) {
                return { ok: false, error: `${speciesKey}: abilitySlot must be 0, 1 or 2` };
              }
              const extras = Object.keys(set).filter(k => k !== "moves" && k !== "abilitySlot");
              if (extras.length > 0) {
                return { ok: false, error: `${speciesKey}: unknown set field "${extras[0]}"` };
              }
            }
          }
        } else {
          return { ok: false, error: `sets: unknown field "${field}"` };
        }
      }
    } else {
      return { ok: false, error: `unknown section "${section}"` };
    }
  }
  return { ok: true };
}

/**
 * Balance-tuning delta: dotted knob key → number | number[] | [number,number][]
 * | { name: number } | null. Shape-only validation — the GAME's loader
 * (er-balance-tuning.ts) revalidates every value against the knob registry and
 * falls back to the default for anything out of range, so a bad value can
 * never break a build.
 */
function validateBalanceTuningDelta(delta: unknown): ValidationResult {
  if (!isPlainObject(delta)) {
    return { ok: false, error: "delta must be an object" };
  }
  const okNumber = (v: unknown): boolean => isFiniteNumber(v) && Math.abs(v) <= 1e9;
  for (const [key, value] of Object.entries(delta)) {
    if (!/^[a-z][a-zA-Z0-9.]{0,80}$/.test(key)) {
      return { ok: false, error: `bad knob key: ${key}` };
    }
    if (value === null || okNumber(value)) {
      continue;
    }
    if (Array.isArray(value)) {
      if (value.length > 64) {
        return { ok: false, error: `${key}: list too long` };
      }
      const allNumbers = value.every(okNumber);
      const allPairs = value.every(p => Array.isArray(p) && p.length === 2 && p.every(okNumber));
      if (!allNumbers && !allPairs) {
        return { ok: false, error: `${key}: must be a list of numbers or [a, b] pairs` };
      }
      continue;
    }
    if (isPlainObject(value)) {
      const entries = Object.entries(value);
      if (entries.length > 64) {
        return { ok: false, error: `${key}: too many map keys` };
      }
      for (const [mapKey, mapValue] of entries) {
        if (!/^[A-Za-z0-9_]{1,40}$/.test(mapKey)) {
          return { ok: false, error: `${key}: bad map key "${mapKey}"` };
        }
        if (mapValue !== null && !okNumber(mapValue)) {
          return { ok: false, error: `${key}.${mapKey}: must be a number or null` };
        }
      }
      continue;
    }
    return { ok: false, error: `${key}: unsupported value type` };
  }
  return { ok: true };
}

/** A valid in-game move/ability id (positive int; ER ids range into the 5000s). */
function okId(v: unknown): boolean {
  return Number.isInteger(v) && (v as number) >= 1 && (v as number) <= 99999;
}

/** speciesConst → [[level 1-100, moveId], ...] (replaces the level-up learnset; null deletes). */
function validateLearnsetsDelta(delta: unknown): ValidationResult {
  if (!isPlainObject(delta)) {
    return { ok: false, error: "delta must be an object" };
  }
  for (const [key, value] of Object.entries(delta)) {
    if (!SPECIES_CONST_RE.test(key)) {
      return { ok: false, error: `bad species key: ${key}` };
    }
    if (value === null) {
      continue; // revert to the shipped learnset
    }
    if (!Array.isArray(value) || value.length > 120) {
      return { ok: false, error: `${key}: must be a list of up to 120 [level, moveId] pairs or null` };
    }
    for (const pair of value) {
      if (
        !Array.isArray(pair)
        || pair.length !== 2
        || !(Number.isInteger(pair[0]) && (pair[0] as number) >= 1 && (pair[0] as number) <= 100)
        || !okId(pair[1])
      ) {
        return { ok: false, error: `${key}: each entry must be [level 1-100, moveId]` };
      }
    }
  }
  return { ok: true };
}

/** speciesConst → [moveId, ...] (replaces TM compatibility; null deletes). */
function validateTmLearnsetsDelta(delta: unknown): ValidationResult {
  if (!isPlainObject(delta)) {
    return { ok: false, error: "delta must be an object" };
  }
  for (const [key, value] of Object.entries(delta)) {
    if (!SPECIES_CONST_RE.test(key)) {
      return { ok: false, error: `bad species key: ${key}` };
    }
    if (value === null) {
      continue;
    }
    if (!Array.isArray(value) || value.length > 400 || !value.every(okId)) {
      return { ok: false, error: `${key}: must be a list of up to 400 move ids or null` };
    }
  }
  return { ok: true };
}

/**
 * speciesConst → { ability1, ability2, hidden, innates: [a,b,c] } (each an id, or
 * 0 for none; `innates` is the ER 3-passive triple). null deletes the override.
 */
function validateSpeciesAbilitiesDelta(delta: unknown): ValidationResult {
  if (!isPlainObject(delta)) {
    return { ok: false, error: "delta must be an object" };
  }
  const okSlot = (v: unknown): boolean => v === 0 || okId(v);
  for (const [key, entry] of Object.entries(delta)) {
    if (!SPECIES_CONST_RE.test(key)) {
      return { ok: false, error: `bad species key: ${key}` };
    }
    if (entry === null) {
      continue;
    }
    if (!isPlainObject(entry)) {
      return { ok: false, error: `${key}: must be an object or null` };
    }
    for (const [field, value] of Object.entries(entry)) {
      if (field === "innates") {
        if (!Array.isArray(value) || value.length !== 3 || !value.every(okSlot)) {
          return { ok: false, error: `${key}.innates: must be 3 ability ids (0 for none)` };
        }
      } else if (field === "ability1" || field === "ability2" || field === "hidden") {
        if (!okSlot(value)) {
          return { ok: false, error: `${key}.${field}: must be an ability id or 0` };
        }
      } else {
        return { ok: false, error: `${key}: unknown field "${field}"` };
      }
    }
  }
  return { ok: true };
}

const ABILITY_STUDIO_TRIGGERS = new Set([
  "on-entry",
  "after-attack",
  "after-hit",
  "after-ko",
  "end-turn",
  "after-faint",
]);
const ABILITY_STUDIO_TARGETS = new Set(["holder", "other", "holder-side", "opposing-side"]);
const ABILITY_STUDIO_STATS = new Set(["ATK", "DEF", "SPATK", "SPDEF", "SPD", "ACC", "EVA"]);
const ABILITY_STUDIO_STAT_MULTIPLIER_STATS = new Set(["ATK", "DEF", "SPATK", "SPDEF", "SPD"]);
const ABILITY_STUDIO_STATUSES = new Set(["POISON", "TOXIC", "PARALYSIS", "SLEEP", "FREEZE", "BURN"]);
const ABILITY_STUDIO_TYPES = new Set([
  "NORMAL",
  "FIGHTING",
  "FLYING",
  "POISON",
  "GROUND",
  "ROCK",
  "BUG",
  "GHOST",
  "STEEL",
  "FIRE",
  "WATER",
  "GRASS",
  "ELECTRIC",
  "PSYCHIC",
  "ICE",
  "DRAGON",
  "DARK",
  "FAIRY",
  "STELLAR",
]);
const ABILITY_STUDIO_CATEGORIES = new Set(["PHYSICAL", "SPECIAL", "STATUS"]);
const ABILITY_STUDIO_MOVE_FLAGS = new Set([
  "MAKES_CONTACT",
  "SOUND_BASED",
  "BITING_MOVE",
  "PULSE_MOVE",
  "PUNCHING_MOVE",
  "SLICING_MOVE",
  "RECKLESS_MOVE",
  "BALLBOMB_MOVE",
  "POWDER_MOVE",
  "DANCE_MOVE",
  "WIND_MOVE",
  "TRIAGE_MOVE",
  "AIR_BASED",
  "ARROW_BASED",
  "BONE_BASED",
  "DRILL_BASED",
  "FIELD_BASED",
  "HAMMER_BASED",
  "HORN_BASED",
  "KICKING_MOVE",
  "LUNAR_MOVE",
  "THROW_BASED",
  "WEATHER_BASED",
]);
const ABILITY_STUDIO_WEATHERS = new Set([
  "NONE",
  "SUNNY",
  "RAIN",
  "SANDSTORM",
  "HAIL",
  "SNOW",
  "FOG",
  "HEAVY_RAIN",
  "HARSH_SUN",
  "STRONG_WINDS",
  "TEMPEST_STORM",
  "SNOWY_WRATH",
  "EERIE_FOG",
]);
const ABILITY_STUDIO_TERRAINS = new Set(["NONE", "MISTY", "ELECTRIC", "GRASSY", "PSYCHIC", "TOXIC"]);

function isStudioEnum(value: unknown, values: ReadonlySet<string>): value is string {
  return typeof value === "string" && values.has(value);
}

function validateStudioMoveFilter(value: unknown, path: string): string | null {
  if (!isPlainObject(value) || Object.keys(value).length === 0) {
    return `${path}: move filter must be a non-empty object`;
  }
  for (const [key, member] of Object.entries(value)) {
    if (key === "type" && !isStudioEnum(member, ABILITY_STUDIO_TYPES)) {
      return `${path}.type: invalid type`;
    }
    if (key === "category" && !isStudioEnum(member, ABILITY_STUDIO_CATEGORIES)) {
      return `${path}.category: invalid category`;
    }
    if (key === "flag" && !isStudioEnum(member, ABILITY_STUDIO_MOVE_FLAGS)) {
      return `${path}.flag: invalid move family`;
    }
    if (key === "damaging" && typeof member !== "boolean") {
      return `${path}.damaging: must be boolean`;
    }
    if (!["type", "category", "flag", "damaging"].includes(key)) {
      return `${path}.${key}: unsupported filter`;
    }
  }
  return null;
}

function validateStudioCondition(value: unknown, path: string): string | null {
  if (!isPlainObject(value) || typeof value.kind !== "string") {
    return `${path}: invalid condition`;
  }
  if (value.kind === "holder-hp") {
    const min = value.minPercent;
    const max = value.maxPercent;
    if (min === undefined && max === undefined) {
      return `${path}: HP condition needs a bound`;
    }
    if (min !== undefined && (typeof min !== "number" || min < 0 || min > 100)) {
      return `${path}.minPercent: must be 0-100`;
    }
    if (max !== undefined && (typeof max !== "number" || max < 0 || max > 100)) {
      return `${path}.maxPercent: must be 0-100`;
    }
    if (typeof min === "number" && typeof max === "number" && min > max) {
      return `${path}: minimum exceeds maximum`;
    }
    return null;
  }
  if (value.kind === "holder-status" || value.kind === "other-status") {
    return value.status === "NONE" || isStudioEnum(value.status, ABILITY_STUDIO_STATUSES)
      ? null
      : `${path}.status: invalid status`;
  }
  if (value.kind === "weather") {
    return isStudioEnum(value.weather, ABILITY_STUDIO_WEATHERS) ? null : `${path}.weather: invalid weather`;
  }
  if (value.kind === "terrain") {
    return isStudioEnum(value.terrain, ABILITY_STUDIO_TERRAINS) ? null : `${path}.terrain: invalid terrain`;
  }
  if (value.kind === "move") {
    return validateStudioMoveFilter(value.filter, `${path}.filter`);
  }
  return `${path}.kind: unsupported condition`;
}

function validateStudioEffect(value: unknown, trigger: string, path: string): string | null {
  if (!isPlainObject(value) || typeof value.kind !== "string") {
    return `${path}: invalid effect`;
  }
  if (["stat-stage", "status", "heal-percent", "cure-status"].includes(value.kind)) {
    if (!isStudioEnum(value.target, ABILITY_STUDIO_TARGETS)) {
      return `${path}.target: invalid target`;
    }
    if (value.target === "other" && (trigger === "on-entry" || trigger === "end-turn")) {
      return `${path}.target: trigger has no other Pokemon`;
    }
  }
  if (value.kind === "stat-stage") {
    if (!isStudioEnum(value.stat, ABILITY_STUDIO_STATS)) {
      return `${path}.stat: invalid stat`;
    }
    if (!Number.isInteger(value.stages) || (value.stages as number) === 0 || Math.abs(value.stages as number) > 6) {
      return `${path}.stages: must be a non-zero integer from -6 to 6`;
    }
    return null;
  }
  if (value.kind === "status") {
    return isStudioEnum(value.status, ABILITY_STUDIO_STATUSES) ? null : `${path}.status: invalid status`;
  }
  if (value.kind === "heal-percent") {
    return typeof value.percent === "number" && value.percent >= 1 && value.percent <= 100
      ? null
      : `${path}.percent: must be 1-100`;
  }
  if (value.kind === "cure-status") {
    return value.status === "ANY" || isStudioEnum(value.status, ABILITY_STUDIO_STATUSES)
      ? null
      : `${path}.status: invalid status`;
  }
  if (value.kind === "set-weather") {
    return isStudioEnum(value.weather, ABILITY_STUDIO_WEATHERS) ? null : `${path}.weather: invalid weather`;
  }
  if (value.kind === "set-terrain") {
    return isStudioEnum(value.terrain, ABILITY_STUDIO_TERRAINS) ? null : `${path}.terrain: invalid terrain`;
  }
  return `${path}.kind: unsupported effect`;
}

function validateStudioRule(value: unknown, path: string): string | null {
  if (!isPlainObject(value)) {
    return `${path}: rule must be an object`;
  }
  if (typeof value.key !== "string" || !/^[a-z0-9-]{1,40}$/.test(value.key)) {
    return `${path}.key: invalid rule key`;
  }
  if (!isStudioEnum(value.trigger, ABILITY_STUDIO_TRIGGERS)) {
    return `${path}.trigger: invalid trigger`;
  }
  if (typeof value.chance !== "number" || value.chance < 1 || value.chance > 100) {
    return `${path}.chance: must be 1-100`;
  }
  if (value.conditionLogic !== undefined && !["all", "any"].includes(value.conditionLogic as string)) {
    return `${path}.conditionLogic: must be all or any`;
  }
  if (!Array.isArray(value.conditions) || value.conditions.length > 8) {
    return `${path}.conditions: must contain at most 8 entries`;
  }
  if (!Array.isArray(value.effects) || value.effects.length === 0 || value.effects.length > 8) {
    return `${path}.effects: must contain 1-8 entries`;
  }
  if (
    (value.trigger === "on-entry" || value.trigger === "after-ko" || value.trigger === "end-turn")
    && value.conditions.some(
      condition =>
        isPlainObject(condition)
        && (condition.kind === "move"
          || ((value.trigger === "on-entry" || value.trigger === "end-turn") && condition.kind === "other-status")),
    )
  ) {
    return `${path}: trigger does not provide the selected condition context`;
  }
  for (let index = 0; index < value.conditions.length; index++) {
    const error = validateStudioCondition(value.conditions[index], `${path}.conditions[${index}]`);
    if (error) {
      return error;
    }
  }
  for (let index = 0; index < value.effects.length; index++) {
    const error = validateStudioEffect(value.effects[index], value.trigger, `${path}.effects[${index}]`);
    if (error) {
      return error;
    }
  }
  return null;
}

function validateStudioModifier(value: unknown, path: string): string | null {
  if (!isPlainObject(value) || typeof value.kind !== "string") {
    return `${path}: invalid modifier`;
  }
  if (value.kind === "stat-multiplier") {
    if (!isStudioEnum(value.stat, ABILITY_STUDIO_STAT_MULTIPLIER_STATS)) {
      return `${path}.stat: invalid stat`;
    }
    return typeof value.multiplier === "number" && value.multiplier >= 0.1 && value.multiplier <= 4
      ? null
      : `${path}.multiplier: must be 0.1-4`;
  }
  if (value.kind === "priority") {
    if (!Number.isInteger(value.amount) || (value.amount as number) === 0 || Math.abs(value.amount as number) > 7) {
      return `${path}.amount: must be a non-zero integer from -7 to 7`;
    }
    return validateStudioMoveFilter(value.filter, `${path}.filter`);
  }
  if (value.kind === "move-power" || value.kind === "received-damage") {
    if (typeof value.multiplier !== "number" || value.multiplier < 0.1 || value.multiplier > 4) {
      return `${path}.multiplier: must be 0.1-4`;
    }
    return validateStudioMoveFilter(value.filter, `${path}.filter`);
  }
  return `${path}.kind: unsupported modifier`;
}

function validateRuntimeComponentSource(value: unknown, path: string, ownId: number): string | null {
  if (
    !isPlainObject(value)
    || !Number.isInteger(value.abilityId)
    || (value.abilityId as number) <= 0
    || value.abilityId === ownId
    || !Number.isInteger(value.attrIndex)
    || (value.attrIndex as number) < 0
    || (value.attrIndex as number) > 1023
    || typeof value.attrType !== "string"
    || !/^[A-Za-z0-9_]{2,120}$/.test(value.attrType)
  ) {
    return `${path}: invalid component source`;
  }
  return null;
}

function validateRuntimeComponentRule(value: unknown, path: string, ownId: number): string | null {
  if (!isPlainObject(value)) {
    return `${path}: must be an object`;
  }
  if (typeof value.key !== "string" || !/^[a-z0-9-]{1,48}$/.test(value.key)) {
    return `${path}.key: invalid`;
  }
  if (value.prerequisiteHooks !== undefined && !Array.isArray(value.prerequisiteHooks)) {
    return `${path}.prerequisiteHooks: must be an array`;
  }
  if (Array.isArray(value.prerequisiteHooks)) {
    if (value.prerequisiteHooks.length > 7) {
      return `${path}.prerequisiteHooks: must contain at most 7 entries`;
    }
    for (let index = 0; index < value.prerequisiteHooks.length; index++) {
      const sourceError = validateRuntimeComponentSource(
        value.prerequisiteHooks[index],
        `${path}.prerequisiteHooks[${index}]`,
        ownId,
      );
      if (sourceError) {
        return sourceError;
      }
    }
  }
  const hookError = validateRuntimeComponentSource(value.hook, `${path}.hook`, ownId);
  if (hookError) {
    return hookError;
  }
  if (typeof value.chance !== "number" || value.chance < 1 || value.chance > 100) {
    return `${path}.chance: must be 1-100`;
  }
  if (value.conditionLogic !== undefined && !["all", "any"].includes(value.conditionLogic as string)) {
    return `${path}.conditionLogic: must be all or any`;
  }
  if (!Array.isArray(value.conditions) || value.conditions.length > 16) {
    return `${path}.conditions: must contain at most 16 entries`;
  }
  for (let index = 0; index < value.conditions.length; index++) {
    const condition = value.conditions[index];
    if (isPlainObject(condition) && "abilityId" in condition) {
      const sourceError = validateRuntimeComponentSource(condition, `${path}.conditions[${index}]`, ownId);
      if (sourceError) {
        return sourceError;
      }
      if (!["ability", "holder", "event"].includes(condition.kind as string)) {
        return `${path}.conditions[${index}].kind: invalid`;
      }
      if (
        condition.kind === "ability"
        && (!Number.isInteger(condition.conditionIndex)
          || (condition.conditionIndex as number) < 0
          || (condition.conditionIndex as number) > 63)
      ) {
        return `${path}.conditions[${index}].conditionIndex: invalid`;
      }
    } else {
      const conditionError = validateStudioCondition(condition, `${path}.conditions[${index}]`);
      if (conditionError) {
        return conditionError;
      }
    }
  }
  if (!Array.isArray(value.effects) || value.effects.length === 0 || value.effects.length > 8) {
    return `${path}.effects: must contain 1-8 entries`;
  }
  for (let index = 0; index < value.effects.length; index++) {
    const effect = value.effects[index];
    if (isPlainObject(effect) && "abilityId" in effect) {
      const sourceError = validateRuntimeComponentSource(effect, `${path}.effects[${index}]`, ownId);
      if (sourceError) {
        return sourceError;
      }
    } else {
      const effectError = validateStudioEffect(effect, "after-attack", `${path}.effects[${index}]`);
      if (effectError) {
        return effectError;
      }
    }
  }
  return null;
}

export function validateCustomAbilitiesDelta(
  delta: unknown,
  options: { allowMissingCustomReferences?: boolean; vocabulary?: VocabularyJson } = {},
): ValidationResult {
  if (!isPlainObject(delta)) {
    return { ok: false, error: "delta must be an object" };
  }
  const ids = new Set<number>();
  const names = new Set<string>();
  const abilities = new Map<number, Record<string, unknown>>();
  for (const [key, value] of Object.entries(delta)) {
    if (!/^[a-z0-9-]{2,48}$/.test(key)) {
      return { ok: false, error: `${key}: invalid ability key` };
    }
    if (value === null) {
      continue;
    }
    if (!isPlainObject(value)) {
      return { ok: false, error: `${key}: ability must be an object or null` };
    }
    // Version 2 is the block (WHEN / IF / DO) form and must carry a non-empty `composition` array.
    // The game validates the blocks themselves when it compiles the ability.
    if (value.version !== 1 && value.version !== 2) {
      return { ok: false, error: `${key}.version: must be 1 or 2` };
    }
    if (value.composition !== undefined && (!Array.isArray(value.composition) || value.composition.length > 24)) {
      return { ok: false, error: `${key}.composition: must be an array of at most 24 rules` };
    }
    if (value.version === 2 && (!Array.isArray(value.composition) || value.composition.length === 0)) {
      return { ok: false, error: `${key}.composition: version 2 needs at least one block rule` };
    }
    if (value.version === 1 && value.composition !== undefined) {
      return { ok: false, error: `${key}.composition: needs version 2` };
    }
    if (!Number.isInteger(value.id) || (value.id as number) < 20000 || (value.id as number) > 29999) {
      return { ok: false, error: `${key}.id: must be 20000-29999` };
    }
    if (ids.has(value.id as number)) {
      return { ok: false, error: `${key}.id: duplicate id in save` };
    }
    ids.add(value.id as number);
    if (typeof value.name !== "string" || value.name.trim().length < 2 || value.name.length > 40) {
      return { ok: false, error: `${key}.name: must be 2-40 characters` };
    }
    const normalizedName = value.name.trim().toLowerCase();
    if (names.has(normalizedName)) {
      return { ok: false, error: `${key}.name: duplicate name in save` };
    }
    names.add(normalizedName);
    if (
      typeof value.description !== "string"
      || value.description.trim().length < 2
      || value.description.length > 500
    ) {
      return { ok: false, error: `${key}.description: must be 2-500 characters` };
    }
    if (!Number.isInteger(value.generation) || (value.generation as number) < 1 || (value.generation as number) > 9) {
      return { ok: false, error: `${key}.generation: must be 1-9` };
    }
    if (
      !Array.isArray(value.includes)
      || value.includes.length > 12
      || value.includes.some(id => !Number.isInteger(id) || (id as number) <= 0 || id === value.id)
    ) {
      return { ok: false, error: `${key}.includes: invalid ability ids` };
    }
    if (
      value.mechanics !== undefined
      && (!Array.isArray(value.mechanics)
        || value.mechanics.length > 64
        || value.mechanics.some(
          mechanic =>
            !isPlainObject(mechanic)
            || !Number.isInteger(mechanic.abilityId)
            || (mechanic.abilityId as number) <= 0
            || mechanic.abilityId === value.id
            || !Number.isInteger(mechanic.attrIndex)
            || (mechanic.attrIndex as number) < 0
            || (mechanic.attrIndex as number) > 1023
            || typeof mechanic.attrType !== "string"
            || !/^[A-Za-z0-9_]{2,120}$/.test(mechanic.attrType),
        ))
    ) {
      return { ok: false, error: `${key}.mechanics: invalid runtime mechanic references` };
    }
    if (Array.isArray(value.mechanics)) {
      const mechanicKeys = value.mechanics.map(mechanic => {
        const reference = mechanic as Record<string, unknown>;
        return `${reference.abilityId}:${reference.attrIndex}:${reference.attrType}`;
      });
      if (new Set(mechanicKeys).size !== mechanicKeys.length) {
        return { ok: false, error: `${key}.mechanics: duplicate runtime mechanic reference` };
      }
    }
    if (value.componentRules !== undefined && !Array.isArray(value.componentRules)) {
      return { ok: false, error: `${key}.componentRules: must be an array` };
    }
    if (Array.isArray(value.componentRules)) {
      if (value.componentRules.length > 32) {
        return { ok: false, error: `${key}.componentRules: must contain at most 32 entries` };
      }
      const componentRuleKeys = new Set<string>();
      for (let index = 0; index < value.componentRules.length; index++) {
        const error = validateRuntimeComponentRule(
          value.componentRules[index],
          `${key}.componentRules[${index}]`,
          value.id as number,
        );
        if (error) {
          return { ok: false, error };
        }
        const ruleKey = (value.componentRules[index] as Record<string, unknown>).key as string;
        if (componentRuleKeys.has(ruleKey)) {
          return { ok: false, error: `${key}.componentRules[${index}].key: duplicate rule key` };
        }
        componentRuleKeys.add(ruleKey);
      }
    }
    if (value.composition !== undefined) {
      const problems = validateComposition(
        value.composition,
        `${key}.composition`,
        options.vocabulary ?? BUNDLED_VOCABULARY,
      );
      if (problems.length > 0) {
        return { ok: false, error: problems[0] };
      }
    }
    if (!Array.isArray(value.rules) || value.rules.length > 24) {
      return { ok: false, error: `${key}.rules: must contain at most 24 entries` };
    }
    if (!Array.isArray(value.modifiers) || value.modifiers.length > 24) {
      return { ok: false, error: `${key}.modifiers: must contain at most 24 entries` };
    }
    if (
      value.includes.length
        + (Array.isArray(value.mechanics) ? value.mechanics.length : 0)
        + (Array.isArray(value.componentRules) ? value.componentRules.length : 0)
        + (Array.isArray(value.composition) ? value.composition.length : 0)
        + value.rules.length
        + value.modifiers.length
      === 0
    ) {
      return { ok: false, error: `${key}: add an include, component rule, mechanic, rule, or modifier` };
    }
    const ruleKeys = new Set<string>();
    for (let index = 0; index < value.rules.length; index++) {
      const error = validateStudioRule(value.rules[index], `${key}.rules[${index}]`);
      if (error) {
        return { ok: false, error };
      }
      const ruleKey = (value.rules[index] as Record<string, unknown>).key as string;
      if (ruleKeys.has(ruleKey)) {
        return { ok: false, error: `${key}.rules[${index}].key: duplicate rule key` };
      }
      ruleKeys.add(ruleKey);
    }
    for (let index = 0; index < value.modifiers.length; index++) {
      const error = validateStudioModifier(value.modifiers[index], `${key}.modifiers[${index}]`);
      if (error) {
        return { ok: false, error };
      }
    }
    if (
      value.flags !== undefined
      && (!isPlainObject(value.flags)
        || Object.entries(value.flags).some(
          ([flag, enabled]) =>
            !["bypassFaint", "ignorable", "unsuppressable", "uncopiable", "unreplaceable"].includes(flag)
            || typeof enabled !== "boolean",
        ))
    ) {
      return { ok: false, error: `${key}.flags: invalid ability flags` };
    }
    abilities.set(value.id as number, value);
  }
  const finished = new Set<number>();
  const visit = (id: number, stack: Set<number>): boolean => {
    if (stack.has(id)) {
      return false;
    }
    if (finished.has(id)) {
      return true;
    }
    const ability = abilities.get(id);
    if (!ability) {
      return true;
    }
    const next = new Set(stack);
    next.add(id);
    const referencedIds = [
      ...(ability.includes as number[]),
      ...((ability.mechanics as Record<string, unknown>[] | undefined)?.map(mechanic => mechanic.abilityId as number)
        ?? []),
      ...((ability.componentRules as Record<string, unknown>[] | undefined)?.flatMap(rule => [
        ...((rule.prerequisiteHooks as Record<string, unknown>[] | undefined)?.map(hook => hook.abilityId as number)
          ?? []),
        (rule.hook as Record<string, unknown>).abilityId as number,
        ...(rule.conditions as Record<string, unknown>[]).map(condition => condition.abilityId as number),
        ...(rule.effects as Record<string, unknown>[]).map(effect => effect.abilityId as number),
      ]) ?? []),
    ];
    for (const referencedId of referencedIds) {
      if (!visit(referencedId, next)) {
        return false;
      }
    }
    finished.add(id);
    return true;
  };
  for (const id of abilities.keys()) {
    if (!visit(id, new Set())) {
      return { ok: false, error: `ability ${id}: reference cycle` };
    }
  }
  for (const [id, ability] of abilities) {
    const referencedIds = [
      ...(ability.includes as number[]),
      ...((ability.mechanics as Record<string, unknown>[] | undefined)?.map(mechanic => mechanic.abilityId as number)
        ?? []),
      ...((ability.componentRules as Record<string, unknown>[] | undefined)?.flatMap(rule => [
        ...((rule.prerequisiteHooks as Record<string, unknown>[] | undefined)?.map(hook => hook.abilityId as number)
          ?? []),
        (rule.hook as Record<string, unknown>).abilityId as number,
        ...(rule.conditions as Record<string, unknown>[]).map(condition => condition.abilityId as number),
        ...(rule.effects as Record<string, unknown>[]).map(effect => effect.abilityId as number),
      ]) ?? []),
    ];
    for (const referencedId of referencedIds) {
      if (
        !options.allowMissingCustomReferences
        && referencedId >= 20000
        && referencedId <= 29999
        && !abilities.has(referencedId)
      ) {
        return { ok: false, error: `ability ${id}: referenced custom ability ${referencedId} does not exist` };
      }
    }
  }
  return { ok: true };
}

const CUSTOM_ITEM_TIERS = new Set(["COMMON", "GREAT", "ULTRA", "ROGUE", "MASTER"]);
function validateCustomItemsDelta(delta: unknown): ValidationResult {
  if (!isPlainObject(delta)) {
    return { ok: false, error: "delta must be an object" };
  }
  for (const [key, entry] of Object.entries(delta)) {
    if (!/^[a-z0-9][a-z0-9-]{0,47}$/.test(key)) {
      return { ok: false, error: `bad custom item key: ${key}` };
    }
    if (entry === null) {
      continue;
    }
    if (!isPlainObject(entry)) {
      return { ok: false, error: `${key}: must be an object or null` };
    }
    if (typeof entry.name !== "string" || entry.name.trim().length === 0 || entry.name.length > 48) {
      return { ok: false, error: `${key}.name: required (1-48 chars)` };
    }
    if (
      typeof entry.description !== "string"
      || entry.description.trim().length === 0
      || entry.description.length > 300
    ) {
      return { ok: false, error: `${key}.description: required (1-300 chars)` };
    }
    if (entry.kind !== "held" && entry.kind !== "consumable" && entry.kind !== "passive") {
      return { ok: false, error: `${key}.kind: must be "held", "consumable", or "passive"` };
    }
    if (!CUSTOM_ITEM_TIERS.has(String(entry.tier))) {
      return { ok: false, error: `${key}.tier: invalid tier` };
    }
    if (!(isFiniteNumber(entry.weight) && entry.weight >= 0 && entry.weight <= 1000)) {
      return { ok: false, error: `${key}.weight: must be 0-1000` };
    }
    if (!(Number.isInteger(entry.maxStack) && (entry.maxStack as number) >= 1 && (entry.maxStack as number) <= 99)) {
      return { ok: false, error: `${key}.maxStack: must be 1-99` };
    }
    if (entry.charges !== undefined && entry.charges !== null) {
      if (!isPlainObject(entry.charges)) {
        return { ok: false, error: `${key}.charges: must be an object` };
      }
      const maxCh = entry.charges.maxCharges;
      if (!Number.isInteger(maxCh) || (maxCh as number) < 1 || (maxCh as number) > 99) {
        return { ok: false, error: `${key}.charges.maxCharges: must be 1-99` };
      }
      const startCh = entry.charges.startCharges;
      if (
        startCh !== undefined
        && (!Number.isInteger(startCh) || (startCh as number) < 0 || (startCh as number) > (maxCh as number))
      ) {
        return { ok: false, error: `${key}.charges.startCharges: must be 0..maxCharges` };
      }
      const rw = entry.charges.rechargeWaves;
      if (rw !== undefined && (!Number.isInteger(rw) || (rw as number) < 0 || (rw as number) > 999)) {
        return { ok: false, error: `${key}.charges.rechargeWaves: must be 0-999` };
      }
    }
    if (
      entry.customIconUrl !== undefined
      && entry.customIconUrl !== ""
      && (typeof entry.customIconUrl !== "string" || entry.customIconUrl.length > 260)
    ) {
      return { ok: false, error: `${key}.customIconUrl: invalid path/URL` };
    }
  }
  return { ok: true };
}

/** The ONLY repo paths this Worker will ever write. */
const EDITABLE_FILES: Record<string, EditableFile> = {
  "egg-moves": {
    path: "src/data/elite-redux/er-egg-moves.json",
    label: "egg moves",
    validate: validateEggMovesDelta,
  },
  "species-tuning": {
    path: "src/data/elite-redux/er-species-tuning.json",
    label: "species tuning",
    validate: validateSpeciesTuningDelta,
  },
  "item-tuning": {
    path: "src/data/elite-redux/er-item-tuning.json",
    label: "item tuning",
    validate: validateItemTuningDelta,
  },
  "trainer-tuning": {
    path: "src/data/elite-redux/er-trainer-tuning.json",
    label: "trainer tuning",
    validate: validateTrainerTuningDelta,
  },
  "balance-tuning": {
    path: "src/data/elite-redux/er-balance-tuning.json",
    label: "balance tuning",
    validate: validateBalanceTuningDelta,
  },
  "custom-mons": {
    path: "src/data/elite-redux/er-custom-mons.json",
    label: "custom mons",
    validate: validateCustomMonsDelta,
  },
  "custom-trainers": {
    path: "src/data/elite-redux/er-custom-trainers.json",
    label: "custom trainers",
    validate: validateCustomTrainersDelta,
  },
  "custom-trainers-config": {
    path: "src/data/elite-redux/er-custom-trainers-config.json",
    label: "custom trainer spawn density",
    validate: validateCustomTrainersConfigDelta,
  },
  learnsets: {
    path: "src/data/elite-redux/er-learnsets.json",
    label: "learnsets",
    validate: validateLearnsetsDelta,
  },
  "tm-learnsets": {
    path: "src/data/elite-redux/er-tm-learnsets.json",
    label: "TM learnsets",
    validate: validateTmLearnsetsDelta,
  },
  "species-abilities": {
    path: "src/data/elite-redux/er-species-abilities.json",
    label: "species abilities",
    validate: validateSpeciesAbilitiesDelta,
  },
  "custom-items": {
    path: "src/data/elite-redux/er-custom-items.json",
    label: "custom items",
    validate: validateCustomItemsDelta,
  },
  "custom-abilities": {
    path: "src/data/elite-redux/er-custom-abilities.json",
    label: "custom abilities",
    validate: validateCustomAbilitiesDelta,
  },
  "custom-encounters": {
    path: "src/data/elite-redux/er-custom-encounters.json",
    label: "custom encounters",
    validate: delta => validateCustomEncountersDelta(delta),
  },
  "custom-moves": {
    path: "src/data/elite-redux/er-custom-moves.json",
    label: "custom moves",
    validate: delta => validateCustomMovesDelta(delta, BUNDLED_VOCABULARY),
  },
  "custom-conditions": {
    path: "src/data/elite-redux/er-custom-conditions.json",
    label: "custom conditions",
    validate: delta => validateCustomConditionsDelta(delta, {}, BUNDLED_VOCABULARY),
  },
  "biome-overrides": {
    path: "src/data/elite-redux/er-biome-overrides.json",
    label: "biome & world overrides",
    validate: delta => validateBiomeOverridesDelta(delta, new Set(bundledSpecies.map(s => s.id))),
  },
  [TIMELINE_FILE_KEY]: {
    path: "src/data/elite-redux/er-mode-timeline-overrides.json",
    label: "mode & run timeline",
    validate: delta => validateTimelineOverridesDelta(delta),
  },
};

/** speciesConst → editor-created mon entry (null deletes the mon). */
function validateCustomMonsDelta(delta: unknown): ValidationResult {
  if (!isPlainObject(delta)) {
    return { ok: false, error: "delta must be an object" };
  }
  const isName = (v: unknown): boolean => typeof v === "string" && /^[A-Z0-9_]{1,60}$/.test(v);
  for (const [key, mon] of Object.entries(delta)) {
    if (!SPECIES_CONST_RE.test(key)) {
      return { ok: false, error: `bad species key: ${key}` };
    }
    if (mon === null) {
      continue;
    }
    if (!isPlainObject(mon)) {
      return { ok: false, error: `${key}: must be an object or null` };
    }
    const m = mon as Record<string, unknown>;
    if (!Number.isInteger(m.id) || (m.id as number) < 60000 || (m.id as number) > 69999) {
      return { ok: false, error: `${key}: id must be 60000-69999` };
    }
    if (typeof m.name !== "string" || m.name.trim().length === 0 || m.name.length > 30) {
      return { ok: false, error: `${key}: name must be 1-30 chars` };
    }
    if (typeof m.slug !== "string" || !/^[a-z0-9-]{2,40}$/.test(m.slug)) {
      return { ok: false, error: `${key}: slug must be lowercase letters/digits/hyphens` };
    }
    if (
      !Array.isArray(m.baseStats)
      || m.baseStats.length !== 6
      || m.baseStats.some(v => !Number.isInteger(v) || (v as number) < 1 || (v as number) > 255)
    ) {
      return { ok: false, error: `${key}: baseStats must be 6 integers 1-255` };
    }
    if (!Array.isArray(m.types) || m.types.length === 0 || m.types.length > 18 || !isName(m.types[0])) {
      return { ok: false, error: `${key}: types must be 1-18 type names` };
    }
    const seenTypes = new Set<string>([m.types[0] as string]);
    for (let i = 1; i < m.types.length; i++) {
      const t = m.types[i];
      if (t === null && m.types.length === 2) {
        continue;
      }
      if (!isName(t)) {
        return { ok: false, error: `${key}: type at index ${i} must be a valid type name` };
      }
      if (seenTypes.has(t as string)) {
        return { ok: false, error: `${key}: duplicate type "${t}"` };
      }
      seenTypes.add(t as string);
    }
    for (const field of ["abilities", "innates"]) {
      if (m[field] !== undefined) {
        const list = m[field];
        if (!Array.isArray(list) || list.length > 3 || list.some(v => typeof v !== "string" || v.length > 40)) {
          return { ok: false, error: `${key}: ${field} must be up to 3 ability names` };
        }
      }
    }
    if (
      m.catchRate !== undefined
      && !(Number.isInteger(m.catchRate) && (m.catchRate as number) >= 1 && (m.catchRate as number) <= 255)
    ) {
      return { ok: false, error: `${key}: catchRate must be 1-255` };
    }
    if (
      m.eggTier !== undefined
      && !(Number.isInteger(m.eggTier) && (m.eggTier as number) >= 0 && (m.eggTier as number) <= 3)
    ) {
      return { ok: false, error: `${key}: eggTier must be 0-3` };
    }
    if (m.cost !== undefined && !(Number.isInteger(m.cost) && (m.cost as number) >= 1 && (m.cost as number) <= 50)) {
      return { ok: false, error: `${key}: cost must be 1-50` };
    }
    if (
      m.levelUpMoves !== undefined
      && (!Array.isArray(m.levelUpMoves)
        || m.levelUpMoves.length > 40
        || m.levelUpMoves.some(
          lm =>
            !isPlainObject(lm)
            || !Number.isInteger((lm as { level?: unknown }).level)
            || ((lm as { level: number }).level as number) < 1
            || ((lm as { level: number }).level as number) > 100
            || !isName((lm as { move?: unknown }).move),
        ))
    ) {
      return { ok: false, error: `${key}: levelUpMoves must be up to 40 {level 1-100, move NAME} rows` };
    }
    if (
      m.eggMoves !== undefined
      && (!Array.isArray(m.eggMoves) || m.eggMoves.length > 4 || m.eggMoves.some(v => !isName(v)))
    ) {
      return { ok: false, error: `${key}: eggMoves must be up to 4 move names` };
    }
  }
  return { ok: true };
}

/**
 * Global custom-trainer spawn-density config (er-custom-trainers-config.json):
 * { windowSize?: 1-100, windowChancePct?: 0-100 }. Shape-only — the game's loader
 * (er-custom-trainers.ts) re-normalizes every field and falls back to the shipped
 * default for anything out of range, so a bad value can never break a build.
 */
function validateCustomTrainersConfigDelta(delta: unknown): ValidationResult {
  if (!isPlainObject(delta)) {
    return { ok: false, error: "delta must be an object" };
  }
  for (const [key, value] of Object.entries(delta)) {
    if (key === "windowSize") {
      if (!(Number.isInteger(value) && (value as number) >= 1 && (value as number) <= 100)) {
        return { ok: false, error: "windowSize must be an integer 1-100" };
      }
    } else if (key === "windowChancePct") {
      if (!(Number.isInteger(value) && (value as number) >= 0 && (value as number) <= 100)) {
        return { ok: false, error: "windowChancePct must be an integer 0-100" };
      }
    } else {
      return { ok: false, error: `unknown field "${key}"` };
    }
  }
  return { ok: true };
}

/** trainerKey -> editor-created custom-trainer entry (null deletes the trainer). */
export function validateCustomTrainersDelta(delta: unknown): ValidationResult {
  if (!isPlainObject(delta)) {
    return { ok: false, error: "delta must be an object" };
  }
  const isName = (v: unknown): boolean => typeof v === "string" && /^[A-Z0-9_]{1,60}$/.test(v);
  const validBattleTypes = new Set(["single", "double", "triple"]);
  const validChallenges = new Set([
    "none",
    "inverse",
    "monocolor",
    "monogen",
    "doubles",
    "ghost",
    "monotype",
    "maxcost",
    "points",
    "freshstart",
    "flipstat",
    "limitedcatch",
    "limitedsupport",
    "hardcore",
    "passives",
    "usagetier",
    "triples",
  ]);
  const validDifficulties = new Set(["youngster", "ace", "elite", "hell", "mystery"]);
  // Ghost Trainer FX aura ids (TRAINER_AURA_EFFECTS in er-trainer-fx.ts) — the ONLY
  // valid `trainerEffect` values, mirroring the runtime `isKnownTrainerAuraId` whitelist.
  const validTrainerEffects = new Set([
    "smoke",
    "embers",
    "frost",
    "shadowaura",
    "goldenglow",
    "holyrays",
    "cosmos",
    "sparkstorm",
  ]);
  for (const [key, tr] of Object.entries(delta)) {
    if (!/^[A-Z0-9_]{1,40}$/.test(key)) {
      return { ok: false, error: `bad trainer key: ${key}` };
    }
    if (tr === null) {
      continue;
    }
    if (!isPlainObject(tr)) {
      return { ok: false, error: `${key}: must be an object or null` };
    }
    const t = tr as Record<string, unknown>;
    if (!Number.isInteger(t.id) || (t.id as number) < 70000 || (t.id as number) > 79999) {
      return { ok: false, error: `${key}: id must be 70000-79999` };
    }
    if (typeof t.name !== "string" || t.name.trim().length === 0 || t.name.length > 24) {
      return { ok: false, error: `${key}: name must be 1-24 chars` };
    }
    if (!isValidTrainerClassName(t.trainerClass)) {
      return { ok: false, error: `${key}: trainerClass must be a TrainerType NAME` };
    }
    if (
      t.trainerSprite !== undefined
      && !(typeof t.trainerSprite === "string" && /^[a-z0-9_]{2,64}$/.test(t.trainerSprite))
    ) {
      return { ok: false, error: `${key}: trainerSprite must be a catalog key ([a-z0-9_], 2-64 chars)` };
    }
    if (t.gender !== undefined && t.gender !== "m" && t.gender !== "f") {
      return { ok: false, error: `${key}: gender must be "m" or "f"` };
    }
    if (t.battleType !== undefined && !validBattleTypes.has(t.battleType as string)) {
      return { ok: false, error: `${key}: battleType must be single/double/triple` };
    }
    if (t.challenge !== undefined && !validChallenges.has(t.challenge as string)) {
      return { ok: false, error: `${key}: challenge must be a known challenge key (see ErCustomTrainerChallenge)` };
    }
    // Optional challenge VALUE parameter (mono-type/gen/color/...): a positive
    // integer within the widest challenge maxValue (SINGLE_TYPE = 18). The game
    // clamps per-challenge; here we only bound the raw int. The game also drops it
    // for a non-value-bearing / "none" challenge, so a stray value is harmless.
    if (
      t.challengeValue !== undefined
      && !(
        Number.isInteger(t.challengeValue)
        && (t.challengeValue as number) >= 1
        && (t.challengeValue as number) <= 18
      )
    ) {
      return { ok: false, error: `${key}: challengeValue must be an integer 1-18` };
    }
    if (
      t.difficulties !== undefined
      && (!Array.isArray(t.difficulties) || t.difficulties.some(d => !validDifficulties.has(d as string)))
    ) {
      return { ok: false, error: `${key}: difficulties must be youngster/ace/elite/hell` };
    }
    for (const field of ["minWave", "maxWave"]) {
      if (
        t[field] !== undefined
        && !(Number.isInteger(t[field]) && (t[field] as number) >= 1 && (t[field] as number) <= 5000)
      ) {
        return { ok: false, error: `${key}: ${field} must be 1-5000` };
      }
    }
    if (t.endless !== undefined && typeof t.endless !== "boolean") {
      return { ok: false, error: `${key}: endless must be a boolean` };
    }
    // `weight` is the current spawn-odds field (integer >= 1); `spawnChance`
    // (1-100) is the DEPRECATED predecessor, still accepted during the transition
    // (the game migrates it to weight on load). New saves write `weight` only.
    if (t.weight !== undefined && !(Number.isInteger(t.weight) && (t.weight as number) >= 1)) {
      return { ok: false, error: `${key}: weight must be an integer >= 1` };
    }
    if (
      t.spawnChance !== undefined
      && !(Number.isInteger(t.spawnChance) && (t.spawnChance as number) >= 1 && (t.spawnChance as number) <= 100)
    ) {
      return { ok: false, error: `${key}: spawnChance must be an integer 1-100` };
    }
    if (
      t.battleBgm !== undefined
      && !(typeof t.battleBgm === "string" && t.battleBgm.length <= 64 && /^[a-z0-9_]+$/.test(t.battleBgm))
    ) {
      return { ok: false, error: `${key}: battleBgm must be a bgm key ([a-z0-9_], up to 64 chars)` };
    }
    if (t.introDialogue !== undefined && !(typeof t.introDialogue === "string" && t.introDialogue.length <= 200)) {
      return { ok: false, error: `${key}: introDialogue must be a string up to 200 chars` };
    }
    if (
      t.victoryDialogue !== undefined
      && !(typeof t.victoryDialogue === "string" && t.victoryDialogue.length <= 200)
    ) {
      return { ok: false, error: `${key}: victoryDialogue must be a string up to 200 chars` };
    }
    if (t.defeatDialogue !== undefined && !(typeof t.defeatDialogue === "string" && t.defeatDialogue.length <= 200)) {
      return { ok: false, error: `${key}: defeatDialogue must be a string up to 200 chars` };
    }
    if (
      t.trainerEffect !== undefined
      && !(typeof t.trainerEffect === "string" && validTrainerEffects.has(t.trainerEffect))
    ) {
      return { ok: false, error: `${key}: trainerEffect must be a known aura id (see TRAINER_AURA_EFFECTS)` };
    }
    if (!Array.isArray(t.team) || t.team.length === 0 || t.team.length > 6) {
      return { ok: false, error: `${key}: team must have 1-6 members` };
    }
    // Validate ONE flat member object (also used for each weighted variant). The
    // move NAME check accepts the `RLA`/`RLNA` tokens for free (they match the
    // `[A-Z0-9_]{1,60}` name charset). `allowWeight` permits a variant's weight.
    const checkMember = (mm: Record<string, unknown>, allowWeight: boolean): ValidationResult => {
      if (!Number.isInteger(mm.species) || (mm.species as number) < 1) {
        return { ok: false, error: `${key}: member species must be a positive speciesId` };
      }
      if (
        mm.level !== undefined
        && mm.level !== null
        && !(Number.isInteger(mm.level) && (mm.level as number) >= 1 && (mm.level as number) <= 200)
      ) {
        return { ok: false, error: `${key}: member level must be 1-200 or null` };
      }
      if (mm.abilitySlot !== undefined && ![0, 1, 2].includes(mm.abilitySlot as number)) {
        return { ok: false, error: `${key}: abilitySlot must be 0/1/2` };
      }
      if (mm.insanity !== undefined && mm.insanity !== null) {
        if (!isPlainObject(mm.insanity)) {
          return { ok: false, error: `${key}: insanity must be { ability?, innates? } or null` };
        }
        const insanity = mm.insanity as Record<string, unknown>;
        if (Object.keys(insanity).some(field => field !== "ability" && field !== "innates")) {
          return { ok: false, error: `${key}: insanity has an unknown field` };
        }
        if (
          insanity.ability !== undefined
          && !(Number.isInteger(insanity.ability) && (insanity.ability as number) > 0)
        ) {
          return { ok: false, error: `${key}: insanity.ability must be a positive AbilityId` };
        }
        if (
          insanity.innates !== undefined
          && (!Array.isArray(insanity.innates)
            || insanity.innates.length > 3
            || insanity.innates.some(
              abilityId => abilityId !== null && !(Number.isInteger(abilityId) && (abilityId as number) > 0),
            ))
        ) {
          return { ok: false, error: `${key}: insanity.innates must be up to 3 positive AbilityIds or nulls` };
        }
      }
      if (
        mm.moves !== undefined
        && (!Array.isArray(mm.moves) || mm.moves.length > 4 || mm.moves.some(v => !isName(v)))
      ) {
        return { ok: false, error: `${key}: moves must be up to 4 move NAMEs (incl. RLA/RLNA tokens)` };
      }
      if (
        mm.fusion !== undefined
        && mm.fusion !== null
        && (!isPlainObject(mm.fusion) || !Number.isInteger((mm.fusion as Record<string, unknown>).species))
      ) {
        return { ok: false, error: `${key}: fusion must be { species, formIndex?, abilitySlot? } or null` };
      }
      if (
        mm.heldItems !== undefined
        && (!Array.isArray(mm.heldItems)
          || mm.heldItems.length > 6
          || mm.heldItems.some(h => !isPlainObject(h) || !isName((h as Record<string, unknown>).item)))
      ) {
        return { ok: false, error: `${key}: heldItems must be up to 6 { item NAME, count? }` };
      }
      if (mm.vitamins !== undefined) {
        if (!isPlainObject(mm.vitamins)) {
          return { ok: false, error: `${key}: vitamins must be an object` };
        }
        const vitamins = mm.vitamins as Record<string, unknown>;
        const vitaminFields = new Set(["hp", "atk", "def", "spatk", "spdef", "spd"]);
        if (Object.keys(vitamins).some(field => !vitaminFields.has(field))) {
          return { ok: false, error: `${key}: vitamins has an unknown stat` };
        }
        if (
          Object.values(vitamins).some(
            count => !Number.isInteger(count) || (count as number) < 0 || (count as number) > 31,
          )
        ) {
          return { ok: false, error: `${key}: vitamin counts must be integers from 0-31` };
        }
      }
      // `sanityOff` is EDITOR metadata (move-legality enforcement toggle): the
      // game-side parser ignores it. Accept it, but keep it a clean boolean.
      if (mm.sanityOff !== undefined && typeof mm.sanityOff !== "boolean") {
        return { ok: false, error: `${key}: sanityOff must be a boolean` };
      }
      // Shiny Lab look: optional { palette?, surface?, around?, name? }. Effect ids
      // are lowercase-alnum registry keys; name is a short prefix. The game drops
      // any unknown id at load, so we only shape-check here.
      if (mm.shiny !== undefined && mm.shiny !== null) {
        if (!isPlainObject(mm.shiny)) {
          return { ok: false, error: `${key}: shiny must be { palette?, surface?, around?, name? } or null` };
        }
        const sh = mm.shiny as Record<string, unknown>;
        for (const cat of ["palette", "surface", "around"]) {
          const v = sh[cat];
          if (v !== undefined && !(typeof v === "string" && v.length <= 40 && /^[a-z0-9]+$/.test(v))) {
            return { ok: false, error: `${key}: shiny.${cat} must be a shiny-effect id ([a-z0-9], up to 40 chars)` };
          }
        }
        if (sh.name !== undefined && !(typeof sh.name === "string" && sh.name.length <= 24)) {
          return { ok: false, error: `${key}: shiny.name must be a string up to 24 chars` };
        }
      }
      // Weighted-slot possibility weight: integer >= 1. Only valid inside a
      // `variants` slot; a bare flat member must not carry one.
      if (mm.weight !== undefined) {
        if (!allowWeight) {
          return { ok: false, error: `${key}: weight is only allowed inside a variants slot` };
        }
        if (!(Number.isInteger(mm.weight) && (mm.weight as number) >= 1)) {
          return { ok: false, error: `${key}: variant weight must be an integer >= 1` };
        }
      }
      return { ok: true };
    };
    // Slot-fill chance (slots 2-6): optional integer 1-100 (absent => 100).
    const checkSlotChance = (v: unknown): ValidationResult =>
      v === undefined || (Number.isInteger(v) && (v as number) >= 1 && (v as number) <= 100)
        ? { ok: true }
        : { ok: false, error: `${key}: slotChance must be an integer 1-100` };
    for (const entry of t.team) {
      if (!isPlainObject(entry)) {
        return { ok: false, error: `${key}: each team slot must be an object` };
      }
      const e = entry as Record<string, unknown>;
      if (e.variants === undefined) {
        // FLAT member (optionally carrying its own slotChance for slots 2-6).
        const sc = checkSlotChance(e.slotChance);
        if (!sc.ok) {
          return sc;
        }
        const mr = checkMember(e, false);
        if (!mr.ok) {
          return mr;
        }
      } else {
        // WEIGHTED slot: { variants: [member...], slotChance? }.
        if (!Array.isArray(e.variants) || e.variants.length === 0 || e.variants.length > 12) {
          return { ok: false, error: `${key}: variants must be an array of 1-12 possibilities` };
        }
        const sc = checkSlotChance(e.slotChance);
        if (!sc.ok) {
          return sc;
        }
        for (const variant of e.variants) {
          if (!isPlainObject(variant)) {
            return { ok: false, error: `${key}: each variant must be an object` };
          }
          const vr = checkMember(variant as Record<string, unknown>, true);
          if (!vr.ok) {
            return vr;
          }
        }
      }
    }
  }
  return { ok: true };
}

/** The one editor-password gate. Fails closed: with no secret configured, nothing passes. */
function editorPasswordOk(env: Env, provided: unknown): boolean {
  return !!env.EDITOR_PASSWORD && provided === env.EDITOR_PASSWORD;
}

/**
 * Deep-merge `delta` into `base` (both plain objects):
 *   - plain objects merge recursively,
 *   - `null` DELETES the key (how the editor clears an override),
 *   - arrays and scalars replace wholesale.
 */
function deepMerge(base: Record<string, unknown>, delta: Record<string, unknown>): Record<string, unknown> {
  const out: Record<string, unknown> = { ...base };
  for (const [key, value] of Object.entries(delta)) {
    if (value === null) {
      delete out[key];
    } else if (isPlainObject(value) && isPlainObject(out[key])) {
      out[key] = deepMerge(out[key] as Record<string, unknown>, value);
    } else {
      out[key] = value;
    }
  }
  return out;
}

/** deepMerge, except where the editor's delta means something else for this file. */
function mergeFile(
  fileKey: string,
  existing: Record<string, unknown>,
  delta: Record<string, unknown>,
): Record<string, unknown> {
  if (fileKey === "custom-moves") {
    // Move Studio posts whole blueprints: a field missing from one was cleared by the author.
    const out = { ...existing };
    for (const [slug, blueprint] of Object.entries(delta)) {
      if (blueprint === null) {
        delete out[slug];
      } else {
        out[slug] = blueprint;
      }
    }
    return out;
  }
  const merged = deepMerge(existing, delta);
  if (fileKey === "biome-overrides" && isPlainObject(delta.biomes)) {
    // `bgm: null` is a stored choice (no override track), not a request to delete the key.
    const biomes = merged.biomes as Record<string, unknown>;
    for (const [key, entry] of Object.entries(delta.biomes)) {
      if (isPlainObject(entry) && entry.bgm === null) {
        biomes[key] = { ...(biomes[key] as Record<string, unknown>), bgm: null };
      }
    }
  }
  return merged;
}

/** The biomes the game would end up with, as init-biome-overrides builds them from `overrides`. */
function biomeSnapshots(overrides: Record<string, BiomeOverrideEntry>): WorldBiomeSnapshot[] {
  return biomeCatalog.biomes.map(base => {
    const patch = overrides[base.key] ?? {};
    const pokemonPool: Record<string, Record<string, number[]>> = { ...base.pokemonPool };
    for (const [tier, times] of Object.entries(patch.pokemonPool ?? {})) {
      pokemonPool[tier] = { ...pokemonPool[tier], ...times };
    }
    return {
      biomeId: base.id,
      key: base.key,
      biomeLinks: patch.biomeLinks ?? (base.biomeLinks as WorldBiomeSnapshot["biomeLinks"]),
      pokemonPool,
      weatherPool: patch.weatherPool ?? base.weatherPool,
      terrainPool: patch.terrainPool ?? base.terrainPool,
      rules: patch.rules ?? undefined,
      economy: patch.economy ?? undefined,
      encounters: patch.encounters ?? undefined,
    } as WorldBiomeSnapshot;
  });
}

/** One problem per pair of entries sharing an id, in key order so a pair always reads the same. */
function duplicateIds(kind: "mon" | "move", file: Record<string, unknown>): string[] {
  const owners = new Map<unknown, string[]>();
  const problems: string[] = [];
  for (const key of Object.keys(file).sort()) {
    const id = (file[key] as { id?: unknown }).id;
    const earlier = owners.get(id) ?? [];
    problems.push(...earlier.map(owner => `duplicate ${kind} id ${String(id)} on "${owner}" and "${key}"`));
    owners.set(id, [...earlier, key]);
  }
  return problems;
}

/** What the game would reject in a whole data file: problems a delta alone cannot show. */
function wholeFileProblems(fileKey: string, file: Record<string, unknown>): string[] {
  if (fileKey === "custom-moves") {
    return duplicateIds("move", file);
  }
  if (fileKey === "custom-mons") {
    return duplicateIds("mon", file);
  }
  if (fileKey === "biome-overrides") {
    const world = validateWorld(biomeSnapshots((file.biomes ?? {}) as Record<string, BiomeOverrideEntry>));
    return world.errors.map(e => e.message);
  }
  return [];
}

/** The problems a write would add. Ones the file already had must not block the edits that could fix them. */
function newFileError(fileKey: string, before: Record<string, unknown>, after: Record<string, unknown>): string | null {
  const known = new Set(wholeFileProblems(fileKey, before));
  const added = wholeFileProblems(fileKey, after).filter(problem => !known.has(problem));
  return added.length > 0 ? added.join(" ") : null;
}

/** Sort object keys recursively for a clean, stable diff. */
function sortKeysDeep(value: unknown): unknown {
  if (Array.isArray(value)) {
    return value.map(sortKeysDeep);
  }
  if (isPlainObject(value)) {
    return Object.fromEntries(
      Object.entries(value)
        .sort(([a], [b]) => a.localeCompare(b))
        .map(([k, v]) => [k, sortKeysDeep(v)]),
    );
  }
  return value;
}

/** Recursively drop plain objects a `null` reset left empty (`{ pacing: { normal: {} } }` → `{}`). */
function pruneEmptyObjects(value: Record<string, unknown>): Record<string, unknown> {
  const out: Record<string, unknown> = {};
  for (const [key, child] of Object.entries(value)) {
    if (isPlainObject(child)) {
      const inner = pruneEmptyObjects(child);
      if (Object.keys(inner).length > 0) {
        out[key] = inner;
      }
    } else {
      out[key] = child;
    }
  }
  return out;
}

export type TimelineFinalizeResult =
  | { ok: true; file: Record<string, unknown>; unchanged: boolean }
  | { ok: false; error: string; issues: TimelineIssue[] };

/**
 * Gate + stamp a merged er-mode-timeline-overrides.json before it is committed (/save, /save-batch, revert).
 * Client meta is discarded; the content must pass the full shape validator and have NO error-severity
 * collision (catches a delta-only `gymInterval` edit landing on un-edited ghosts/rivals). Then the worker
 * writes `meta.daily` (UTC rollover guard; omitted when nothing is pending), `meta.updatedAt`,
 * `meta.author` and `meta.lastNote`. `unchanged` compares content only (meta ignored).
 */
export function finalizeTimelineFile(
  previous: Record<string, unknown>,
  merged: Record<string, unknown>,
  opts: { author: string; note?: string; nowMs: number },
): TimelineFinalizeResult {
  const stripMeta = (file: Record<string, unknown>) => {
    const { meta: _meta, ...rest } = file;
    return pruneEmptyObjects({ ...rest, schema: 1 });
  };
  const content = stripMeta(merged);
  const shape = validateTimelineOverridesDelta(content);
  if (!shape.ok) {
    return { ok: false, error: `merged mode & run timeline is invalid: ${shape.error}`, issues: [] };
  }
  const errors = validateTimelineCollisions(resolveTimeline(content)).issues.filter(i => i.severity === "error");
  if (errors.length > 0) {
    return {
      ok: false,
      error: `mode & run timeline has ${errors.length} collision error(s): ${errors
        .slice(0, 3)
        .map(i => i.message)
        .join(" ")}`,
      issues: errors,
    };
  }
  const unchanged = stableStringify(content) === stableStringify(stripMeta(previous));
  const meta: Record<string, unknown> = { updatedAt: new Date(opts.nowMs).toISOString() };
  const daily = stampTimelineDailyMeta(
    previous as unknown as ErModeTimelineOverrides,
    content as unknown as ErModeTimelineOverrides,
    opts.nowMs,
  );
  if (daily) {
    meta.daily = daily;
  }
  if (opts.author) {
    meta.author = opts.author;
  }
  if (opts.note) {
    meta.lastNote = opts.note;
  }
  return { ok: true, file: sortKeysDeep({ ...content, meta }) as Record<string, unknown>, unchanged };
}

/** Fire the staging rebuild+deploy GitHub Action (workflow_dispatch on the branch). */
async function triggerDeploy(env: Env): Promise<{ ok: true } | { ok: false; error: string }> {
  const workflow = env.GITHUB_WORKFLOW_FILE || DEFAULT_WORKFLOW_FILE;
  const url = `https://api.github.com/repos/${env.GITHUB_REPO}/actions/workflows/${workflow}/dispatches`;
  const res = await fetch(url, {
    method: "POST",
    headers: { ...ghHeaders(env), "Content-Type": "application/json" },
    body: JSON.stringify({ ref: env.GITHUB_BRANCH }),
  });
  // workflow_dispatch returns 204 No Content on success.
  if (res.status === 204) {
    return { ok: true };
  }
  return { ok: false, error: `deploy dispatch failed: ${res.status} ${await res.text()}` };
}

function corsHeaders(env: Env): Record<string, string> {
  return {
    "Access-Control-Allow-Origin": env.ALLOWED_ORIGIN || "*",
    "Access-Control-Allow-Methods": "GET, POST, DELETE, OPTIONS",
    "Access-Control-Allow-Headers": "Content-Type, X-Editor-Password",
  };
}

function json(body: unknown, status: number, env: Env): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: { "Content-Type": "application/json", ...corsHeaders(env) },
  });
}

function ghHeaders(env: Env): Record<string, string> {
  return {
    Authorization: `Bearer ${env.GITHUB_TOKEN}`,
    Accept: "application/vnd.github+json",
    "User-Agent": "er-editor-api",
    "X-GitHub-Api-Version": "2022-11-28",
  };
}

/** UTF-8 safe base64 (GitHub Contents API wants base64-encoded file content). */
function toBase64(text: string): string {
  const bytes = new TextEncoder().encode(text);
  let binary = "";
  for (const b of bytes) {
    binary += String.fromCharCode(b);
  }
  return btoa(binary);
}

/** Decode the base64 content GitHub returns for a file (may contain newlines). */
function fromBase64(b64: string): string {
  const binary = atob(b64.replace(/\s/g, ""));
  const bytes = Uint8Array.from(binary, c => c.charCodeAt(0));
  return new TextDecoder().decode(bytes);
}

interface SaveBody {
  password?: string;
  file?: string;
  delta?: unknown;
  author?: string;
  deploy?: boolean;
  /**
   * custom-trainers only: per-trainer load-time baseline hash (trainerKey ->
   * hashTrainerEntry). Drives the per-trainer stale-edit conflict guard AND marks
   * a delta entry as a MODIFICATION (has baseline) vs a NEW trainer (no baseline,
   * server-assigned id). Absent for every other file.
   */
  baselines?: Record<string, string>;
}

function jsonNoStore(body: unknown, status: number, env: Env): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: {
      "Content-Type": "application/json",
      "Cache-Control": "no-store, no-cache, must-revalidate",
      ...corsHeaders(env),
    },
  });
}

/**
 * Read any repo JSON file at an arbitrary git ref (commit SHA or branch name).
 * Handles files > 1 MB seamlessly by falling back to the Git Blob API when
 * GitHub's Contents API omits inline `content`.
 */
async function readRepoJsonAtRef(
  path: string,
  ref: string,
  env: Env,
): Promise<{ sha?: string; data: Record<string, unknown> } | { error: string }> {
  const base = `https://api.github.com/repos/${env.GITHUB_REPO}/contents/${path}`;
  const getRes = await fetch(`${base}?ref=${encodeURIComponent(ref)}`, { headers: ghHeaders(env) });
  if (getRes.status === 404) {
    return { data: {} };
  }
  if (!getRes.ok) {
    return { error: `github read failed (${getRes.status})` };
  }
  const meta = (await getRes.json()) as { sha?: string; content?: string; encoding?: string };
  let text: string | null = null;
  if (meta.content && meta.encoding === "base64") {
    text = fromBase64(meta.content);
  } else if (meta.sha) {
    const blobRes = await fetch(
      `https://api.github.com/repos/${env.GITHUB_REPO}/git/blobs/${encodeURIComponent(meta.sha)}`,
      { headers: ghHeaders(env) },
    );
    if (!blobRes.ok) {
      return { error: `github blob read failed (${blobRes.status})` };
    }
    const blob = (await blobRes.json()) as { content?: string; encoding?: string };
    if (blob.content && blob.encoding === "base64") {
      text = fromBase64(blob.content);
    }
  }
  if (!text) {
    return { ...(meta.sha ? { sha: meta.sha } : {}), data: {} };
  }
  try {
    const parsed = JSON.parse(text) as unknown;
    return { ...(meta.sha ? { sha: meta.sha } : {}), data: isPlainObject(parsed) ? parsed : {} };
  } catch {
    return { error: `file at ${ref.slice(0, 8)} is not valid JSON` };
  }
}

const EDITABLE_BY_PATH: Record<string, { fileKey: string; target: EditableFile }> = Object.fromEntries(
  Object.entries(EDITABLE_FILES).map(([fileKey, target]) => [target.path, { fileKey, target }]),
);

const SHA_RE = /^[0-9a-f]{7,40}$/i;

async function handleHistoryList(url: URL, env: Env): Promise<Response> {
  const page = Math.max(1, Math.min(50, Math.round(Number(url.searchParams.get("page") || 1)) || 1));
  const perPage = Math.max(5, Math.min(60, Math.round(Number(url.searchParams.get("perPage") || 35)) || 35));
  const ghUrl = `https://api.github.com/repos/${env.GITHUB_REPO}/commits?sha=${encodeURIComponent(env.GITHUB_BRANCH)}&per_page=${perPage}&page=${page}`;
  const res = await fetch(ghUrl, { headers: ghHeaders(env) });
  if (!res.ok) {
    return jsonNoStore({ ok: false, error: `github commits fetch failed (${res.status})` }, 502, env);
  }
  const raw = (await res.json()) as Array<{
    sha: string;
    html_url?: string;
    parents?: Array<{ sha: string }>;
    commit?: {
      message?: string;
      author?: { name?: string; date?: string };
      committer?: { name?: string; date?: string };
    };
  }>;
  const commits: HistoryCommitSummary[] = (Array.isArray(raw) ? raw : []).map(item => {
    const msg = item.commit?.message || "";
    const gitAuthor = item.commit?.author?.name || item.commit?.committer?.name || "dev";
    const parsed = parseCommitMessage(msg, gitAuthor);
    return {
      sha: item.sha,
      shortSha: item.sha.slice(0, 8),
      parentSha: item.parents?.[0]?.sha ?? null,
      date: item.commit?.committer?.date || item.commit?.author?.date || "",
      author: parsed.author,
      gitAuthor,
      message: msg.split(/\r?\n/)[0] || "(no message)",
      scope: parsed.scope,
      ...(parsed.targetLabel ? { targetLabel: parsed.targetLabel } : {}),
      ...(parsed.revertedAuthor ? { revertedAuthor: parsed.revertedAuthor } : {}),
      ...(parsed.revertedSha ? { revertedSha: parsed.revertedSha } : {}),
      ...(item.html_url ? { htmlUrl: item.html_url } : {}),
    };
  });
  linkCommitReversions(commits);
  return jsonNoStore(
    {
      ok: true,
      branch: env.GITHUB_BRANCH,
      repo: env.GITHUB_REPO,
      page,
      perPage,
      hasMore: commits.length === perPage,
      commits,
    },
    200,
    env,
  );
}

async function computeCommitDiff(
  sha: string,
  env: Env,
): Promise<{ status: number; payload: CommitDiffResponse | { ok: false; error: string } }> {
  const cacheKeyUrl = `https://er-editor-api.internal/history-diff-v6/${env.GITHUB_REPO}/${sha.toLowerCase()}`;
  const cache = (caches as unknown as { default?: Cache }).default;
  if (cache) {
    try {
      const hit = await cache.match(cacheKeyUrl);
      if (hit) {
        const cached = (await hit.json()) as CommitDiffResponse;
        return { status: 200, payload: cached };
      }
    } catch {
      // ignore cache read failures in local/test runtimes
    }
  }

  const commitUrl = `https://api.github.com/repos/${env.GITHUB_REPO}/commits/${encodeURIComponent(sha)}`;
  const res = await fetch(commitUrl, { headers: ghHeaders(env) });
  if (!res.ok) {
    return {
      status: res.status === 404 ? 404 : 502,
      payload: { ok: false, error: `github commit fetch failed (${res.status})` },
    };
  }
  const data = (await res.json()) as {
    sha: string;
    html_url?: string;
    parents?: Array<{ sha: string }>;
    commit?: {
      message?: string;
      author?: { name?: string; date?: string };
      committer?: { name?: string; date?: string };
    };
    files?: Array<{
      filename: string;
      status?: string;
      additions?: number;
      deletions?: number;
      patch?: string;
    }>;
  };
  const parentSha = data.parents?.[0]?.sha ?? null;
  const msg = data.commit?.message || "";
  const gitAuthor = data.commit?.author?.name || data.commit?.committer?.name || "dev";
  const parsed = parseCommitMessage(msg, gitAuthor);

  const entries: SemanticChangeEntry[] = [];
  const codeFiles: CodeFileDiffSummary[] = [];

  const touchedManaged: Array<{ fileKey: string; target: EditableFile }> = [];
  for (const f of data.files || []) {
    const managed = EDITABLE_BY_PATH[f.filename];
    if (managed) {
      touchedManaged.push(managed);
    } else {
      codeFiles.push({
        filename: f.filename,
        status: f.status || "modified",
        additions: f.additions || 0,
        deletions: f.deletions || 0,
        ...(f.patch ? { patchExcerpt: f.patch.slice(0, 1200) } : {}),
      });
    }
  }

  if (touchedManaged.length > 0) {
    const managedDiffs = await Promise.all(
      touchedManaged.map(async ({ fileKey, target }) => {
        const [beforeRes, afterRes] = await Promise.all([
          parentSha ? readRepoJsonAtRef(target.path, parentSha, env) : Promise.resolve({ data: {} }),
          readRepoJsonAtRef(target.path, data.sha, env),
        ]);
        if ("error" in beforeRes || "error" in afterRes) {
          return [] as SemanticChangeEntry[];
        }
        return diffManagedJsonFile(fileKey, target.label, beforeRes.data, afterRes.data);
      }),
    );
    for (const list of managedDiffs) {
      entries.push(...list);
    }
  }

  const out: CommitDiffResponse = {
    ok: true,
    sha: data.sha,
    shortSha: data.sha.slice(0, 8),
    parentSha,
    date: data.commit?.committer?.date || data.commit?.author?.date || "",
    author: parsed.author,
    message: msg.split(/\r?\n/)[0] || "(no message)",
    scope: parsed.scope,
    ...(parsed.revertedAuthor ? { revertedAuthor: parsed.revertedAuthor } : {}),
    ...(parsed.revertedSha ? { revertedSha: parsed.revertedSha } : {}),
    ...(data.html_url ? { htmlUrl: data.html_url } : {}),
    ...(entries.length === 0 && codeFiles.length === 0 ? { emptyCommit: true } : {}),
    entries,
    codeFiles,
  };

  if (cache) {
    try {
      await cache.put(
        cacheKeyUrl,
        new Response(JSON.stringify(out), {
          headers: {
            "Content-Type": "application/json",
            "Cache-Control": "public, max-age=31536000, immutable",
          },
        }),
      );
    } catch {
      // ignore cache write failures in tests
    }
  }
  return { status: 200, payload: out };
}

async function handleHistoryDiff(url: URL, env: Env): Promise<Response> {
  const sha = String(url.searchParams.get("sha") || "").trim();
  if (!SHA_RE.test(sha)) {
    return jsonNoStore({ ok: false, error: "invalid sha" }, 400, env);
  }
  const res = await computeCommitDiff(sha, env);
  return jsonNoStore(res.payload, res.status, env);
}

async function handleHistoryBatch(url: URL, env: Env): Promise<Response> {
  const rawShas = String(url.searchParams.get("shas") || "")
    .split(",")
    .map(x => x.trim())
    .filter(x => SHA_RE.test(x));
  const unique = [...new Set(rawShas)].slice(0, 15);
  if (unique.length === 0) {
    return jsonNoStore({ ok: true, diffs: {} }, 200, env);
  }
  const results = await Promise.all(
    unique.map(async sha => {
      const r = await computeCommitDiff(sha, env);
      return [sha, r.payload] as const;
    }),
  );
  const diffs: Record<string, unknown> = {};
  for (const [sha, payload] of results) {
    diffs[sha] = payload;
  }
  return jsonNoStore({ ok: true, diffs }, 200, env);
}

interface RevertBody {
  password?: string;
  author?: string;
  sha?: string;
  fileKey?: string;
  entityKey?: string;
  entityLabel?: string;
}

async function handleHistoryRevert(body: RevertBody, env: Env): Promise<Response> {
  if (!editorPasswordOk(env, body.password)) {
    return jsonNoStore({ ok: false, error: "unauthorized" }, 401, env);
  }
  const sha = String(body.sha || "").trim();
  const fileKey = String(body.fileKey || "").trim();
  if (!SHA_RE.test(sha)) {
    return jsonNoStore({ ok: false, error: "invalid sha" }, 400, env);
  }
  const target = EDITABLE_FILES[fileKey];
  if (!target) {
    return jsonNoStore({ ok: false, error: `unsupported revert file: ${fileKey}` }, 400, env);
  }
  const staffAuthor =
    typeof body.author === "string"
      ? body.author
          .slice(0, 40)
          .replace(/[^\w .-]/g, "")
          .trim()
      : "";

  // 1. Read commit metadata to locate parentSha & original author
  const commitRes = await fetch(`https://api.github.com/repos/${env.GITHUB_REPO}/commits/${encodeURIComponent(sha)}`, {
    headers: ghHeaders(env),
  });
  if (!commitRes.ok) {
    return jsonNoStore({ ok: false, error: `github commit read failed (${commitRes.status})` }, 502, env);
  }
  const commitMeta = (await commitRes.json()) as {
    sha: string;
    parents?: Array<{ sha: string }>;
    commit?: { message?: string; author?: { name?: string }; committer?: { name?: string } };
  };
  const parentSha = commitMeta.parents?.[0]?.sha;
  if (!parentSha) {
    return jsonNoStore({ ok: false, error: "cannot revert root commit (no parent)" }, 400, env);
  }
  const origParsed = parseCommitMessage(
    commitMeta.commit?.message || "",
    commitMeta.commit?.author?.name || commitMeta.commit?.committer?.name || "staff",
  );
  const origAuthor = origParsed.author || "staff";

  // 2. Read before (parentSha) and after (sha) snapshots of the file
  const [beforeSnap, afterSnap] = await Promise.all([
    readRepoJsonAtRef(target.path, parentSha, env),
    readRepoJsonAtRef(target.path, commitMeta.sha, env),
  ]);
  if ("error" in beforeSnap) {
    return jsonNoStore({ ok: false, error: `parent snapshot read failed: ${beforeSnap.error}` }, 502, env);
  }
  if ("error" in afterSnap) {
    return jsonNoStore({ ok: false, error: `commit snapshot read failed: ${afterSnap.error}` }, 502, env);
  }

  const entityKey = typeof body.entityKey === "string" && body.entityKey.trim() ? body.entityKey.trim() : undefined;
  const shortSha = commitMeta.sha.slice(0, 8);
  const labelPart = body.entityLabel
    ? `${target.label}: ${String(body.entityLabel)
        .slice(0, 48)
        .replace(/[^\w .:#()/-]/g, "")}`
    : target.label;
  const commitMsg = `editor: revert ${origAuthor}'s ${labelPart} (${shortSha})${staffAuthor ? ` (by ${staffAuthor})` : ""}`;

  // 3. Read current HEAD, surgically apply revert, validate, and PUT with 409 SHA retry!
  const apiBase = `https://api.github.com/repos/${env.GITHUB_REPO}/contents/${target.path}`;
  for (let attempt = 0; attempt < 3; attempt++) {
    const liveSnap = await readRepoJsonAtRef(target.path, env.GITHUB_BRANCH, env);
    if ("error" in liveSnap) {
      return jsonNoStore({ ok: false, error: `live file read failed: ${liveSnap.error}` }, 502, env);
    }
    const isTimeline = fileKey === TIMELINE_FILE_KEY;
    const reverted = (isTimeline ? computeTimelineRevertResult : computeSurgicalRevertResult)(
      liveSnap.data,
      beforeSnap.data,
      afterSnap.data,
      entityKey,
    );
    const { delta, restoredKeys } = reverted;
    let merged = reverted.merged;
    if (restoredKeys.length === 0) {
      return jsonNoStore({ ok: false, error: "nothing changed to revert for that entry" }, 400, env);
    }
    if (stableStringify(merged) === stableStringify(liveSnap.data)) {
      return jsonNoStore(
        {
          ok: true,
          noop: true,
          fileKey,
          entityKey: entityKey ?? null,
          restoredKeys,
          revertedAuthor: origAuthor,
          revertedSha: shortSha,
          message: "Already matches the pre-commit state.",
        },
        200,
        env,
      );
    }

    // Validate restored delta/file using the exact same gate as /save
    const valRes =
      fileKey === "custom-abilities"
        ? validateCustomAbilitiesDelta(delta, { allowMissingCustomReferences: true })
        : fileKey === "custom-encounters"
          ? validateCustomEncountersDelta(delta, liveSnap.data as CustomEncountersFile)
          : fileKey === "custom-trainers"
            ? target.validate(merged)
            : target.validate(delta);
    if (!valRes.ok) {
      return jsonNoStore({ ok: false, error: `revert blocked by validator: ${valRes.error}` }, 400, env);
    }

    if (isTimeline) {
      // Re-check collisions on the reverted file; a restored leaf can clash with companion edits that
      // stay live (same commit / batch, or later saves). Daily stamping applies to reverts too.
      const finalized = finalizeTimelineFile(liveSnap.data, merged, { author: staffAuthor, nowMs: Date.now() });
      if (!finalized.ok) {
        if (finalized.issues.length === 0) {
          return jsonNoStore({ ok: false, error: `revert blocked by validator: ${finalized.error}` }, 400, env);
        }
        const companions = timelineRevertCompanions(liveSnap.data, beforeSnap.data, afterSnap.data, restoredKeys);
        const batch = origParsed.targetLabel?.includes(" + ") ? origParsed.targetLabel : null;
        const hints = [
          companions.sameCommit.length > 0
            ? `${shortSha} also changed ${companions.sameCommit.join(", ")}; revert those hunks with it`
            : "",
          companions.later.length > 0 ? `later saves changed ${companions.later.join(", ")}` : "",
          batch ? `${shortSha} was a batch save (${batch})` : "",
        ].filter(Boolean);
        return jsonNoStore(
          {
            ok: false,
            error: `revert would break the timeline: ${finalized.error}${hints.length > 0 ? ` (${hints.join("; ")})` : ""}`,
            issues: finalized.issues,
            companions: { ...companions, batch },
          },
          409,
          env,
        );
      }
      merged = finalized.file;
    }
    const fileError = newFileError(fileKey, liveSnap.data, merged);
    if (fileError !== null) {
      return jsonNoStore({ ok: false, error: `revert blocked by validator: ${fileError}` }, 400, env);
    }

    const retireError = await retireDeletedIds(fileKey, liveSnap.data, merged, env);
    if (retireError) {
      return jsonNoStore({ ok: false, error: `could not record the deleted ids: ${retireError}` }, 502, env);
    }

    const serialized = `${JSON.stringify(sortKeysDeep(merged), null, 2)}\n`;
    const putRes = await fetch(apiBase, {
      method: "PUT",
      headers: { ...ghHeaders(env), "Content-Type": "application/json" },
      body: JSON.stringify({
        message: commitMsg,
        content: toBase64(serialized),
        branch: env.GITHUB_BRANCH,
        ...(liveSnap.sha ? { sha: liveSnap.sha } : {}),
      }),
    });
    if (putRes.ok) {
      const committed = (await putRes.json()) as { commit?: { sha?: string; html_url?: string } };
      return jsonNoStore(
        {
          ok: true,
          sha: committed.commit?.sha || "",
          shortSha: (committed.commit?.sha || "").slice(0, 8),
          htmlUrl: committed.commit?.html_url || "",
          fileKey,
          entityKey: entityKey ?? null,
          restoredKeys,
          revertedAuthor: origAuthor,
          revertedSha: shortSha,
          restoredData:
            entityKey && entityKey !== "__root__"
              ? ((isTimeline ? getAtPath(merged, entityKey.split(".")) : merged[entityKey]) ?? null)
              : merged,
          message: commitMsg,
        },
        200,
        env,
      );
    }
    if (putRes.status === 409 || putRes.status === 422) {
      continue; // teammate committed concurrently -> retry against fresh HEAD
    }
    return jsonNoStore({ ok: false, error: `github revert commit failed (${putRes.status})` }, 502, env);
  }
  return jsonNoStore({ ok: false, error: "concurrent edit conflict while reverting; please retry" }, 409, env);
}

/**
 * Highest id ever deleted per id-keyed file. Saves refer to moves and Pokemon by id, so the editor
 * allocates above these marks. Lives beside the data files because their maps hold entries only.
 */
const RETIRED_IDS_PATH = "src/data/elite-redux/er-retired-ids.json";
const ID_RANGES: Record<string, readonly [number, number]> = {
  "custom-mons": [60000, 69999],
  "custom-moves": [7000, 7999],
};

/**
 * Raise the mark for ids that `after` no longer holds. Runs BEFORE the deleting commit: a mark left
 * behind by a failed delete only skips an id. Returns an error message, or null.
 */
async function retireDeletedIds(
  fileKey: string,
  before: Record<string, unknown>,
  after: Record<string, unknown>,
  env: Env,
): Promise<string | null> {
  const range = ID_RANGES[fileKey];
  if (!range) {
    return null;
  }
  const idsOf = (map: Record<string, unknown>) =>
    Object.values(map).flatMap(entry =>
      isPlainObject(entry) && typeof entry.id === "number" && entry.id >= range[0] && entry.id <= range[1]
        ? [entry.id]
        : [],
    );
  const kept = new Set(idsOf(after));
  const removed = idsOf(before).filter(id => !kept.has(id));
  if (removed.length === 0) {
    return null;
  }
  const highest = Math.max(...removed);
  for (let attempt = 0; attempt < 3; attempt++) {
    const current = await readRepoJson(RETIRED_IDS_PATH, "retired ids", env);
    if ("error" in current) {
      return current.error;
    }
    if (Number(current.existing[fileKey]) >= highest) {
      return null;
    }
    const putRes = await fetch(`https://api.github.com/repos/${env.GITHUB_REPO}/contents/${RETIRED_IDS_PATH}`, {
      method: "PUT",
      headers: { ...ghHeaders(env), "Content-Type": "application/json" },
      body: JSON.stringify({
        message: "editor: retire deleted ids",
        content: toBase64(`${JSON.stringify(sortKeysDeep({ ...current.existing, [fileKey]: highest }), null, 2)}\n`),
        branch: env.GITHUB_BRANCH,
        ...(current.sha ? { sha: current.sha } : {}),
      }),
    });
    if (putRes.ok) {
      return null;
    }
    if (putRes.status !== 409 && putRes.status !== 422) {
      return `github commit failed: ${putRes.status}`;
    }
  }
  return "concurrent edit conflict; please retry";
}

/** Read a whitelisted repo file: its sha + parsed object map (or a fatal error). */
async function readRepoJson(
  path: string,
  label: string,
  env: Env,
): Promise<{ sha?: string; existing: Record<string, unknown> } | { error: string }> {
  const base = `https://api.github.com/repos/${env.GITHUB_REPO}/contents/${path}`;
  const getRes = await fetch(`${base}?ref=${encodeURIComponent(env.GITHUB_BRANCH)}`, { headers: ghHeaders(env) });
  if (getRes.ok) {
    const meta = (await getRes.json()) as { sha?: string; content?: string };
    if (meta.content) {
      try {
        const parsed = JSON.parse(fromBase64(meta.content)) as unknown;
        return {
          ...(meta.sha ? { sha: meta.sha } : {}),
          existing: isPlainObject(parsed) ? parsed : {},
        };
      } catch {
        return { error: `current ${label} file is not valid JSON` };
      }
    }
    return { ...(meta.sha ? { sha: meta.sha } : {}), existing: {} };
  }
  if (getRes.status === 404) {
    return { existing: {} };
  }
  return { error: `github read failed: ${getRes.status}` };
}

/**
 * MULTI-STAFF-SAFE save for er-custom-trainers.json: read the CURRENT file, merge
 * ONLY the posted trainers (unmentioned preserved; explicit `null` deletes),
 * SERVER-assign ids to new trainers, reject per-trainer stale-baseline conflicts,
 * and sha-conditionally commit with a bounded retry so a lost read/write race
 * never drops a merge. Returns `idRemap` + `conflicts` so the editor can adopt the
 * real ids and keep conflicted trainers dirty.
 */
async function handleSaveCustomTrainers(body: SaveBody, target: EditableFile, env: Env): Promise<Response> {
  const delta = body.delta as Record<string, unknown>;
  const baselines = isPlainObject(body.baselines) ? (body.baselines as Record<string, string>) : undefined;
  const path = target.path;
  const author = typeof body.author === "string" ? body.author.slice(0, 40).replace(/[^\w .-]/g, "") : "";
  const apiBase = `https://api.github.com/repos/${env.GITHUB_REPO}/contents/${path}`;

  let committedSha: string | undefined;
  let committedUrl: string | undefined;
  const result = await commitCustomTrainersWithRetry({
    read: () => readRepoJson(path, target.label, env),
    merge: existing => mergeCustomTrainersDelta(existing, delta, baselines),
    // Validate the entire post-merge file, not only the submitted delta. This
    // prevents an older invalid baseline entry from surviving another editor
    // commit and then disappearing from the runtime/dev-scenario catalog.
    validate: merged => {
      const fullCatalog = target.validate(merged);
      return fullCatalog.ok ? null : `merged custom trainer catalog is invalid: ${fullCatalog.error}`;
    },
    serialize: merged => `${JSON.stringify(sortKeysDeep(merged), null, 2)}\n`,
    isUnchanged: (merged, existing) => stableStringify(merged) === stableStringify(existing),
    write: async (content, sha) => {
      const putRes = await fetch(apiBase, {
        method: "PUT",
        headers: { ...ghHeaders(env), "Content-Type": "application/json" },
        body: JSON.stringify({
          message: `editor: update ${target.label}${author ? ` (by ${author})` : ""}`,
          content: toBase64(content),
          branch: env.GITHUB_BRANCH,
          ...(sha ? { sha } : {}),
        }),
      });
      if (putRes.ok) {
        const committed = (await putRes.json()) as { commit?: { sha?: string; html_url?: string } };
        committedSha = committed.commit?.sha;
        committedUrl = committed.commit?.html_url;
        return { ok: true };
      }
      // 409 = the file sha we PUT is stale (a teammate committed first): retry the
      // read-merge-write loop against the fresh file. 422 can also signal a sha race.
      const conflict = putRes.status === 409 || putRes.status === 422;
      return { ok: false, conflict, error: `github commit failed: ${putRes.status} ${await putRes.text()}` };
    },
  });

  if (!result.ok) {
    return json({ ok: false, error: result.error }, 502, env);
  }

  // Optionally kick off the rebuild+deploy so the edit goes live.
  let deployed = false;
  let deployError: string | undefined;
  if (body.deploy && result.committed) {
    const dep = await triggerDeploy(env);
    deployed = dep.ok;
    if (!dep.ok) {
      deployError = dep.error;
    }
  }
  return json(
    {
      ok: true,
      commit: committedSha,
      url: committedUrl,
      committed: result.committed,
      idRemap: result.idRemap,
      keyRemap: result.keyRemap,
      conflicts: result.conflicts as CustomTrainerConflict[],
      deployed,
      deployError,
    },
    200,
    env,
  );
}

/** Merge-commit a validated delta into a whitelisted file, optionally deploy. */
async function handleSave(body: SaveBody, env: Env): Promise<Response> {
  if (!editorPasswordOk(env, body.password)) {
    return json({ ok: false, error: "unauthorized" }, 401, env);
  }
  const target = body.file === undefined ? undefined : EDITABLE_FILES[body.file];
  if (target === undefined) {
    return json({ ok: false, error: `unknown file (allowed: ${Object.keys(EDITABLE_FILES).join(", ")})` }, 400, env);
  }
  if (!isPlainObject(body.delta) || Object.keys(body.delta).length === 0) {
    return json({ ok: false, error: "delta must be a non-empty object" }, 400, env);
  }
  // Load live custom conditions so Ability / Item / Move / Condition V2 rules referencing custom
  // weathers, terrains, statuses, or hazards ALWAYS pass worker validation without redeploying!
  const needsLiveConditionsVocab = body.file === "custom-abilities" || body.file === "custom-conditions";
  const liveConditionsCatalog = needsLiveConditionsVocab ? await loadLiveCustomConditions(env) : {};
  const liveVocab = needsLiveConditionsVocab
    ? augmentVocabularyWithCustomConditions(BUNDLED_VOCABULARY, liveConditionsCatalog)
    : BUNDLED_VOCABULARY;

  const validated =
    body.file === "custom-abilities"
      ? validateCustomAbilitiesDelta(body.delta, { allowMissingCustomReferences: true, vocabulary: liveVocab })
      : body.file === "custom-conditions"
        ? validateCustomConditionsDelta(body.delta, liveConditionsCatalog, liveVocab)
        : target.validate(body.delta);
  if (!validated.ok) {
    return json({ ok: false, error: validated.error }, 400, env);
  }

  // Custom trainers take the multi-staff-safe path (server-assigned ids +
  // per-trainer conflict guard + sha-retry). Every other file uses deep-merge.
  if (body.file === "custom-trainers") {
    return handleSaveCustomTrainers(body, target, env);
  }

  // Read the current file so we MERGE the posted delta into it (the editor
  // only sends changed keys — untouched keys must be preserved, and
  // concurrent editors must not clobber each other).
  const base = `https://api.github.com/repos/${env.GITHUB_REPO}/contents/${target.path}`;
  const getRes = await fetch(`${base}?ref=${encodeURIComponent(env.GITHUB_BRANCH)}`, { headers: ghHeaders(env) });
  let sha: string | undefined;
  let existing: Record<string, unknown> = {};
  if (getRes.ok) {
    const meta = (await getRes.json()) as { sha?: string; content?: string };
    sha = meta.sha;
    if (meta.content) {
      try {
        const parsed = JSON.parse(fromBase64(meta.content)) as unknown;
        if (isPlainObject(parsed)) {
          existing = parsed;
        }
      } catch {
        return json({ ok: false, error: `current ${target.label} file is not valid JSON` }, 502, env);
      }
    }
  } else if (getRes.status !== 404) {
    return json({ ok: false, error: `github read failed: ${getRes.status}` }, 502, env);
  }

  let effectiveDelta = body.delta;
  let itemIconsAssetsCommit: string | undefined;
  if (body.file === "custom-items" && isPlainObject(body.delta)) {
    const sanitizedDelta = sanitizeCustomItemsDelta(body.delta);
    const offloaded = await offloadCustomItemIconsToAssets(sanitizedDelta, body.author, env);
    if (!offloaded.ok) {
      return json({ ok: false, error: offloaded.error }, 502, env);
    }
    effectiveDelta = offloaded.delta;
    itemIconsAssetsCommit = offloaded.assetsCommit;
  } else if (body.file === "custom-encounters" && isPlainObject(body.delta)) {
    const mergedCheck = validateCustomEncountersDelta(body.delta, existing as CustomEncountersFile);
    if (!mergedCheck.ok) {
      return json({ ok: false, error: mergedCheck.error }, 400, env);
    }
    const offloaded = await offloadCustomEncounterSpritesToAssets(body.delta, body.author, env);
    if (!offloaded.ok) {
      return json({ ok: false, error: offloaded.error }, 502, env);
    }
    effectiveDelta = offloaded.delta;
    itemIconsAssetsCommit = offloaded.assetsCommit;
  } else if (body.file === "custom-conditions" && isPlainObject(body.delta)) {
    const mergedConditionsVocab = augmentVocabularyWithCustomConditions(
      BUNDLED_VOCABULARY,
      deepMerge(existing, body.delta) as CustomConditionCatalog,
    );
    const mergedCheck = validateCustomConditionsDelta(
      body.delta,
      existing as CustomConditionCatalog,
      mergedConditionsVocab,
    );
    if (!mergedCheck.ok) {
      return json({ ok: false, error: mergedCheck.error }, 400, env);
    }
    const offloaded = await offloadCustomConditionAssetsToAssets(body.delta, body.author, env);
    if (!offloaded.ok) {
      return json({ ok: false, error: offloaded.error }, 502, env);
    }
    effectiveDelta = offloaded.delta;
    itemIconsAssetsCommit = offloaded.assetsCommit;
  }

  const author = typeof body.author === "string" ? body.author.slice(0, 40).replace(/[^\w .-]/g, "") : "";
  let merged = sortKeysDeep(mergeFile(body.file as string, existing, effectiveDelta)) as Record<string, unknown>;
  let unchanged = stableStringify(merged) === stableStringify(existing);
  const fileError = newFileError(body.file as string, existing, merged);
  if (fileError !== null) {
    return json({ ok: false, error: fileError }, 400, env);
  }
  if (body.file === "custom-abilities") {
    const mergedValidation = validateCustomAbilitiesDelta(merged, { vocabulary: liveVocab });
    if (!mergedValidation.ok) {
      return json({ ok: false, error: mergedValidation.error }, 400, env);
    }
  } else if (body.file === TIMELINE_FILE_KEY) {
    // Re-check the WHOLE merged timeline: a delta-only edit (e.g. a gym interval) can collide with
    // ghosts/rivals it never mentioned. Then stamp the worker-managed meta (Daily guard, author).
    const finalized = finalizeTimelineFile(existing, merged, { author, nowMs: Date.now() });
    if (!finalized.ok) {
      return json({ ok: false, error: finalized.error, issues: finalized.issues }, 400, env);
    }
    merged = finalized.file;
    unchanged = finalized.unchanged;
  }
  if (unchanged) {
    let deployed = false;
    let deployError: string | undefined;
    if (body.deploy) {
      const dep = await triggerDeploy(env);
      deployed = dep.ok;
      if (!dep.ok) {
        deployError = dep.error;
      }
    }
    return json({ ok: true, noop: true, sha: "", deployed, ...(deployError ? { deployError } : {}) }, 200, env);
  }
  const content = `${JSON.stringify(merged, null, 2)}\n`;
  const retireError = await retireDeletedIds(body.file!, existing, merged, env);
  if (retireError) {
    return json({ ok: false, error: `could not record the deleted ids: ${retireError}` }, 502, env);
  }

  const putRes = await fetch(base, {
    method: "PUT",
    headers: { ...ghHeaders(env), "Content-Type": "application/json" },
    body: JSON.stringify({
      message: `editor: update ${target.label}${author ? ` (by ${author})` : ""}`,
      content: toBase64(content),
      branch: env.GITHUB_BRANCH,
      ...(sha ? { sha } : {}),
    }),
  });
  if (!putRes.ok) {
    return json({ ok: false, error: `github commit failed: ${putRes.status} ${await putRes.text()}` }, 502, env);
  }
  const committed = (await putRes.json()) as { commit?: { sha?: string; html_url?: string } };

  // Optionally kick off the rebuild+deploy so the edit goes live.
  let deployed = false;
  let deployError: string | undefined;
  if (body.deploy) {
    const dep = await triggerDeploy(env);
    deployed = dep.ok;
    if (!dep.ok) {
      deployError = dep.error;
    }
  }
  return json(
    {
      ok: true,
      commit: committed.commit?.sha,
      url: committed.commit?.html_url,
      ...(itemIconsAssetsCommit ? { assetsCommit: itemIconsAssetsCommit } : {}),
      deployed,
      deployError,
    },
    200,
    env,
  );
}

/** The only files /save-batch accepts, in the canonical commit/fallback order. */
const BATCH_FILE_KEYS: readonly string[] = [
  TIMELINE_FILE_KEY,
  "balance-tuning",
  "trainer-tuning",
  "custom-trainers-config",
];

interface SaveBatchBody {
  password?: string;
  author?: string;
  files?: unknown;
  deploy?: boolean;
  note?: string;
}

/**
 * Atomic multi-file save for the Timeline Studio (overrides + balance / trainer frequency / custom-trainer
 * window edits): validate every delta and the merged timeline collisions BEFORE writing, then land ONE commit
 * through the Git Data API (ref → base tree → blobs → tree → commit → fast-forward ref), retrying the whole
 * read-merge-commit sequence on a ref race.
 */
async function handleSaveBatch(body: SaveBatchBody, env: Env): Promise<Response> {
  if (!editorPasswordOk(env, body.password)) {
    return json({ ok: false, error: "unauthorized" }, 401, env);
  }
  if (!isPlainObject(body.files) || Object.keys(body.files).length === 0) {
    return json({ ok: false, error: "files must be a non-empty object of { fileKey: delta }" }, 400, env);
  }
  const files = body.files;
  for (const [fileKey, delta] of Object.entries(files)) {
    const target = BATCH_FILE_KEYS.includes(fileKey) ? EDITABLE_FILES[fileKey] : undefined;
    if (!target) {
      return json(
        { ok: false, error: `file not allowed in a batch: ${fileKey} (allowed: ${BATCH_FILE_KEYS.join(", ")})` },
        400,
        env,
      );
    }
    if (!isPlainObject(delta) || Object.keys(delta).length === 0) {
      return json({ ok: false, error: `${fileKey}: delta must be a non-empty object`, file: fileKey }, 400, env);
    }
    const validated = target.validate(delta);
    if (!validated.ok) {
      return json({ ok: false, error: `${target.label}: ${validated.error}`, file: fileKey }, 400, env);
    }
  }
  const keys = BATCH_FILE_KEYS.filter(k => k in files);
  const author = typeof body.author === "string" ? body.author.slice(0, 40).replace(/[^\w .-]/g, "") : "";
  const note = typeof body.note === "string" ? body.note.replace(/\s+/g, " ").trim().slice(0, 300) : "";
  const message = `editor: update ${keys.map(k => EDITABLE_FILES[k].label).join(" + ")}${author ? ` (by ${author})` : ""}${note ? `\n\n${note}` : ""}`;

  const api = `https://api.github.com/repos/${env.GITHUB_REPO}`;
  const headers = { ...ghHeaders(env), "Content-Type": "application/json" };
  const ghJson = async <T>(
    url: string,
    init?: RequestInit,
  ): Promise<{ ok: true; data: T } | { ok: false; status: number }> => {
    const res = await fetch(url, init ?? { headers: ghHeaders(env) });
    return res.ok ? { ok: true, data: (await res.json()) as T } : { ok: false, status: res.status };
  };

  for (let attempt = 0; attempt < 3; attempt++) {
    const ref = await ghJson<{ object: { sha: string } }>(`${api}/git/ref/heads/${env.GITHUB_BRANCH}`);
    if (!ref.ok) {
      return json({ ok: false, error: `github ref read failed: ${ref.status}` }, 502, env);
    }
    const headSha = ref.data.object.sha;
    const headCommit = await ghJson<{ tree: { sha: string } }>(`${api}/git/commits/${headSha}`);
    if (!headCommit.ok) {
      return json({ ok: false, error: `github commit read failed: ${headCommit.status}` }, 502, env);
    }

    // Merge every delta against the files AT the base commit, and run every gate before any write.
    const changed: Array<{ fileKey: string; content: string }> = [];
    for (const fileKey of keys) {
      const target = EDITABLE_FILES[fileKey];
      const current = await readRepoJsonAtRef(target.path, headSha, env);
      if ("error" in current) {
        return json({ ok: false, error: `${target.label}: ${current.error}`, file: fileKey }, 502, env);
      }
      let merged = sortKeysDeep(deepMerge(current.data, files[fileKey] as Record<string, unknown>)) as Record<
        string,
        unknown
      >;
      let unchanged = stableStringify(merged) === stableStringify(current.data);
      if (fileKey === TIMELINE_FILE_KEY) {
        const finalized = finalizeTimelineFile(current.data, merged, {
          author,
          ...(note ? { note } : {}),
          nowMs: Date.now(),
        });
        if (!finalized.ok) {
          return json({ ok: false, error: finalized.error, file: fileKey, issues: finalized.issues }, 400, env);
        }
        merged = finalized.file;
        unchanged = finalized.unchanged;
      }
      if (!unchanged) {
        changed.push({ fileKey, content: `${JSON.stringify(merged, null, 2)}\n` });
      }
    }

    if (changed.length === 0) {
      let deployed = false;
      let deployError: string | undefined;
      if (body.deploy) {
        const dep = await triggerDeploy(env);
        deployed = dep.ok;
        if (!dep.ok) {
          deployError = dep.error;
        }
      }
      return json(
        { ok: true, noop: true, sha: "", files: [], deployed, ...(deployError ? { deployError } : {}) },
        200,
        env,
      );
    }

    const tree: Array<{ path: string; mode: string; type: string; sha: string }> = [];
    for (const { fileKey, content } of changed) {
      const blob = await ghJson<{ sha: string }>(`${api}/git/blobs`, {
        method: "POST",
        headers,
        body: JSON.stringify({ content, encoding: "utf-8" }),
      });
      if (!blob.ok) {
        return json({ ok: false, error: `github blob create failed for ${fileKey}: ${blob.status}` }, 502, env);
      }
      tree.push({ path: EDITABLE_FILES[fileKey].path, mode: "100644", type: "blob", sha: blob.data.sha });
    }
    const nextTree = await ghJson<{ sha: string }>(`${api}/git/trees`, {
      method: "POST",
      headers,
      body: JSON.stringify({ base_tree: headCommit.data.tree.sha, tree }),
    });
    if (!nextTree.ok) {
      return json({ ok: false, error: `github tree create failed: ${nextTree.status}` }, 502, env);
    }
    const nextCommit = await ghJson<{ sha: string; html_url?: string }>(`${api}/git/commits`, {
      method: "POST",
      headers,
      body: JSON.stringify({ message, tree: nextTree.data.sha, parents: [headSha] }),
    });
    if (!nextCommit.ok) {
      return json({ ok: false, error: `github commit create failed: ${nextCommit.status}` }, 502, env);
    }
    const updateRes = await fetch(`${api}/git/refs/heads/${env.GITHUB_BRANCH}`, {
      method: "PATCH",
      headers,
      body: JSON.stringify({ sha: nextCommit.data.sha, force: false }),
    });
    if (updateRes.status === 409 || updateRes.status === 422) {
      continue; // the branch moved under us (not a fast-forward) -> redo against the fresh head
    }
    if (!updateRes.ok) {
      return json(
        { ok: false, error: `github ref update failed: ${updateRes.status} ${await updateRes.text()}` },
        502,
        env,
      );
    }

    let deployed = false;
    let deployError: string | undefined;
    if (body.deploy) {
      const dep = await triggerDeploy(env);
      deployed = dep.ok;
      if (!dep.ok) {
        deployError = dep.error;
      }
    }
    return json(
      {
        ok: true,
        commit: nextCommit.data.sha,
        url: nextCommit.data.html_url,
        files: changed.map(c => c.fileKey),
        deployed,
        deployError,
      },
      200,
      env,
    );
  }
  return json({ ok: false, error: "concurrent edit conflict while saving the batch; please retry" }, 409, env);
}

// --- Remote dev-log sink (staging test suite → the repo's dev-logs branch) ----
// The in-game Send Logs button posts the FULL capture here from wherever the
// tester is playing; each log is committed as a file on the `dev-logs` branch
// (NEVER the code branch - no CI, no noise). The maintainer syncs them locally
// with scripts/pull-dev-logs.mjs. Unauthenticated by design (testers have no
// password) but size-capped and path-fixed, so the worst case is log spam on
// an orphan QA branch.

const DEVLOG_BRANCH = "dev-logs";
const DEVLOG_MAX_BYTES = 300_000;

interface DevLogBody {
  by?: string;
  scenario?: string;
  comment?: string;
  report?: string;
}

const devlogSlug = (s: string): string =>
  s
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "")
    .slice(0, 40) || "no-scenario";

/** Ensure the dev-logs branch exists (create from the code branch head once). */
async function ensureDevLogBranch(env: Env): Promise<string | null> {
  const api = `https://api.github.com/repos/${env.GITHUB_REPO}`;
  const refRes = await fetch(`${api}/git/ref/heads/${DEVLOG_BRANCH}`, { headers: ghHeaders(env) });
  if (refRes.ok) {
    return null; // exists
  }
  const baseRes = await fetch(`${api}/git/ref/heads/${env.GITHUB_BRANCH}`, { headers: ghHeaders(env) });
  if (!baseRes.ok) {
    return `base branch read failed: ${baseRes.status}`;
  }
  const base = (await baseRes.json()) as { object: { sha: string } };
  const createRes = await fetch(`${api}/git/refs`, {
    method: "POST",
    headers: { ...ghHeaders(env), "Content-Type": "application/json" },
    body: JSON.stringify({ ref: `refs/heads/${DEVLOG_BRANCH}`, sha: base.object.sha }),
  });
  // 422 = lost a creation race - that's fine, the branch exists now.
  if (!createRes.ok && createRes.status !== 422) {
    return `branch create failed: ${createRes.status}`;
  }
  return null;
}

/** Commit one Send Logs capture onto the dev-logs branch. */
async function handleDevLog(body: DevLogBody, env: Env): Promise<Response> {
  const report = typeof body.report === "string" ? body.report : "";
  if (report.trim().length === 0) {
    return json({ ok: false, error: "empty report" }, 400, env);
  }
  if (report.length > DEVLOG_MAX_BYTES) {
    return json({ ok: false, error: "report too large" }, 413, env);
  }
  const branchError = await ensureDevLogBranch(env);
  if (branchError !== null) {
    return json({ ok: false, error: branchError }, 502, env);
  }
  const by = devlogSlug(typeof body.by === "string" && body.by ? body.by : "anon");
  const scenario = devlogSlug(typeof body.scenario === "string" && body.scenario ? body.scenario : "no-scenario");
  const now = new Date();
  const day = now.toISOString().slice(0, 10);
  const stamp = now.toISOString().replace(/[:.]/g, "-");
  const path = `remote/${day}/${stamp}__${scenario}__${by}.log`;
  const putRes = await fetch(`https://api.github.com/repos/${env.GITHUB_REPO}/contents/${path}`, {
    method: "PUT",
    headers: { ...ghHeaders(env), "Content-Type": "application/json" },
    body: JSON.stringify({
      message: `devlog: ${scenario} (by ${by})`,
      content: toBase64(report),
      branch: DEVLOG_BRANCH,
    }),
  });
  if (!putRes.ok) {
    return json({ ok: false, error: `log commit failed: ${putRes.status}` }, 502, env);
  }
  return json({ ok: true, path }, 200, env);
}

const ASSET_FILE_RE = /^(front|back|shiny|shiny-back|shiny-2|shiny-back-2|shiny-3|shiny-back-3|icon)\.(png|json)$/;

interface UploadAssetsBody {
  password?: string;
  slug?: string;
  files?: { name?: string; contentBase64?: string }[];
  author?: string;
}

/**
 * Commit a custom mon's sprite files to the ASSETS repo
 * (images/pokemon/elite-redux/<slug>/...) as ONE commit via the Git Data API.
 * Only the fixed sprite filenames are accepted. Requires the PAT to cover the
 * assets repo (Contents read+write) — without it GitHub answers 404.
 */
async function handleUploadAssets(body: UploadAssetsBody, env: Env): Promise<Response> {
  if (!editorPasswordOk(env, body.password)) {
    return json({ ok: false, error: "unauthorized" }, 401, env);
  }
  const slug = body.slug ?? "";
  if (!/^[a-z0-9-]{2,40}$/.test(slug)) {
    return json({ ok: false, error: "bad slug" }, 400, env);
  }
  const files = body.files ?? [];
  if (!Array.isArray(files) || files.length === 0 || files.length > 24) {
    return json({ ok: false, error: "1-24 files required" }, 400, env);
  }
  for (const file of files) {
    if (typeof file.name !== "string" || !ASSET_FILE_RE.test(file.name)) {
      return json({ ok: false, error: `bad file name: ${String(file.name)}` }, 400, env);
    }
    if (
      typeof file.contentBase64 !== "string"
      || file.contentBase64.length === 0
      || file.contentBase64.length > 2_000_000
    ) {
      return json({ ok: false, error: `${file.name}: content missing or over ~1.5MB` }, 400, env);
    }
  }

  const repo = env.ASSETS_REPO || "Heraklines/er-assets";
  const branch = env.ASSETS_BRANCH || "main";
  const api = `https://api.github.com/repos/${repo}`;
  const headers = { ...ghHeaders(env), "Content-Type": "application/json" };

  // Current branch head + its tree.
  const refRes = await fetch(`${api}/git/ref/heads/${branch}`, { headers: ghHeaders(env) });
  if (!refRes.ok) {
    return json(
      { ok: false, error: `assets repo read failed: ${refRes.status} (does the PAT cover ${repo}?)` },
      502,
      env,
    );
  }
  const ref = (await refRes.json()) as { object: { sha: string } };
  const headSha = ref.object.sha;
  const commitRes = await fetch(`${api}/git/commits/${headSha}`, { headers: ghHeaders(env) });
  if (!commitRes.ok) {
    return json({ ok: false, error: `assets commit read failed: ${commitRes.status}` }, 502, env);
  }
  const headCommit = (await commitRes.json()) as { tree: { sha: string } };

  // One blob per file, then one tree, one commit, one ref update.
  const treeEntries: { path: string; mode: string; type: string; sha: string }[] = [];
  for (const file of files) {
    const blobRes = await fetch(`${api}/git/blobs`, {
      method: "POST",
      headers,
      body: JSON.stringify({ content: file.contentBase64, encoding: "base64" }),
    });
    if (!blobRes.ok) {
      return json({ ok: false, error: `blob create failed for ${file.name}: ${blobRes.status}` }, 502, env);
    }
    const blob = (await blobRes.json()) as { sha: string };
    treeEntries.push({
      path: `images/pokemon/elite-redux/${slug}/${file.name}`,
      mode: "100644",
      type: "blob",
      sha: blob.sha,
    });
  }
  const treeRes = await fetch(`${api}/git/trees`, {
    method: "POST",
    headers,
    body: JSON.stringify({ base_tree: headCommit.tree.sha, tree: treeEntries }),
  });
  if (!treeRes.ok) {
    return json({ ok: false, error: `tree create failed: ${treeRes.status}` }, 502, env);
  }
  const tree = (await treeRes.json()) as { sha: string };
  const author = typeof body.author === "string" ? body.author.slice(0, 40).replace(/[^\w .-]/g, "") : "";
  const newCommitRes = await fetch(`${api}/git/commits`, {
    method: "POST",
    headers,
    body: JSON.stringify({
      message: `editor: sprites for ${slug}${author ? ` (by ${author})` : ""}`,
      tree: tree.sha,
      parents: [headSha],
    }),
  });
  if (!newCommitRes.ok) {
    return json({ ok: false, error: `commit create failed: ${newCommitRes.status}` }, 502, env);
  }
  const newCommit = (await newCommitRes.json()) as { sha: string };
  const updateRes = await fetch(`${api}/git/refs/heads/${branch}`, {
    method: "PATCH",
    headers,
    body: JSON.stringify({ sha: newCommit.sha, force: false }),
  });
  if (!updateRes.ok) {
    return json({ ok: false, error: `ref update failed: ${updateRes.status}` }, 502, env);
  }
  return json({ ok: true, commit: newCommit.sha, files: files.length }, 200, env);
}

interface TrainerSpriteUploadBody {
  password?: string;
  key?: string;
  label?: string;
  genders?: boolean;
  kind?: string;
  tags?: string[];
  author?: string;
  license?: string;
  sourceUrl?: string;
  rightsConfirmed?: boolean;
  deployStaging?: boolean;
  files?: { variant?: "single" | "m" | "f"; pngBase64?: string; atlas?: unknown }[];
}

async function commitAssetTree(
  env: Env,
  entries: readonly { path: string; contentBase64: string }[],
  message: string,
): Promise<{ ok: true; commit: string } | { ok: false; error: string }> {
  const repo = env.ASSETS_REPO || "Heraklines/er-assets";
  const branch = env.ASSETS_BRANCH || "main";
  const api = `https://api.github.com/repos/${repo}`;
  const headers = { ...ghHeaders(env), "Content-Type": "application/json" };
  const refRes = await fetch(`${api}/git/ref/heads/${branch}`, { headers: ghHeaders(env) });
  if (!refRes.ok) {
    return { ok: false, error: `assets repo read failed: ${refRes.status} (does the PAT cover ${repo}?)` };
  }
  const headSha = ((await refRes.json()) as { object: { sha: string } }).object.sha;
  const commitRes = await fetch(`${api}/git/commits/${headSha}`, { headers: ghHeaders(env) });
  if (!commitRes.ok) {
    return { ok: false, error: `assets commit read failed: ${commitRes.status}` };
  }
  const baseTree = ((await commitRes.json()) as { tree: { sha: string } }).tree.sha;
  const tree: { path: string; mode: string; type: string; sha: string }[] = [];
  for (const entry of entries) {
    const blobRes = await fetch(`${api}/git/blobs`, {
      method: "POST",
      headers,
      body: JSON.stringify({ content: entry.contentBase64, encoding: "base64" }),
    });
    if (!blobRes.ok) {
      return { ok: false, error: `blob create failed for ${entry.path}: ${blobRes.status}` };
    }
    tree.push({
      path: entry.path,
      mode: "100644",
      type: "blob",
      sha: ((await blobRes.json()) as { sha: string }).sha,
    });
  }
  const treeRes = await fetch(`${api}/git/trees`, {
    method: "POST",
    headers,
    body: JSON.stringify({ base_tree: baseTree, tree }),
  });
  if (!treeRes.ok) {
    return { ok: false, error: `assets tree create failed: ${treeRes.status}` };
  }
  const treeSha = ((await treeRes.json()) as { sha: string }).sha;
  const nextCommitRes = await fetch(`${api}/git/commits`, {
    method: "POST",
    headers,
    body: JSON.stringify({ message, tree: treeSha, parents: [headSha] }),
  });
  if (!nextCommitRes.ok) {
    return { ok: false, error: `assets commit create failed: ${nextCommitRes.status}` };
  }
  const nextSha = ((await nextCommitRes.json()) as { sha: string }).sha;
  const updateRes = await fetch(`${api}/git/refs/heads/${branch}`, {
    method: "PATCH",
    headers,
    body: JSON.stringify({ sha: nextSha, force: false }),
  });
  return updateRes.ok
    ? { ok: true, commit: nextSha }
    : { ok: false, error: `assets ref update failed: ${updateRes.status}` };
}

function decodeBase64Utf8(value: string): string {
  const binary = atob(value.replace(/\s/g, ""));
  return new TextDecoder().decode(Uint8Array.from(binary, char => char.charCodeAt(0)));
}

async function updateTrainerSpriteCatalog(
  body: TrainerSpriteUploadBody,
  env: Env,
): Promise<{ ok: true; commit: string } | { ok: false; error: string }> {
  const path = "src/data/elite-redux/er-custom-trainer-sprites.json";
  const api = `https://api.github.com/repos/${env.GITHUB_REPO}/contents/${path}`;
  for (let attempt = 0; attempt < 3; attempt++) {
    const readRes = await fetch(`${api}?ref=${encodeURIComponent(env.GITHUB_BRANCH)}`, { headers: ghHeaders(env) });
    if (!readRes.ok) {
      return { ok: false, error: `sprite catalog read failed: ${readRes.status}` };
    }
    const live = (await readRes.json()) as { sha: string; content: string };
    let catalog: Record<string, unknown>;
    try {
      catalog = JSON.parse(decodeBase64Utf8(live.content)) as Record<string, unknown>;
    } catch {
      return { ok: false, error: "sprite catalog contains invalid JSON" };
    }
    const key = body.key as string;
    catalog[key] = trainerSpriteCatalogEntry(body);
    const putRes = await fetch(api, {
      method: "PUT",
      headers: { ...ghHeaders(env), "Content-Type": "application/json" },
      body: JSON.stringify({
        message: `editor: trainer sprite ${key}`,
        content: toBase64(`${JSON.stringify(sortKeysDeep(catalog), null, 2)}\n`),
        sha: live.sha,
        branch: env.GITHUB_BRANCH,
      }),
    });
    if (putRes.ok) {
      return { ok: true, commit: ((await putRes.json()) as { commit: { sha: string } }).commit.sha };
    }
    if (putRes.status !== 409) {
      return { ok: false, error: `sprite catalog update failed: ${putRes.status} ${await putRes.text()}` };
    }
  }
  return { ok: false, error: "sprite catalog changed repeatedly; retry the upload" };
}

function trainerSpriteCatalogEntry(body: TrainerSpriteUploadBody) {
  const key = body.key as string;
  return {
    label: (body.label as string).trim(),
    spriteKey: key,
    genders: body.genders === true,
    kind: (body.kind || "other").trim(),
    tags: body.tags || [],
    author: (body.author || "").trim(),
    license: body.license,
    sourceUrl: (body.sourceUrl || "").trim(),
  };
}

async function handleTrainerSpriteUpload(body: TrainerSpriteUploadBody, env: Env): Promise<Response> {
  if (!editorPasswordOk(env, body.password)) {
    return json({ ok: false, error: "unauthorized" }, 401, env);
  }
  const key = body.key || "";
  const label = body.label || "";
  const license = body.license || "unknown";
  if (!/^[a-z0-9_]{2,64}$/.test(key) || label.trim().length === 0 || label.length > 80) {
    return json({ ok: false, error: "key or label is invalid" }, 400, env);
  }
  if (!new Set(["original", "cc0", "cc-by", "permission", "unknown"]).has(license)) {
    return json({ ok: false, error: "unknown license value" }, 400, env);
  }
  if (body.rightsConfirmed !== true) {
    return json({ ok: false, error: "rights confirmation is required" }, 400, env);
  }
  if (
    !Array.isArray(body.tags)
    || body.tags.length > 12
    || body.tags.some(tag => typeof tag !== "string" || tag.trim().length === 0 || tag.length > 32)
    || (body.author !== undefined && (typeof body.author !== "string" || body.author.length > 80))
    || (body.kind !== undefined && (typeof body.kind !== "string" || !/^[a-z0-9_-]{1,40}$/.test(body.kind)))
  ) {
    return json({ ok: false, error: "sprite metadata is invalid" }, 400, env);
  }
  if (body.sourceUrl && (body.sourceUrl.length > 500 || !/^https?:\/\//i.test(body.sourceUrl))) {
    return json({ ok: false, error: "source URL is invalid" }, 400, env);
  }
  const files = body.files || [];
  const expected = body.genders ? new Set(["m", "f"]) : new Set(["single"]);
  if (files.length !== expected.size || files.some(file => !file.variant || !expected.delete(file.variant))) {
    return json(
      { ok: false, error: body.genders ? "male and female files are required" : "one sprite file is required" },
      400,
      env,
    );
  }
  const assetEntries: { path: string; contentBase64: string }[] = [];
  for (const file of files) {
    if (
      typeof file.pngBase64 !== "string"
      || file.pngBase64.length < 12
      || file.pngBase64.length > 4_000_000
      || !file.pngBase64.replace(/^data:image\/png;base64,/, "").startsWith("iVBORw0KGgo")
    ) {
      return json({ ok: false, error: `${file.variant}: PNG is missing or too large` }, 400, env);
    }
    if (!isPlainObject(file.atlas) || !isPlainObject(file.atlas.frames)) {
      return json({ ok: false, error: `${file.variant}: atlas JSON is invalid` }, 400, env);
    }
    const suffix = file.variant === "single" ? "" : `_${file.variant}`;
    const base = `images/trainer/${key}${suffix}`;
    assetEntries.push({ path: `${base}.png`, contentBase64: file.pngBase64.replace(/^data:image\/png;base64,/, "") });
    assetEntries.push({ path: `${base}.json`, contentBase64: toBase64(`${JSON.stringify(file.atlas, null, 2)}\n`) });
  }
  body.license = license;
  const assets = await commitAssetTree(env, assetEntries, `editor: trainer sprite ${key}`);
  if (!assets.ok) {
    return json({ ok: false, error: assets.error }, 502, env);
  }
  const catalog = await updateTrainerSpriteCatalog(body, env);
  if (!catalog.ok) {
    return json({ ok: false, error: catalog.error, assetsCommitted: true, assetsCommit: assets.commit }, 502, env);
  }
  if (body.deployStaging !== false) {
    const deploy = await triggerDeploy(env);
    if (!deploy.ok) {
      return json({ ok: false, error: deploy.error, assetsCommitted: true, catalogCommitted: true }, 502, env);
    }
  }
  return json(
    {
      ok: true,
      assetsCommit: assets.commit,
      catalogCommit: catalog.commit,
      key,
      entry: { key, ...trainerSpriteCatalogEntry(body) },
    },
    200,
    env,
  );
}

interface ItemIconUploadBody {
  password?: string;
  key?: string;
  label?: string;
  pngBase64?: string;
  tags?: string[];
  author?: string;
  license?: string;
  rightsConfirmed?: boolean;
}

interface CustomItemIconManifestEntry {
  key: string;
  label: string;
  file: string;
  tags: string[];
  author: string;
  license: string;
  updatedAt: string;
}

interface CustomItemIconManifest {
  version: 1;
  icons: Record<string, CustomItemIconManifestEntry>;
}

const CUSTOM_ITEM_ICON_MANIFEST_PATH = "images/items/custom/manifest.json";

function parseImageDataBase64(raw: string): { ext: "png" | "webp"; base64: string } | null {
  const trimmed = String(raw || "").trim();
  const m = trimmed.match(/^data:image\/(png|webp);base64,([A-Za-z0-9+/=\s]+)$/i);
  const b64 = (m ? m[2] : trimmed).replace(/\s+/g, "");
  if (b64.length < 16 || b64.length > 2_000_000) {
    return null;
  }
  if (b64.startsWith("iVBORw0KGgo")) {
    return { ext: "png", base64: b64 };
  }
  if (b64.startsWith("UklGR")) {
    return { ext: "webp", base64: b64 };
  }
  return null;
}

async function readCustomItemIconManifest(env: Env): Promise<CustomItemIconManifest> {
  const repo = env.ASSETS_REPO || "Heraklines/er-assets";
  const branch = env.ASSETS_BRANCH || "main";
  const url = `https://api.github.com/repos/${repo}/contents/${CUSTOM_ITEM_ICON_MANIFEST_PATH}?ref=${encodeURIComponent(branch)}`;
  try {
    const res = await fetch(url, { headers: ghHeaders(env) });
    if (res.ok) {
      const meta = (await res.json()) as { content?: string };
      if (meta.content) {
        const parsed = JSON.parse(fromBase64(meta.content)) as Partial<CustomItemIconManifest>;
        if (parsed && isPlainObject(parsed.icons)) {
          return { version: 1, icons: parsed.icons as Record<string, CustomItemIconManifestEntry> };
        }
      }
    }
  } catch {
    // Missing or unreadable manifest starts fresh.
  }
  return { version: 1, icons: {} };
}

async function loadLiveCustomConditions(env: Env): Promise<CustomConditionCatalog> {
  try {
    const url = `https://api.github.com/repos/${env.GITHUB_REPO}/contents/src/data/elite-redux/er-custom-conditions.json?ref=${encodeURIComponent(env.GITHUB_BRANCH)}`;
    const res = await fetch(url, { headers: ghHeaders(env) });
    if (!res.ok) {
      return {};
    }
    const meta = (await res.json()) as { content?: string };
    if (!meta.content) {
      return {};
    }
    const parsed = JSON.parse(fromBase64(meta.content)) as unknown;
    return isPlainObject(parsed) ? (parsed as CustomConditionCatalog) : {};
  } catch {
    return {};
  }
}

async function offloadCustomConditionAssetsToAssets(
  delta: Record<string, unknown>,
  _author: string | undefined,
  env: Env,
): Promise<{ ok: true; delta: Record<string, unknown>; assetsCommit?: string } | { ok: false; error: string }> {
  const repo = env.ASSETS_REPO || "Heraklines/er-assets";
  const branch = env.ASSETS_BRANCH || "main";
  const assetEntries: { path: string; contentBase64: string }[] = [];
  const nextDelta: Record<string, unknown> = {};

  for (const [slug, rawEntry] of Object.entries(delta)) {
    if (!isPlainObject(rawEntry) || !isPlainObject(rawEntry.vfx)) {
      nextDelta[slug] = rawEntry;
      continue;
    }
    const cleanSlug = slug.replace(/[^a-z0-9]+/g, "_").slice(0, 40);
    const vfx = { ...rawEntry.vfx } as Record<string, unknown>;
    let changed = false;

    for (const [dataKey, urlKey, prefix] of [
      ["customAmbientDataUrl", "customAmbientUrl", "amb"],
      ["customBadgeDataUrl", "customBadgeUrl", "badge"],
    ] as const) {
      const dataUrl = typeof vfx[dataKey] === "string" ? String(vfx[dataKey]) : "";
      if (dataUrl.startsWith("data:image/")) {
        const parsed = parseImageDataBase64(dataUrl);
        if (parsed) {
          const filePath = `images/custom-conditions/${prefix}_${cleanSlug}.${parsed.ext}`;
          assetEntries.push({ path: filePath, contentBase64: parsed.base64 });
          vfx[urlKey] = `https://raw.githubusercontent.com/${repo}/${branch}/${filePath}`;
          delete vfx[dataKey];
          changed = true;
        }
      } else if (dataKey in vfx) {
        delete vfx[dataKey];
        changed = true;
      }
    }
    nextDelta[slug] = changed ? { ...rawEntry, vfx } : rawEntry;
  }

  if (assetEntries.length === 0) {
    return { ok: true, delta: nextDelta };
  }
  const committed = await commitAssetTree(
    env,
    assetEntries,
    `editor: custom condition asset${assetEntries.length === 1 ? "" : `s (${assetEntries.length})`}`,
  );
  if (!committed.ok) {
    return { ok: false, error: committed.error };
  }
  return { ok: true, delta: nextDelta, assetsCommit: committed.commit };
}

async function offloadCustomEncounterSpritesToAssets(
  delta: Record<string, unknown>,
  _author: string | undefined,
  env: Env,
): Promise<{ ok: true; delta: Record<string, unknown>; assetsCommit?: string } | { ok: false; error: string }> {
  const assetEntries: { path: string; contentBase64: string }[] = [];
  const nextDelta: Record<string, unknown> = {};
  for (const [slug, rawEntry] of Object.entries(delta)) {
    if (!isPlainObject(rawEntry) || !isPlainObject(rawEntry.stage) || !Array.isArray(rawEntry.stage.actors)) {
      nextDelta[slug] = rawEntry;
      continue;
    }
    let changed = false;
    const nextActors = rawEntry.stage.actors.map((actor, idx) => {
      if (!isPlainObject(actor) || actor.kind !== "customSprite") {
        return actor;
      }
      const dataUrl = typeof actor.dataUrl === "string" ? actor.dataUrl : "";
      if (!dataUrl.startsWith("data:image/")) {
        return actor;
      }
      const parsed = parseImageDataBase64(dataUrl);
      if (!parsed) {
        return actor;
      }
      const cleanSlug = slug.replace(/[^a-z0-9]+/g, "_").slice(0, 36);
      const spriteKey = `er_custom_${cleanSlug}_${idx}`;
      const filePath = `images/mystery-encounters/${spriteKey}.${parsed.ext}`;
      assetEntries.push({ path: filePath, contentBase64: parsed.base64 });
      changed = true;
      const { dataUrl: _removed, ...rest } = actor as Record<string, unknown>;
      return { ...rest, spriteKey, fileRoot: "mystery-encounters" };
    });
    nextDelta[slug] = changed ? { ...rawEntry, stage: { ...rawEntry.stage, actors: nextActors } } : rawEntry;
  }
  if (assetEntries.length === 0) {
    return { ok: true, delta };
  }
  const committed = await commitAssetTree(
    env,
    assetEntries,
    `editor: custom encounter sprite${assetEntries.length === 1 ? "" : `s (${assetEntries.length})`}`,
  );
  if (!committed.ok) {
    return { ok: false, error: committed.error };
  }
  return { ok: true, delta: nextDelta, assetsCommit: committed.commit };
}

function trimCompositionStrings(node: unknown): unknown {
  if (Array.isArray(node)) {
    return node.map(trimCompositionStrings);
  }
  if (!isPlainObject(node)) {
    return node;
  }
  const copy: Record<string, unknown> = { ...node };
  if (isPlainObject(copy.params)) {
    const cleanParams: Record<string, unknown> = {};
    for (const [k, v] of Object.entries(copy.params)) {
      cleanParams[k] = typeof v === "string" ? v.trim() : v;
    }
    copy.params = cleanParams;
  }
  for (const field of ["all", "any", "if", "do"]) {
    if (Array.isArray(copy[field])) {
      copy[field] = copy[field].map(trimCompositionStrings);
    }
  }
  if (copy.not !== undefined) {
    copy.not = trimCompositionStrings(copy.not);
  }
  return copy;
}

function sanitizeCustomItemsDelta(delta: Record<string, unknown>): Record<string, unknown> {
  const out: Record<string, unknown> = {};
  for (const [key, entry] of Object.entries(delta)) {
    if (!isPlainObject(entry)) {
      out[key] = entry;
      continue;
    }
    const clean: Record<string, unknown> = { ...entry };
    for (const f of ["name", "description", "icon", "customIconUrl"]) {
      if (typeof clean[f] === "string") {
        clean[f] = (clean[f] as string).trim();
      }
    }
    if (Array.isArray(clean.composition)) {
      clean.composition = clean.composition.map(trimCompositionStrings);
    }
    out[key] = clean;
  }
  return out;
}

async function offloadCustomItemIconsToAssets(
  delta: Record<string, unknown>,
  author: string | undefined,
  env: Env,
): Promise<{ ok: true; delta: Record<string, unknown>; assetsCommit?: string } | { ok: false; error: string }> {
  const pending: {
    itemKey: string;
    iconKey: string;
    label: string;
    ext: "png" | "webp";
    base64: string;
    kind: string;
  }[] = [];
  for (const [itemKey, rawEntry] of Object.entries(delta)) {
    if (!isPlainObject(rawEntry)) {
      continue;
    }
    const dataUrl = typeof rawEntry.customIconDataUrl === "string" ? rawEntry.customIconDataUrl : "";
    if (!dataUrl.startsWith("data:image/")) {
      continue;
    }
    const parsed = parseImageDataBase64(dataUrl);
    if (!parsed) {
      continue;
    }
    const cleanSlug = itemKey
      .toLowerCase()
      .replace(/[^a-z0-9]+/g, "_")
      .replace(/^_+|_+$/g, "")
      .slice(0, 48);
    const iconKey = cleanSlug.startsWith("er_custom_") ? cleanSlug : `er_custom_${cleanSlug || "item"}`;
    pending.push({
      itemKey,
      iconKey,
      label: String(rawEntry.name || itemKey).slice(0, 80),
      ext: parsed.ext,
      base64: parsed.base64,
      kind: String(rawEntry.kind || "held"),
    });
  }
  if (pending.length === 0) {
    return { ok: true, delta };
  }
  const manifest = await readCustomItemIconManifest(env);
  const now = new Date().toISOString();
  const cleanAuthor = typeof author === "string" ? author.slice(0, 80).trim() : "";
  const assetEntries: { path: string; contentBase64: string }[] = [];
  const nextDelta: Record<string, unknown> = { ...delta };
  for (const item of pending) {
    const filePath = `images/items/custom/${item.iconKey}.${item.ext}`;
    assetEntries.push({ path: filePath, contentBase64: item.base64 });
    manifest.icons[item.iconKey] = {
      key: item.iconKey,
      label: item.label,
      file: filePath,
      tags: [item.kind, "item-studio"],
      author: cleanAuthor,
      license: "original",
      updatedAt: now,
    };
    const prevObj = nextDelta[item.itemKey] as Record<string, unknown>;
    nextDelta[item.itemKey] = {
      ...prevObj,
      icon: item.iconKey,
      customIconUrl: filePath,
      customIconDataUrl: "",
    };
  }
  manifest.icons = sortKeysDeep(manifest.icons) as Record<string, CustomItemIconManifestEntry>;
  assetEntries.push({
    path: CUSTOM_ITEM_ICON_MANIFEST_PATH,
    contentBase64: toBase64(`${JSON.stringify(manifest, null, 2)}
`),
  });
  const committed = await commitAssetTree(
    env,
    assetEntries,
    `editor: custom item icon${pending.length === 1 ? ` ${pending[0].iconKey}` : `s (${pending.length})`}`,
  );
  if (!committed.ok) {
    return { ok: false, error: committed.error };
  }
  return { ok: true, delta: nextDelta, assetsCommit: committed.commit };
}

/**
 * Upload a standalone custom item icon (PNG/WebP) to Heraklines/er-assets under
 * `images/items/custom/<key>.<ext>` and register it in `images/items/custom/manifest.json`
 * so both the Assets tab and Item Studio can reuse it across future items.
 */
async function handleItemIconUpload(body: ItemIconUploadBody, env: Env): Promise<Response> {
  if (!editorPasswordOk(env, body.password)) {
    return json({ ok: false, error: "unauthorized" }, 401, env);
  }
  const rawKey = String(body.key || "")
    .trim()
    .toLowerCase()
    .replace(/[^a-z0-9_]+/g, "_")
    .replace(/^_+|_+$/g, "");
  const label = String(body.label || "").trim();
  const license = body.license || "original";
  if (!/^[a-z0-9_]{2,64}$/.test(rawKey) || label.length === 0 || label.length > 80) {
    return json({ ok: false, error: "key or label is invalid" }, 400, env);
  }
  if (!new Set(["original", "cc0", "cc-by", "permission", "unknown"]).has(license)) {
    return json({ ok: false, error: "unknown license value" }, 400, env);
  }
  if (body.rightsConfirmed === false) {
    return json({ ok: false, error: "rights confirmation is required" }, 400, env);
  }
  const parsed = parseImageDataBase64(body.pngBase64 || "");
  if (!parsed) {
    return json({ ok: false, error: "PNG or WebP image is missing, invalid, or over ~1.5MB" }, 400, env);
  }
  const tags = Array.isArray(body.tags)
    ? body.tags
        .map(t => String(t || "").trim())
        .filter(t => t.length > 0 && t.length <= 32)
        .slice(0, 12)
    : [];
  const key = rawKey.startsWith("er_custom_") ? rawKey : `er_custom_${rawKey}`;
  const filePath = `images/items/custom/${key}.${parsed.ext}`;
  const manifest = await readCustomItemIconManifest(env);
  const entry: CustomItemIconManifestEntry = {
    key,
    label,
    file: filePath,
    tags,
    author: typeof body.author === "string" ? body.author.slice(0, 80).trim() : "",
    license,
    updatedAt: new Date().toISOString(),
  };
  manifest.icons[key] = entry;
  manifest.icons = sortKeysDeep(manifest.icons) as Record<string, CustomItemIconManifestEntry>;

  const assets = await commitAssetTree(
    env,
    [
      { path: filePath, contentBase64: parsed.base64 },
      {
        path: CUSTOM_ITEM_ICON_MANIFEST_PATH,
        contentBase64: toBase64(`${JSON.stringify(manifest, null, 2)}
`),
      },
    ],
    `editor: custom item icon ${key}`,
  );
  if (!assets.ok) {
    return json({ ok: false, error: assets.error }, 502, env);
  }
  const repo = env.ASSETS_REPO || "Heraklines/er-assets";
  const branch = env.ASSETS_BRANCH || "main";
  return json(
    {
      ok: true,
      key,
      path: filePath,
      url: `https://cdn.jsdelivr.net/gh/${repo}@${branch}/${filePath}`,
      rawUrl: `https://raw.githubusercontent.com/${repo}/${branch}/${filePath}`,
      assetsCommit: assets.commit,
      entry,
      manifest,
    },
    200,
    env,
  );
}

const MEDIA_UPLOAD_PART_BYTES = 8 * 1024 * 1024;
const MEDIA_UPLOAD_MAX_BYTES = 1024 * 1024 * 1024;
const MEDIA_UPLOAD_ID_RE = /^[0-9a-f-]{36}$/;
const MEDIA_UPLOAD_EXTENSIONS = new Set([
  "3gp",
  "aac",
  "aif",
  "aiff",
  "avi",
  "caf",
  "flac",
  "m4a",
  "mkv",
  "mov",
  "mp3",
  "mp4",
  "mpeg",
  "mpg",
  "oga",
  "ogg",
  "opus",
  "ts",
  "wav",
  "webm",
  "wma",
]);
const MEDIA_UPLOAD_LICENSES = new Set(["original", "permission", "cc0", "cc-by", "unknown"]);

interface MediaUploadStartBody {
  password?: string;
  fileName?: string;
  fileSize?: number;
  contentType?: string;
}

interface MediaUploadCompleteBody {
  password?: string;
  id?: string;
  uploadId?: string;
  parts?: R2UploadedPartLike[];
  keyPrefix?: string;
  title?: string;
  artist?: string;
  license?: string;
  attribution?: string;
  sourceUrl?: string;
  author?: string;
  deployStaging?: boolean;
  rightsConfirmed?: boolean;
}

interface MediaUploadAbortBody {
  password?: string;
  id?: string;
  uploadId?: string;
}

function mediaUploadKey(id: string): string {
  return `media-import/${id}`;
}

function randomMediaToken(): string {
  const bytes = crypto.getRandomValues(new Uint8Array(24));
  return [...bytes].map(value => value.toString(16).padStart(2, "0")).join("");
}

function validatedMediaFileName(value: unknown): string | null {
  if (typeof value !== "string" || value.length < 3 || value.length > 180) {
    return null;
  }
  const name = value.replaceAll("\\", "/").split("/").pop()?.trim() || "";
  const extension = name.split(".").pop()?.toLowerCase() || "";
  return name && MEDIA_UPLOAD_EXTENSIONS.has(extension) ? name : null;
}

function mediaUploadUnavailable(env: Env): Response | null {
  return env.MEDIA_UPLOADS ? null : json({ ok: false, error: "direct media uploads are not configured" }, 503, env);
}

async function dispatchMediaImport(
  env: Env,
  inputs: Record<string, string>,
): Promise<{ ok: true } | { ok: false; error: string }> {
  const workflow = env.MEDIA_IMPORT_WORKFLOW_FILE || "deploy-staging.yml";
  const response = await fetch(
    `https://api.github.com/repos/${env.GITHUB_REPO}/actions/workflows/${workflow}/dispatches`,
    {
      method: "POST",
      headers: { ...ghHeaders(env), "Content-Type": "application/json" },
      body: JSON.stringify({
        ref: env.MEDIA_IMPORT_BRANCH || env.GITHUB_BRANCH,
        inputs,
      }),
    },
  );
  return response.status === 204
    ? { ok: true }
    : { ok: false, error: `media import dispatch failed: ${response.status} ${await response.text()}` };
}

async function handleMediaUploadStart(body: MediaUploadStartBody, env: Env): Promise<Response> {
  if (!editorPasswordOk(env, body.password)) {
    return json({ ok: false, error: "unauthorized" }, 401, env);
  }
  const unavailable = mediaUploadUnavailable(env);
  if (unavailable) {
    return unavailable;
  }
  const fileName = validatedMediaFileName(body.fileName);
  const fileSize = Number(body.fileSize);
  const contentType = typeof body.contentType === "string" ? body.contentType.slice(0, 120) : "";
  if (!fileName) {
    return json({ ok: false, error: "choose a supported audio or video file" }, 400, env);
  }
  if (!Number.isSafeInteger(fileSize) || fileSize <= 0 || fileSize > MEDIA_UPLOAD_MAX_BYTES) {
    return json({ ok: false, error: "file size must be between 1 byte and 1 GiB" }, 400, env);
  }
  if (contentType && !/^(audio|video)\//i.test(contentType) && contentType !== "application/octet-stream") {
    return json({ ok: false, error: "file content type must be audio or video" }, 400, env);
  }

  const id = crypto.randomUUID();
  const upload = await env.MEDIA_UPLOADS!.createMultipartUpload(mediaUploadKey(id), {
    httpMetadata: { contentType: contentType || "application/octet-stream" },
    customMetadata: {
      downloadToken: randomMediaToken(),
      fileName: encodeURIComponent(fileName),
      expectedSize: String(fileSize),
      createdAt: new Date().toISOString(),
    },
  });
  return json(
    {
      ok: true,
      id,
      uploadId: upload.uploadId,
      partSize: MEDIA_UPLOAD_PART_BYTES,
      maxSize: MEDIA_UPLOAD_MAX_BYTES,
    },
    201,
    env,
  );
}

async function handleMediaUploadPart(request: Request, url: URL, env: Env): Promise<Response> {
  if (!editorPasswordOk(env, request.headers.get("X-Editor-Password"))) {
    return json({ ok: false, error: "unauthorized" }, 401, env);
  }
  const unavailable = mediaUploadUnavailable(env);
  if (unavailable) {
    return unavailable;
  }
  const match = url.pathname.match(/^\/media-upload\/([0-9a-f-]{36})\/parts\/(\d{1,5})$/);
  const id = match?.[1] || "";
  const partNumber = Number(match?.[2]);
  const uploadId = url.searchParams.get("uploadId") || "";
  const contentLength = Number(request.headers.get("Content-Length") || 0);
  if (
    !MEDIA_UPLOAD_ID_RE.test(id)
    || !uploadId
    || uploadId.length > 200
    || !Number.isInteger(partNumber)
    || partNumber < 1
    || partNumber > 10_000
    || !request.body
  ) {
    return json({ ok: false, error: "invalid multipart upload request" }, 400, env);
  }
  if (contentLength > MEDIA_UPLOAD_PART_BYTES) {
    return json({ ok: false, error: "upload part exceeds the negotiated part size" }, 413, env);
  }
  try {
    const upload = env.MEDIA_UPLOADS!.resumeMultipartUpload(mediaUploadKey(id), uploadId);
    const part = await upload.uploadPart(partNumber, request.body);
    return json({ ok: true, part }, 200, env);
  } catch (error) {
    return json(
      { ok: false, error: `upload part failed: ${error instanceof Error ? error.message : error}` },
      502,
      env,
    );
  }
}

function validateMediaUploadMetadata(
  body: MediaUploadCompleteBody,
):
  | { ok: true; metadata: Required<Pick<MediaUploadCompleteBody, "keyPrefix" | "title" | "license">> }
  | { ok: false; error: string } {
  const keyPrefix = (body.keyPrefix || "battle_custom").trim();
  const title = (body.title || "").trim();
  const license = (body.license || "unknown").trim();
  if (!/^[a-z0-9_]{2,40}$/.test(keyPrefix)) {
    return { ok: false, error: "key prefix must use lowercase letters, numbers, and underscores" };
  }
  if (!title || title.length > 160) {
    return { ok: false, error: "track title is required and must be at most 160 characters" };
  }
  if (!MEDIA_UPLOAD_LICENSES.has(license)) {
    return { ok: false, error: "select a valid upload license" };
  }
  if ((body.artist || "").length > 120 || (body.attribution || "").length > 500 || (body.author || "").length > 40) {
    return { ok: false, error: "artist, attribution, or staff name is too long" };
  }
  if (body.sourceUrl && (body.sourceUrl.length > 500 || !/^https?:\/\//i.test(body.sourceUrl))) {
    return { ok: false, error: "source URL is invalid" };
  }
  if (license === "cc-by" && (!(body.attribution || "").trim() || !(body.sourceUrl || "").trim())) {
    return { ok: false, error: "CC BY uploads require attribution and a public source URL" };
  }
  if (body.rightsConfirmed !== true) {
    return { ok: false, error: "rights confirmation is required" };
  }
  return { ok: true, metadata: { keyPrefix, title, license } };
}

async function handleMediaUploadComplete(body: MediaUploadCompleteBody, request: Request, env: Env): Promise<Response> {
  if (!editorPasswordOk(env, body.password)) {
    return json({ ok: false, error: "unauthorized" }, 401, env);
  }
  const unavailable = mediaUploadUnavailable(env);
  if (unavailable) {
    return unavailable;
  }
  const metadataResult = validateMediaUploadMetadata(body);
  if (!metadataResult.ok) {
    return json({ ok: false, error: metadataResult.error }, 400, env);
  }
  const id = body.id || "";
  const uploadId = body.uploadId || "";
  const parts = Array.isArray(body.parts)
    ? body.parts
        .map(part => ({ partNumber: Number(part.partNumber), etag: String(part.etag || "") }))
        .sort((a, b) => a.partNumber - b.partNumber)
    : [];
  if (
    !MEDIA_UPLOAD_ID_RE.test(id)
    || !uploadId
    || uploadId.length > 200
    || parts.length === 0
    || parts.length > 10_000
    || parts.some((part, index) => part.partNumber !== index + 1 || !part.etag || part.etag.length > 200)
  ) {
    return json({ ok: false, error: "multipart completion data is invalid" }, 400, env);
  }

  const key = mediaUploadKey(id);
  try {
    await env.MEDIA_UPLOADS!.resumeMultipartUpload(key, uploadId).complete(parts);
  } catch (error) {
    return json(
      { ok: false, error: `upload completion failed: ${error instanceof Error ? error.message : error}` },
      502,
      env,
    );
  }
  const object = await env.MEDIA_UPLOADS!.head(key);
  const downloadToken = object?.customMetadata?.downloadToken || "";
  const encodedFileName = object?.customMetadata?.fileName || "";
  const expectedSize = Number(object?.customMetadata?.expectedSize);
  if (!object || !downloadToken || !encodedFileName) {
    await env.MEDIA_UPLOADS!.delete(key);
    return json({ ok: false, error: "completed upload metadata is missing" }, 502, env);
  }
  if (!Number.isSafeInteger(expectedSize) || object.size !== expectedSize) {
    await env.MEDIA_UPLOADS!.delete(key);
    return json({ ok: false, error: "completed upload size does not match the selected file" }, 400, env);
  }
  if (object.size > MEDIA_UPLOAD_MAX_BYTES) {
    await env.MEDIA_UPLOADS!.delete(key);
    return json({ ok: false, error: "completed upload exceeds the 1 GiB limit" }, 413, env);
  }

  const fileName = decodeURIComponent(encodedFileName);
  const uploadUrl = `${new URL(request.url).origin}/media-upload/${id}?token=${encodeURIComponent(downloadToken)}`;
  const dispatched = await dispatchMediaImport(env, {
    operation: "import_music",
    source_urls: "",
    upload_url: uploadUrl,
    upload_name: fileName,
    upload_title: metadataResult.metadata.title,
    upload_artist: (body.artist || "").trim().slice(0, 120),
    upload_license: metadataResult.metadata.license,
    upload_attribution: (body.attribution || "").trim().slice(0, 500),
    upload_source_url: (body.sourceUrl || "").trim().slice(0, 500),
    key_prefix: metadataResult.metadata.keyPrefix,
    split_chapters: "false",
    require_creative_commons: "false",
    deploy_staging: body.deployStaging === true ? "true" : "false",
    author: (body.author || "").trim().slice(0, 40),
  });
  if (!dispatched.ok) {
    await env.MEDIA_UPLOADS!.delete(key);
    return json({ ok: false, error: dispatched.error }, 502, env);
  }
  return json({ ok: true, queued: true, id, fileName, size: object.size }, 202, env);
}

async function handleMediaUploadAbort(body: MediaUploadAbortBody, env: Env): Promise<Response> {
  if (!editorPasswordOk(env, body.password)) {
    return json({ ok: false, error: "unauthorized" }, 401, env);
  }
  const unavailable = mediaUploadUnavailable(env);
  if (unavailable) {
    return unavailable;
  }
  const id = body.id || "";
  const uploadId = body.uploadId || "";
  if (!MEDIA_UPLOAD_ID_RE.test(id) || !uploadId || uploadId.length > 200) {
    return json({ ok: false, error: "invalid multipart upload" }, 400, env);
  }
  try {
    await env.MEDIA_UPLOADS!.resumeMultipartUpload(mediaUploadKey(id), uploadId).abort();
  } catch {
    // A completed session cannot be aborted; deleting the object below is still authoritative.
  }
  await env.MEDIA_UPLOADS!.delete(mediaUploadKey(id));
  return json({ ok: true, aborted: true }, 200, env);
}

async function handleMediaUploadObject(request: Request, url: URL, env: Env): Promise<Response> {
  const unavailable = mediaUploadUnavailable(env);
  if (unavailable) {
    return unavailable;
  }
  const id = url.pathname.match(/^\/media-upload\/([0-9a-f-]{36})$/)?.[1] || "";
  const token = url.searchParams.get("token") || "";
  if (!MEDIA_UPLOAD_ID_RE.test(id) || token.length < 32 || token.length > 128) {
    return json({ ok: false, error: "invalid upload download request" }, 400, env);
  }
  const key = mediaUploadKey(id);
  const object = await env.MEDIA_UPLOADS!.get(key);
  if (!object || object.customMetadata?.downloadToken !== token) {
    return json({ ok: false, error: "upload not found" }, 404, env);
  }
  if (request.method === "DELETE") {
    await env.MEDIA_UPLOADS!.delete(key);
    return json({ ok: true, deleted: true }, 200, env);
  }
  const encodedFileName = object.customMetadata?.fileName || "upload.bin";
  const fileName = decodeURIComponent(encodedFileName).replaceAll(/[\r\n"]/g, "_");
  return new Response(object.body, {
    status: 200,
    headers: {
      "Content-Type": object.httpMetadata?.contentType || "application/octet-stream",
      "Content-Length": String(object.size),
      "Content-Disposition": `attachment; filename="${fileName}"`,
      ETag: object.httpEtag,
      "Cache-Control": "private, no-store",
    },
  });
}

interface MediaImportBody {
  password?: string;
  urls?: string[];
  keyPrefix?: string;
  splitChapters?: boolean;
  requireCreativeCommons?: boolean;
  deployStaging?: boolean;
  rightsConfirmed?: boolean;
  author?: string;
}

async function handleMediaImport(body: MediaImportBody, env: Env): Promise<Response> {
  if (!editorPasswordOk(env, body.password)) {
    return json({ ok: false, error: "unauthorized" }, 401, env);
  }
  const urls = body.urls || [];
  if (
    !Array.isArray(urls)
    || urls.length === 0
    || urls.length > 20
    || urls.some(
      url => typeof url !== "string" || url.length > 500 || !/^https:\/\/(www\.)?(youtube\.com|youtu\.be)\//i.test(url),
    )
  ) {
    return json({ ok: false, error: "provide 1-20 YouTube video or playlist URLs" }, 400, env);
  }
  if (body.rightsConfirmed !== true) {
    return json({ ok: false, error: "rights confirmation is required" }, 400, env);
  }
  const keyPrefix = (body.keyPrefix || "battle_custom").trim();
  if (!/^[a-z0-9_]{2,40}$/.test(keyPrefix)) {
    return json({ ok: false, error: "key prefix must use lowercase letters, numbers, and underscores" }, 400, env);
  }
  const dispatched = await dispatchMediaImport(env, {
    operation: "import_music",
    source_urls: urls.join("\n"),
    upload_url: "",
    upload_name: "",
    upload_title: "",
    upload_artist: "",
    upload_license: "",
    upload_attribution: "",
    upload_source_url: "",
    key_prefix: keyPrefix,
    split_chapters: body.splitChapters === false ? "false" : "true",
    require_creative_commons: body.requireCreativeCommons === true ? "true" : "false",
    deploy_staging: body.deployStaging === true ? "true" : "false",
    author: (body.author || "").slice(0, 40),
  });
  return dispatched.ok
    ? json({ ok: true, queued: true }, 202, env)
    : json({ ok: false, error: dispatched.error }, 502, env);
}

async function handleMediaJobs(password: string | undefined, env: Env): Promise<Response> {
  if (!editorPasswordOk(env, password)) {
    return json({ ok: false, error: "unauthorized" }, 401, env);
  }
  const workflow = env.MEDIA_IMPORT_WORKFLOW_FILE || "deploy-staging.yml";
  const response = await fetch(
    `https://api.github.com/repos/${env.GITHUB_REPO}/actions/workflows/${workflow}/runs?branch=${encodeURIComponent(env.GITHUB_BRANCH)}&per_page=10`,
    { headers: ghHeaders(env) },
  );
  if (!response.ok) {
    return json({ ok: false, error: `media jobs read failed: ${response.status}` }, 502, env);
  }
  const data = (await response.json()) as {
    workflow_runs?: {
      id: number;
      status: string;
      conclusion: string | null;
      html_url: string;
      created_at: string;
      display_title?: string;
    }[];
  };
  return json(
    {
      ok: true,
      runs: (data.workflow_runs || []).filter(
        run => run.display_title === "Import BGM" || run.display_title === "Import YouTube BGM",
      ),
    },
    200,
    env,
  );
}

async function handleSuggestionApproval(request: Request, env: Env): Promise<Response> {
  const reader = request.body?.getReader();
  if (!reader) {
    return json({ ok: false, error: "A suggestion id is required." }, 400, env);
  }
  let body: unknown;
  try {
    const decoder = new TextDecoder();
    let text = "";
    let size = 0;
    while (true) {
      const chunk = await reader.read();
      if (chunk.done) {
        break;
      }
      size += chunk.value.byteLength;
      if (size > 2048) {
        await reader.cancel();
        return json({ ok: false, error: "Approval request is too large." }, 413, env);
      }
      text += decoder.decode(chunk.value, { stream: true });
    }
    body = JSON.parse(text + decoder.decode());
  } catch {
    return json({ ok: false, error: "Invalid JSON body." }, 400, env);
  }
  if (
    !isPlainObject(body)
    || typeof body.id !== "string"
    || !/^[a-zA-Z0-9_-]{1,128}$/.test(body.id)
    || Object.keys(body).some(key => key !== "id")
  ) {
    return json({ ok: false, error: "Provide only a valid suggestion id." }, 400, env);
  }
  if (!env.SUGGESTIONS_DB) {
    return json({ ok: false, error: "Suggestion approval is not configured." }, 503, env);
  }
  try {
    const result = await env.SUGGESTIONS_DB.prepare(
      "UPDATE community_editor_suggestions SET status = 'approved', reviewer_note = '', reviewed_at = ?1, updated_at = ?1 WHERE id = ?2 AND status = 'open'",
    )
      .bind(Date.now(), body.id)
      .run();
    if (result.meta.changes !== 1) {
      return json({ ok: false, error: "Suggestion is no longer in a reviewable state." }, 409, env);
    }
    return json({ ok: true, id: body.id, status: "approved" }, 200, env);
  } catch {
    return json({ ok: false, error: "Suggestion approval could not be completed. Please retry." }, 502, env);
  }
}

const SUGGESTION_ID_RE = /^[a-zA-Z0-9_-]{1,128}$/;

async function handleSuggestionStaffReview(request: Request, env: Env): Promise<Response> {
  const reader = request.body?.getReader();
  if (!reader) {
    return json({ ok: false, error: "A request body is required." }, 400, env);
  }
  let body: unknown;
  try {
    const decoder = new TextDecoder();
    let text = "";
    let size = 0;
    while (true) {
      const chunk = await reader.read();
      if (chunk.done) {
        break;
      }
      size += chunk.value.byteLength;
      if (size > 65_536) {
        await reader.cancel();
        return json({ ok: false, error: "Review request is too large." }, 413, env);
      }
      text += decoder.decode(chunk.value, { stream: true });
    }
    body = JSON.parse(text + decoder.decode());
  } catch {
    return json({ ok: false, error: "Invalid JSON body." }, 400, env);
  }
  if (!isPlainObject(body)) {
    return json({ ok: false, error: "Invalid JSON body." }, 400, env);
  }
  if (!editorPasswordOk(env, body.password)) {
    return json({ ok: false, error: "unauthorized" }, 401, env);
  }
  const action = typeof body.action === "string" ? body.action : "";
  if (action !== "applied" && action !== "dismiss") {
    return json({ ok: false, error: "A valid action (applied or dismiss) is required." }, 400, env);
  }
  if (!env.SUGGESTIONS_DB) {
    return json({ ok: false, error: "Suggestion review is not configured." }, 503, env);
  }
  const now = Date.now();
  if (action === "dismiss") {
    if (
      typeof body.id !== "string"
      || !SUGGESTION_ID_RE.test(body.id)
      || (body.note !== undefined && typeof body.note !== "string")
      || Object.keys(body).some(key => !["password", "id", "action", "note"].includes(key))
    ) {
      return json({ ok: false, error: "Provide a valid suggestion id." }, 400, env);
    }
    const note = typeof body.note === "string" ? body.note.trim().slice(0, 1200) : "";
    try {
      const result = await env.SUGGESTIONS_DB.prepare(
        "UPDATE community_editor_suggestions SET status = 'dismissed', reviewer_note = ?1, reviewed_at = ?2, updated_at = ?2 WHERE id = ?3 AND status IN ('open', 'approved')",
      )
        .bind(note, now, body.id)
        .run();
      if (result.meta.changes !== 1) {
        return json({ ok: false, error: "Suggestion is no longer in a reviewable state." }, 409, env);
      }
      return json({ ok: true, id: body.id, status: "dismissed" }, 200, env);
    } catch {
      return json({ ok: false, error: "Suggestion review could not be completed. Please retry." }, 502, env);
    }
  }
  if (Object.keys(body).some(key => !["password", "id", "ids", "action"].includes(key))) {
    return json({ ok: false, error: "Unexpected fields in applied review request." }, 400, env);
  }
  const rawIds: unknown[] = Array.isArray(body.ids) ? body.ids : typeof body.id === "string" ? [body.id] : [];
  if (
    rawIds.length === 0
    || rawIds.length > 200
    || rawIds.some(entry => typeof entry !== "string" || !SUGGESTION_ID_RE.test(entry))
  ) {
    return json({ ok: false, error: "Provide 1 to 200 valid suggestion ids." }, 400, env);
  }
  const uniqueIds = [...new Set(rawIds as string[])];
  try {
    let updated = 0;
    const CHUNK = 50;
    for (let i = 0; i < uniqueIds.length; i += CHUNK) {
      const slice = uniqueIds.slice(i, i + CHUNK);
      const placeholders = slice.map((_, idx) => `?${idx + 2}`).join(", ");
      const result = await env.SUGGESTIONS_DB.prepare(
        `UPDATE community_editor_suggestions SET status = 'applied', applied_at = COALESCE(applied_at, ?1), updated_at = ?1 WHERE status = 'approved' AND id IN (${placeholders})`,
      )
        .bind(now, ...slice)
        .run();
      updated += Number(result.meta?.changes || 0);
    }
    return json(
      {
        ok: true,
        status: "applied",
        ids: uniqueIds,
        ...(typeof body.id === "string" ? { id: body.id } : {}),
        updated,
      },
      200,
      env,
    );
  } catch {
    return json({ ok: false, error: "Suggestion review could not be completed. Please retry." }, 502, env);
  }
}

export default {
  async fetch(request: Request, env: Env): Promise<Response> {
    const url = new URL(request.url);

    if (request.method === "OPTIONS") {
      return new Response(null, { headers: corsHeaders(env) });
    }
    if (url.pathname === "/health") {
      return json({ ok: true }, 200, env);
    }
    if (url.pathname === "/history" && request.method === "GET") {
      return handleHistoryList(url, env);
    }
    if (url.pathname === "/history/diff" && request.method === "GET") {
      return handleHistoryDiff(url, env);
    }
    if (url.pathname === "/history/batch" && request.method === "GET") {
      return handleHistoryBatch(url, env);
    }
    if (url.pathname === "/history/revert" && request.method === "POST") {
      let body: RevertBody;
      try {
        body = (await request.json()) as RevertBody;
      } catch {
        return jsonNoStore({ ok: false, error: "invalid JSON body" }, 400, env);
      }
      return handleHistoryRevert(body, env);
    }
    if (url.pathname === "/suggestions/approve" && request.method === "POST") {
      return handleSuggestionApproval(request, env);
    }
    if (url.pathname === "/suggestions/review" && request.method === "POST") {
      return handleSuggestionStaffReview(request, env);
    }
    if (/^\/media-upload\/[0-9a-f-]{36}\/parts\/\d{1,5}$/.test(url.pathname) && request.method === "POST") {
      return handleMediaUploadPart(request, url, env);
    }
    if (/^\/media-upload\/[0-9a-f-]{36}$/.test(url.pathname) && ["GET", "DELETE"].includes(request.method)) {
      return handleMediaUploadObject(request, url, env);
    }
    if (url.pathname === "/media-upload/start" && request.method === "POST") {
      let body: MediaUploadStartBody;
      try {
        body = (await request.json()) as MediaUploadStartBody;
      } catch {
        return json({ ok: false, error: "invalid JSON body" }, 400, env);
      }
      return handleMediaUploadStart(body, env);
    }
    if (url.pathname === "/media-upload/complete" && request.method === "POST") {
      let body: MediaUploadCompleteBody;
      try {
        body = (await request.json()) as MediaUploadCompleteBody;
      } catch {
        return json({ ok: false, error: "invalid JSON body" }, 400, env);
      }
      return handleMediaUploadComplete(body, request, env);
    }
    if (url.pathname === "/media-upload/abort" && request.method === "POST") {
      let body: MediaUploadAbortBody;
      try {
        body = (await request.json()) as MediaUploadAbortBody;
      } catch {
        return json({ ok: false, error: "invalid JSON body" }, 400, env);
      }
      return handleMediaUploadAbort(body, env);
    }

    if (url.pathname === "/deploy" && request.method === "POST") {
      let body: { password?: string };
      try {
        body = (await request.json()) as typeof body;
      } catch {
        return json({ ok: false, error: "invalid JSON body" }, 400, env);
      }
      if (!editorPasswordOk(env, body.password)) {
        return json({ ok: false, error: "unauthorized" }, 401, env);
      }
      const dep = await triggerDeploy(env);
      if (!dep.ok) {
        return json({ ok: false, error: dep.error }, 502, env);
      }
      return json({ ok: true, deployed: true }, 200, env);
    }

    // Tournament-admin delegation (2026-07-21): er-telemetry verifies the shared editor password
    // here instead of holding its own copy, so the team needs ZERO extra setup to run tournaments.
    // No side effects; same open-mode semantics as every other gate (no secret configured -> ok).
    if (url.pathname === "/auth-check" && request.method === "POST") {
      let body: { password?: string };
      try {
        body = (await request.json()) as { password?: string };
      } catch {
        return json({ ok: false, error: "invalid JSON body" }, 400, env);
      }
      if (!editorPasswordOk(env, body.password)) {
        return json({ ok: false, error: "bad password" }, 401, env);
      }
      return json({ ok: true }, 200, env);
    }

    if (url.pathname === "/save" && request.method === "POST") {
      let body: SaveBody;
      try {
        body = (await request.json()) as SaveBody;
      } catch {
        return json({ ok: false, error: "invalid JSON body" }, 400, env);
      }
      return handleSave(body, env);
    }
    if (url.pathname === "/save-batch" && request.method === "POST") {
      let body: SaveBatchBody;
      try {
        body = (await request.json()) as SaveBatchBody;
      } catch {
        return json({ ok: false, error: "invalid JSON body" }, 400, env);
      }
      return handleSaveBatch(body, env);
    }

    if (url.pathname === "/upload-assets" && request.method === "POST") {
      let body: UploadAssetsBody;
      try {
        body = (await request.json()) as UploadAssetsBody;
      } catch {
        return json({ ok: false, error: "invalid JSON body" }, 400, env);
      }
      return handleUploadAssets(body, env);
    }
    if (url.pathname === "/upload-trainer-sprite" && request.method === "POST") {
      let body: TrainerSpriteUploadBody;
      try {
        body = (await request.json()) as TrainerSpriteUploadBody;
      } catch {
        return json({ ok: false, error: "invalid JSON body" }, 400, env);
      }
      return handleTrainerSpriteUpload(body, env);
    }
    if (url.pathname === "/upload-item-icon" && request.method === "POST") {
      let body: ItemIconUploadBody;
      try {
        body = (await request.json()) as ItemIconUploadBody;
      } catch {
        return json({ ok: false, error: "invalid JSON body" }, 400, env);
      }
      return handleItemIconUpload(body, env);
    }
    if (url.pathname === "/import-media" && request.method === "POST") {
      let body: MediaImportBody;
      try {
        body = (await request.json()) as MediaImportBody;
      } catch {
        return json({ ok: false, error: "invalid JSON body" }, 400, env);
      }
      return handleMediaImport(body, env);
    }
    if (url.pathname === "/media-jobs" && request.method === "POST") {
      let body: { password?: string };
      try {
        body = (await request.json()) as { password?: string };
      } catch {
        return json({ ok: false, error: "invalid JSON body" }, 400, env);
      }
      return handleMediaJobs(body.password, env);
    }

    if (url.pathname === "/devlog" && request.method === "POST") {
      let body: DevLogBody;
      try {
        body = (await request.json()) as DevLogBody;
      } catch {
        return json({ ok: false, error: "invalid JSON body" }, 400, env);
      }
      return handleDevLog(body, env);
    }

    // Back-compat: the original egg-move route ({ eggMoves } instead of
    // { file, delta }). Kept so an older cached SPA keeps working.
    if (url.pathname === "/egg-moves" && request.method === "POST") {
      let body: { password?: string; eggMoves?: unknown; author?: string; deploy?: boolean };
      try {
        body = (await request.json()) as typeof body;
      } catch {
        return json({ ok: false, error: "invalid JSON body" }, 400, env);
      }
      const saveBody: SaveBody = { file: "egg-moves" };
      if (body.password !== undefined) {
        saveBody.password = body.password;
      }
      if (body.eggMoves !== undefined) {
        saveBody.delta = body.eggMoves;
      }
      if (body.author !== undefined) {
        saveBody.author = body.author;
      }
      if (body.deploy !== undefined) {
        saveBody.deploy = body.deploy;
      }
      return handleSave(saveBody, env);
    }

    return json({ ok: false, error: "not found" }, 404, env);
  },
};
