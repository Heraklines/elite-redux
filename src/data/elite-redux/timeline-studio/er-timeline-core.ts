/*
 * SPDX-FileCopyrightText: 2024-2026 Pagefault Games
 *
 * SPDX-License-Identifier: AGPL-3.0-only
 */

// =============================================================================
// er-timeline-core — the pure Mode & Run Timeline engine.
//
// Imported identically by:
//   1. the game runtime (er-timeline-runtime.ts and every rewired consumer),
//   2. the editor publish worker (workers/er-editor-api) for delta + merged-file validation,
//   3. the editor SPA (bundled to editor/timeline-core.js as the `ErTimelineCore` global),
//   4. the AI container (bundled to workers/er-ability-ai/container/timeline-core.mjs).
//
// The ONLY import is the shared content hash. No Phaser, globalScene, enums, JSON or Node: every
// balance knob arrives as plain data (TimelineKnobs), so the curves the editor draws are the same
// arithmetic the game runs.
// =============================================================================

import { hashCanonical } from "../studio-shared/content-hash";

// Re-exported so the editor bundle and the AI container share the exact digest (proposal baseHashes).
// biome-ignore lint/performance/noBarrelFile: the bundled core is the editor's and AI container's only entry point.
export { canonicalJson, hashCanonical } from "../studio-shared/content-hash";

// -----------------------------------------------------------------------------
// Types
// -----------------------------------------------------------------------------

export type TimelinePacing = "normal" | "sprint";
export type TimelineEditableDifficulty = "elite" | "hell";
export type TimelineDifficulty = "youngster" | "ace" | "elite" | "hell" | "mystery";
export type TimelineMode =
  | "classic"
  | "challenge"
  | "fun"
  | "coop"
  | "llm"
  | "daily"
  | "endless"
  | "splicedEndless"
  | "showdown";
export type ErRivalStage = "RIVAL" | "RIVAL_2" | "RIVAL_3" | "RIVAL_4" | "RIVAL_5" | "RIVAL_6";

export interface ErTimelineRivalEntry {
  wave: number;
  stage: ErRivalStage;
}

export interface ErTimelinePacingOverride {
  mysteryEncounterMaxWave?: number;
  mysteryEncounterTarget?: number;
  finaleRoutingStartWave?: number;
  gymInterval?: number;
  earlyMovePowerCapWave?: number;
}

export type SprintVoucherDifficulty = "youngster" | "ace" | "elite" | "hell";

export interface ErTimelineSprintVoucherCredit {
  mode: "off" | "additive";
  rates?: Partial<Record<SprintVoucherDifficulty, number>>;
}

export interface ErTimelineHellHandicapStep {
  belowProgressionWave: number;
  levels: number;
}

export interface ErTimelinePayload {
  schema: 1;
  schedules?: {
    ghostWaves?: Partial<Record<TimelinePacing, Partial<Record<TimelineEditableDifficulty, number[]>>>>;
    extraRivals?: Partial<Record<TimelinePacing, Partial<Record<TimelineEditableDifficulty, ErTimelineRivalEntry[]>>>>;
  };
  pacing?: {
    normal?: ErTimelinePacingOverride;
    sprint?: ErTimelinePacingOverride & { sprintVoucherCredit?: ErTimelineSprintVoucherCredit };
    earlyMovePowerStartPct?: number;
  };
  difficulty?: {
    hellLevelHandicap?: ErTimelineHellHandicapStep[];
    youngsterInnateUnlockLevels?: { slot2: number; slot3: number };
  };
}

export interface ErTimelineDailyMeta {
  effectiveFromUtc: string;
  previous: ErTimelinePayload;
}

export interface ErModeTimelineOverrides extends ErTimelinePayload {
  /** Worker/editor metadata; EXCLUDED from the content hash. */
  meta?: {
    updatedAt?: string;
    author?: string;
    lastNote?: string;
    daily?: ErTimelineDailyMeta;
  };
}

export interface ResolvedPacing {
  finalWave: number;
  progressionScale: number;
  checkpointInterval: number;
  majorCheckpointInterval: number;
  mysteryEncounterMaxWave: number;
  mysteryEncounterTarget: number;
  finaleRoutingStartWave: number;
  gymInterval: number;
  earlyMovePowerCapWave: number;
}

export interface ResolvedTimeline {
  ghostWaves: Record<TimelinePacing, Record<TimelineDifficulty, number[]>>;
  extraRivals: Record<TimelinePacing, Record<TimelineDifficulty, ErTimelineRivalEntry[]>>;
  pacing: {
    normal: ResolvedPacing;
    sprint: ResolvedPacing;
    earlyMovePowerStartPct: number;
    sprintVoucherCredit: { mode: "off" | "additive"; rates: Record<SprintVoucherDifficulty, number> };
  };
  difficulty: {
    hellLevelHandicap: ErTimelineHellHandicapStep[];
    youngsterInnateUnlockLevels: { slot2: number; slot3: number };
  };
}

export interface TimelineCtx {
  mode: TimelineMode;
  pacing: TimelinePacing;
  difficulty: TimelineDifficulty;
  /** Normal-pacing gym alignment: `true` = the seed coin offset gyms to 30/60/…, `false` = 20/50/…. */
  seedB: boolean;
}

export interface TimelineKnobs {
  waveSlope: number;
  quadDivisor: number;
  bossMult: number;
  eliteBstCaps: [number, number][];
  hellBstCaps: [number, number][];
  bstBossHeadroom: number;
  legendFromWave: number;
  waveProgressionSpan: { elite: number; hell: number };
  megaMinWaveNonHell: number;
  wardStoneFromWave: { ace: number; elite: number; hell: number };
  tierEquivalentWaves: number;
  hellTrainingCache: number[];
  hellTrainingPresenceRequired: number;
  /** er-trainer-tuning.json `frequency.<difficulty>.trainerCadence` overrides (absent = shipped default). */
  trainerCadence: Partial<Record<TimelineDifficulty, number>>;
  factoryTeamPct: Partial<Record<TimelineDifficulty, number>>;
  ctr: { windowSize: number; windowChancePct: number };
}

export type TimelineIssueSeverity = "error" | "warning" | "info";

export interface TimelineIssue {
  code: string;
  severity: TimelineIssueSeverity;
  message: string;
  pacing?: TimelinePacing;
  difficulty?: TimelineDifficulty;
  wave?: number;
  kind?: "ghost" | "rival";
  /** True when the same issue already exists in the shipped baseline. */
  baseline?: boolean;
}

// -----------------------------------------------------------------------------
// Constants and defaults
// -----------------------------------------------------------------------------

export const TIMELINE_PACINGS: readonly TimelinePacing[] = ["normal", "sprint"];
export const TIMELINE_EDITABLE_DIFFICULTIES: readonly TimelineEditableDifficulty[] = ["elite", "hell"];
export const TIMELINE_DIFFICULTIES: readonly TimelineDifficulty[] = ["youngster", "ace", "elite", "hell", "mystery"];
export const TIMELINE_MODES: readonly TimelineMode[] = [
  "classic",
  "challenge",
  "fun",
  "coop",
  "llm",
  "daily",
  "endless",
  "splicedEndless",
  "showdown",
];
export const RIVAL_STAGES: readonly ErRivalStage[] = ["RIVAL", "RIVAL_2", "RIVAL_3", "RIVAL_4", "RIVAL_5", "RIVAL_6"];
/** ER rival team ladder the run's rival sequence maps onto (Meteor Falls excluded). */
export const ER_RIVAL_LADDER: readonly string[] = ["Route 103", "Rustboro", "Route 110", "Route 119", "Lilycove"];

const NORMAL_MYSTERY_GHOSTS = [63, 87, 113, 137, 163, 176, 178, 192, 193, 194, 196, 197, 199];

export const TIMELINE_DEFAULTS = Object.freeze({
  ghostWaves: {
    normal: { elite: [87, 137, 163, 192, 196, 199], hell: [...NORMAL_MYSTERY_GHOSTS] },
    sprint: { elite: [44, 69, 79, 84, 96, 99], hell: [34, 44, 54, 59, 69, 79, 84, 88, 89, 96, 97, 99] },
  },
  extraRivals: {
    normal: {
      elite: [
        { wave: 42, stage: "RIVAL_2" },
        { wave: 122, stage: "RIVAL_4" },
      ],
      hell: [
        { wave: 16, stage: "RIVAL" },
        { wave: 42, stage: "RIVAL_2" },
        { wave: 76, stage: "RIVAL_3" },
        { wave: 122, stage: "RIVAL_4" },
      ],
    },
    sprint: {
      elite: [
        { wave: 22, stage: "RIVAL_2" },
        { wave: 62, stage: "RIVAL_4" },
      ],
      hell: [
        { wave: 8, stage: "RIVAL" },
        { wave: 22, stage: "RIVAL_2" },
        { wave: 38, stage: "RIVAL_3" },
        { wave: 62, stage: "RIVAL_4" },
      ],
    },
  },
  pacing: {
    normal: {
      mysteryEncounterMaxWave: 180,
      mysteryEncounterTarget: 24,
      finaleRoutingStartWave: 170,
      gymInterval: 30,
      earlyMovePowerCapWave: 30,
    },
    sprint: {
      mysteryEncounterMaxWave: 90,
      mysteryEncounterTarget: 16,
      finaleRoutingStartWave: 85,
      gymInterval: 15,
      earlyMovePowerCapWave: 15,
      sprintVoucherCredit: { mode: "off", rates: { youngster: 0, ace: 0.5, elite: 1, hell: 1.5 } },
    },
    earlyMovePowerStartPct: 40,
  },
  difficulty: {
    hellLevelHandicap: [
      { belowProgressionWave: 10, levels: 3 },
      { belowProgressionWave: 20, levels: 2 },
      { belowProgressionWave: 40, levels: 1 },
    ],
    youngsterInnateUnlockLevels: { slot2: 15, slot3: 24 },
  },
  locked: {
    finalWave: { normal: 200, sprint: 100 },
    progressionScale: { normal: 1, sprint: 2 },
    checkpointInterval: { normal: 10, sprint: 5 },
    majorCheckpointInterval: { normal: 50, sprint: 25 },
    gymOffset: { normalSeedA: 20, normalSeedB: 0, sprint: 10 },
    mysteryGhostWaves: { normal: [...NORMAL_MYSTERY_GHOSTS], sprint: [] as number[] },
  },
});

/** Editable ranges (§2.2). Shared by the validator, the loader, the editor steppers and the AI repair pass. */
export const TIMELINE_RANGES = Object.freeze({
  mysteryEncounterMaxWave: { normal: [100, 180], sprint: [50, 95] },
  mysteryEncounterTarget: { normal: [4, 60], sprint: [2, 30] },
  finaleRoutingStartWave: { normal: [150, 160, 170, 180], sprint: [75, 80, 85, 90] },
  gymInterval: { normal: [30, 40, 50, 60, 70, 80, 90, 100], sprint: [15, 20, 25, 30, 35, 40, 45, 50] },
  earlyMovePowerCapWave: { normal: [2, 100], sprint: [2, 50] },
  earlyMovePowerStartPct: [10, 100],
  voucherRate: [0, 5],
  hellHandicapRows: 6,
  hellHandicapLevels: [1, 20],
  youngsterLevel: [2, 100],
  ghostCount: { normal: 40, sprint: 20 },
  rivalCount: { normal: 10, sprint: 6 },
});

export const CLASSIC_FIXED_BATTLES: Readonly<Record<number, string>> = Object.freeze({
  5: "Town Youngster",
  8: "Rival 1",
  25: "Rival 2",
  35: "Evil Grunt 1",
  55: "Rival 3",
  62: "Evil Grunt 2",
  64: "Evil Grunt 3",
  66: "Evil Admin 1",
  95: "Rival 4",
  112: "Evil Grunt 4",
  114: "Evil Admin 2",
  115: "Evil Boss 1",
  145: "Rival 5",
  164: "Evil Admin 3",
  165: "Evil Boss 2",
  182: "Elite Four 1",
  184: "Elite Four 2",
  186: "Elite Four 3",
  188: "Elite Four 4",
  190: "Champion",
  195: "Rival 6",
});

/** Sprint run wave → the Classic story wave whose fixed battle it replays. */
export const SPRINT_STORY_SOURCE_WAVES: Readonly<Record<number, number>> = Object.freeze({
  3: 5,
  4: 8,
  13: 25,
  18: 35,
  28: 55,
  31: 62,
  32: 64,
  33: 66,
  48: 95,
  56: 112,
  57: 114,
  58: 115,
  73: 145,
  82: 164,
  83: 165,
  91: 182,
  92: 184,
  93: 186,
  94: 188,
  95: 190,
  98: 195,
});

export const CANONICAL_RIVALS: Readonly<Record<TimelinePacing, readonly ErTimelineRivalEntry[]>> = Object.freeze({
  normal: [
    { wave: 8, stage: "RIVAL" },
    { wave: 25, stage: "RIVAL_2" },
    { wave: 55, stage: "RIVAL_3" },
    { wave: 95, stage: "RIVAL_4" },
    { wave: 145, stage: "RIVAL_5" },
    { wave: 195, stage: "RIVAL_6" },
  ],
  sprint: [
    { wave: 4, stage: "RIVAL" },
    { wave: 13, stage: "RIVAL_2" },
    { wave: 28, stage: "RIVAL_3" },
    { wave: 48, stage: "RIVAL_4" },
    { wave: 73, stage: "RIVAL_5" },
    { wave: 98, stage: "RIVAL_6" },
  ],
});

/** Shipped default cadence (er-battle-frequency ER_TRAINER_CADENCE); er-trainer-tuning.json may override. */
export const DEFAULT_TRAINER_CADENCE: Readonly<Partial<Record<TimelineDifficulty, number>>> = Object.freeze({
  elite: 4,
  hell: 2,
});

export const DEFAULT_TIMELINE_KNOBS: TimelineKnobs = Object.freeze({
  waveSlope: 2,
  quadDivisor: 25,
  bossMult: 1.2,
  eliteBstCaps: [
    [20, 420],
    [40, 480],
    [60, 540],
    [80, 580],
    [100, 600],
  ],
  hellBstCaps: [
    [20, 460],
    [40, 520],
    [60, 580],
    [80, 620],
    [100, 660],
  ],
  bstBossHeadroom: 40,
  legendFromWave: 80,
  waveProgressionSpan: { elite: 230, hell: 180 },
  megaMinWaveNonHell: 50,
  wardStoneFromWave: { ace: 150, elite: 150, hell: 100 },
  tierEquivalentWaves: 20,
  hellTrainingCache: [1, 2, 3, 4],
  hellTrainingPresenceRequired: 25,
  trainerCadence: {},
  factoryTeamPct: {},
  ctr: { windowSize: 10, windowChancePct: 25 },
}) as TimelineKnobs;

/** Studio knob → er-balance-tuning.json key. Keys contain dots and are never split. */
export const TIMELINE_BALANCE_KEYS: Readonly<Record<string, string>> = Object.freeze({
  waveSlope: "vanilla.level.waveSlope",
  quadDivisor: "vanilla.level.quadDivisor",
  bossMult: "vanilla.level.bossMult",
  eliteBstCaps: "er.elite.bstCaps",
  hellBstCaps: "er.hell.bstCaps",
  bstBossHeadroom: "er.elite.bstBossHeadroom",
  legendFromWave: "er.elite.legendFromWave",
  waveProgressionSpan: "er.trainer.waveProgressionSpan",
  megaMinWaveNonHell: "er.trainer.megaMinWaveNonHell",
  wardStoneFromWave: "er.items.wardStoneFromWave",
  tierEquivalentWaves: "er.rewards.tierEquivalentWaves",
  hellTrainingCache: "er.rewards.hellTrainingCache",
  hellTrainingPresenceRequired: "er.rewards.hellTrainingPresenceRequired",
});

/** The balance keys the AI Forger may write (§7.2 allowlist). */
export const TIMELINE_EDITABLE_BALANCE_KEYS: readonly string[] = Object.values(TIMELINE_BALANCE_KEYS);

export const TIMELINE_ISSUE_DOCS: Readonly<Record<string, string>> = Object.freeze({
  E_WAVE_RANGE: "Wave is outside the run.",
  E_WAVE_ONE: "Wave 1 is the run opener and cannot be scheduled.",
  E_FINAL_WAVE: "The final wave is the finale boss.",
  E_BOSS_WAVE: "Boss waves (every chapter end) already field a boss.",
  E_GYM_WAVE: "A gym leader owns this wave.",
  E_X1_WAVE: "Waves ending in 1 follow a full heal; trainer sprites fail to load there.",
  W_CHAPTER_START: "Sprint chapter-start wave (x1-equivalent).",
  E_FIXED_WAVE: "A scripted story battle owns this wave.",
  E_RIVAL_NEAR_FIXED: "Extra rivals keep a 2-wave buffer around scripted story battles.",
  E_GHOST_RIVAL_SAME: "Ghost and rival on the same wave: the rival wins and the ghost never appears.",
  E_DUPLICATE: "The same wave is listed twice.",
  E_COUNT: "Too many entries for this schedule.",
  W_RIVAL_STAGE_ORDER: "A weaker rival stage follows a stronger one.",
  W_RIVAL_STAGE_RIPPLE: "This edit changes the ER team stage of later rivals.",
  W_GHOST_INDEX_SHIFT: "This edit shifts the gauntlet index (triple-battle roll) of later ghosts.",
  I_NEAR_GYM: "Within 2 waves of a gym.",
  I_GHOST_NEAR_FIXED: "Ghost within 2 waves of a story battle.",
  I_NEAR_RIVAL: "Within 2 waves of a rival.",
  I_LATE_HELL_OVERLAP: "Late Hell ghost: overlaps the late-Hell ghost pool.",
  I_PRE_FINALE: "Ghost directly before the finale.",
  W_GYM_COUNT_LOW: "Fewer than 3 gyms in one seed alignment.",
  W_SUPER_EXP_DESYNC: "Super EXP Charm stays on its fixed 30-wave cycle; it no longer lands on gym waves.",
  I_SUPER_EXP_SPRINT_SEED_B: "Sprint Seed B already awards the Super EXP Charm off the gym cadence.",
  I_TEMPLATE_GAP: "Consecutive gyms skip a gym-leader party template.",
  W_ME_TARGET_INFEASIBLE: "The Mystery Encounter target exceeds what the eligible waves can host.",
  W_ME_INTO_E4: "Mystery Encounters would reach the Elite Four.",
  E_ME_MAX_RANGE: "Mystery Encounter max wave out of range.",
  E_ME_TARGET_RANGE: "Mystery Encounter target out of range.",
  E_FINALE_SET: "Finale routing start must be one of the allowed waves.",
  E_GYM_INTERVAL: "Gym interval must be one of the allowed values.",
  E_MOVE_POWER_CAP: "Early move-power cap wave out of range.",
  E_MOVE_POWER_START: "Early move-power start percent out of range.",
  E_HANDICAP_ORDER: "Hell handicap rows need ascending waves and strictly descending levels.",
  E_YOUNGSTER_ORDER: "Youngster innate unlock levels need 2 <= slot 2 < slot 3 <= 100.",
  E_VOUCHER_RATE: "Sprint voucher rates must be 0..5 in steps of 0.25.",
  W_CADENCE_ZERO: "A cadence that is a multiple of 10 never forces a trainer (those waves are bosses).",
  I_CADENCE_DENSITY: "Forced trainers per 10 waves at this cadence.",
  W_VANILLA_CADENCE: "Ace/Youngster are pure vanilla PokeRogue (#345); forced-trainer cadence is ignored by design.",
  I_SPRINT_IGNORES_CADENCE: "Sprint forces trainers by chapter slot, not by cadence.",
  W_DAILY_IMMEDIATE: "This balance knob also changes today's Daily Run immediately.",
  W_CT_WINDOW_TAIL: "The last custom-trainer window runs past the final wave.",
  I_CUSTOM_ME_SPRINT_UNREACHABLE: "Custom encounter band sits above the Sprint ME max.",
});

// -----------------------------------------------------------------------------
// Small helpers
// -----------------------------------------------------------------------------

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

function isInt(value: unknown): value is number {
  return typeof value === "number" && Number.isInteger(value);
}

function inRange(value: unknown, [min, max]: readonly number[]): value is number {
  return typeof value === "number" && Number.isFinite(value) && value >= min && value <= max;
}

function sortedUnique(list: readonly number[]): number[] {
  return [...new Set(list)].sort((a, b) => a - b);
}

function clone<T>(value: T): T {
  return JSON.parse(JSON.stringify(value)) as T;
}

function sameJson(a: unknown, b: unknown): boolean {
  return JSON.stringify(a) === JSON.stringify(b);
}

// -----------------------------------------------------------------------------
// Mode / pacing structure (mirrors game-mode.ts + er-run-pacing.ts)
// -----------------------------------------------------------------------------

/** Modes that may opt into Sprint pacing (er-run-pacing supportsErSprintPacing). */
export function sprintCapable(mode: TimelineMode): boolean {
  return mode === "classic" || mode === "challenge" || mode === "fun";
}

/** Modes built with `isClassic: true` (getGameMode). */
export function isClassicFamily(mode: TimelineMode): boolean {
  return mode === "classic" || mode === "challenge" || mode === "fun" || mode === "coop" || mode === "llm";
}

/** The pacing a mode actually runs: non-Sprint-capable modes are always Normal. */
export function effectivePacing(mode: TimelineMode, pacing: TimelinePacing): TimelinePacing {
  return sprintCapable(mode) ? pacing : "normal";
}

/** First final wave (Endless repeats every 250). Fun follows Sprint (Appendix A1 fix). */
export function finalWaveFor(mode: TimelineMode, pacing: TimelinePacing): number {
  switch (mode) {
    case "classic":
    case "challenge":
    case "fun":
      return pacing === "sprint" ? 100 : 200;
    case "coop":
    case "llm":
      return 200;
    case "endless":
    case "splicedEndless":
      return 250;
    case "daily":
      return 50;
    case "showdown":
      return 1;
  }
}

export function isWaveFinal(wave: number, mode: TimelineMode, pacing: TimelinePacing): boolean {
  if (mode === "endless" || mode === "splicedEndless") {
    return wave % 250 === 0;
  }
  return wave === finalWaveFor(mode, pacing);
}

export function progressionWave(wave: number, pacing: TimelinePacing): number {
  return Math.max(1, Math.floor(wave)) * TIMELINE_DEFAULTS.locked.progressionScale[pacing];
}

/** GameMode.getWaveForDifficulty. */
export function difficultyWave(wave: number, mode: TimelineMode, pacing: TimelinePacing): number {
  if (mode === "daily") {
    return wave + 30 + Math.floor(wave / 5);
  }
  return effectivePacing(mode, pacing) === "sprint" ? progressionWave(wave, "sprint") : wave;
}

export function checkpointInterval(pacing: TimelinePacing): number {
  return TIMELINE_DEFAULTS.locked.checkpointInterval[pacing];
}

export function isCheckpointWave(wave: number, pacing: TimelinePacing): boolean {
  return wave > 0 && wave % checkpointInterval(pacing) === 0;
}

export function isChapterStart(wave: number, pacing: TimelinePacing): boolean {
  return wave > 0 && (wave - 1) % checkpointInterval(pacing) === 0;
}

export function chapterSlot(wave: number, pacing: TimelinePacing): number {
  return ((Math.max(1, wave) - 1) % checkpointInterval(pacing)) + 1;
}

export function chapterIndex(wave: number, pacing: TimelinePacing): number {
  return Math.floor((Math.max(1, wave) - 1) / checkpointInterval(pacing));
}

export function isMajorCheckpoint(wave: number, pacing: TimelinePacing): boolean {
  return wave > 0 && wave % TIMELINE_DEFAULTS.locked.majorCheckpointInterval[pacing] === 0;
}

/** GameMode.isBoss (Endless raid waves excluded: they need run state). */
export function isBossWave(wave: number, mode: TimelineMode, pacing: TimelinePacing): boolean {
  return effectivePacing(mode, pacing) === "sprint" ? isCheckpointWave(wave, "sprint") : wave % 10 === 0;
}

// -----------------------------------------------------------------------------
// Overrides: validation, resolution, normalisation, hashing
// -----------------------------------------------------------------------------

type FieldCheck = (value: unknown) => string | null;

function rangeOrSet(values: readonly number[]): FieldCheck {
  const isSet = values.length > 2;
  return value => {
    if (!isInt(value)) {
      return "must be an integer";
    }
    if (isSet ? !values.includes(value) : !inRange(value, values)) {
      return isSet ? `must be one of ${values.join(", ")}` : `must be ${values[0]}..${values[1]}`;
    }
    return null;
  };
}

const PACING_FIELD_CHECKS: Record<TimelinePacing, Record<keyof ErTimelinePacingOverride, FieldCheck>> = {
  normal: {
    mysteryEncounterMaxWave: rangeOrSet(TIMELINE_RANGES.mysteryEncounterMaxWave.normal),
    mysteryEncounterTarget: rangeOrSet(TIMELINE_RANGES.mysteryEncounterTarget.normal),
    finaleRoutingStartWave: rangeOrSet(TIMELINE_RANGES.finaleRoutingStartWave.normal),
    gymInterval: rangeOrSet(TIMELINE_RANGES.gymInterval.normal),
    earlyMovePowerCapWave: rangeOrSet(TIMELINE_RANGES.earlyMovePowerCapWave.normal),
  },
  sprint: {
    mysteryEncounterMaxWave: rangeOrSet(TIMELINE_RANGES.mysteryEncounterMaxWave.sprint),
    mysteryEncounterTarget: rangeOrSet(TIMELINE_RANGES.mysteryEncounterTarget.sprint),
    finaleRoutingStartWave: rangeOrSet(TIMELINE_RANGES.finaleRoutingStartWave.sprint),
    gymInterval: rangeOrSet(TIMELINE_RANGES.gymInterval.sprint),
    earlyMovePowerCapWave: rangeOrSet(TIMELINE_RANGES.earlyMovePowerCapWave.sprint),
  },
};

function checkGhostList(value: unknown, pacing: TimelinePacing): string | null {
  if (!Array.isArray(value)) {
    return "must be an array of waves";
  }
  const final = TIMELINE_DEFAULTS.locked.finalWave[pacing];
  if (value.length > TIMELINE_RANGES.ghostCount[pacing]) {
    return `at most ${TIMELINE_RANGES.ghostCount[pacing]} ghost waves`;
  }
  for (const wave of value) {
    if (!isInt(wave) || wave < 1 || wave > final) {
      return `waves must be integers 1..${final}`;
    }
  }
  return null;
}

function checkRivalList(value: unknown, pacing: TimelinePacing): string | null {
  if (!Array.isArray(value)) {
    return "must be an array of { wave, stage }";
  }
  const final = TIMELINE_DEFAULTS.locked.finalWave[pacing];
  if (value.length > TIMELINE_RANGES.rivalCount[pacing]) {
    return `at most ${TIMELINE_RANGES.rivalCount[pacing]} extra rivals`;
  }
  for (const entry of value) {
    if (!isRecord(entry) || Object.keys(entry).some(k => k !== "wave" && k !== "stage")) {
      return "entries must be { wave, stage }";
    }
    if (!isInt(entry.wave) || entry.wave < 1 || entry.wave > final) {
      return `rival waves must be integers 1..${final}`;
    }
    if (!RIVAL_STAGES.includes(entry.stage as ErRivalStage)) {
      return `stage must be one of ${RIVAL_STAGES.join(", ")}`;
    }
  }
  return null;
}

function checkVoucherCredit(value: unknown): string | null {
  if (!isRecord(value)) {
    return "must be { mode, rates? }";
  }
  for (const key of Object.keys(value)) {
    if (key !== "mode" && key !== "rates") {
      return `unknown key ${key}`;
    }
  }
  if (value.mode !== undefined && value.mode !== "off" && value.mode !== "additive") {
    return 'mode must be "off" or "additive"';
  }
  if (value.rates !== undefined && value.rates !== null) {
    if (!isRecord(value.rates)) {
      return "rates must be an object";
    }
    for (const [diff, rate] of Object.entries(value.rates)) {
      if (!["youngster", "ace", "elite", "hell"].includes(diff)) {
        return `unknown rate difficulty ${diff}`;
      }
      if (rate === null) {
        continue;
      }
      if (!inRange(rate, TIMELINE_RANGES.voucherRate) || Math.round((rate as number) * 4) !== (rate as number) * 4) {
        return "rates must be 0..5 in steps of 0.25";
      }
    }
  }
  return null;
}

function checkHandicap(value: unknown): string | null {
  if (!Array.isArray(value)) {
    return "must be an array of { belowProgressionWave, levels }";
  }
  if (value.length > TIMELINE_RANGES.hellHandicapRows) {
    return `at most ${TIMELINE_RANGES.hellHandicapRows} rows`;
  }
  let lastWave = 0;
  let lastLevels = Number.POSITIVE_INFINITY;
  for (const row of value) {
    if (!isRecord(row) || !isInt(row.belowProgressionWave) || !isInt(row.levels)) {
      return "rows must be integer { belowProgressionWave, levels }";
    }
    if (row.belowProgressionWave < 2 || row.belowProgressionWave > 200) {
      return "belowProgressionWave must be 2..200";
    }
    if (!inRange(row.levels, TIMELINE_RANGES.hellHandicapLevels)) {
      return "levels must be 1..20";
    }
    if (row.belowProgressionWave <= lastWave || row.levels >= lastLevels) {
      return "waves must ascend and levels strictly descend";
    }
    lastWave = row.belowProgressionWave;
    lastLevels = row.levels;
  }
  return null;
}

function checkYoungster(value: unknown): string | null {
  if (!isRecord(value) || !isInt(value.slot2) || !isInt(value.slot3)) {
    return "must be integer { slot2, slot3 }";
  }
  if (Object.keys(value).some(k => k !== "slot2" && k !== "slot3")) {
    return "only slot2 and slot3 are allowed";
  }
  const [min, max] = TIMELINE_RANGES.youngsterLevel;
  if (!(value.slot2 >= min && value.slot2 < value.slot3 && value.slot3 <= max)) {
    return "need 2 <= slot2 < slot3 <= 100";
  }
  return null;
}

/**
 * Shape and range check for a delta (or a whole file). `null` is accepted anywhere a field may be reset to
 * the shipped default (the worker's deepMerge deletes it). `meta` is server-managed and rejected.
 */
export function validateTimelineOverridesDelta(delta: unknown): { ok: true } | { ok: false; error: string } {
  const fail = (error: string) => ({ ok: false as const, error });
  if (!isRecord(delta)) {
    return fail("mode-timeline-overrides must be a JSON object");
  }
  for (const key of Object.keys(delta)) {
    if (!["schema", "schedules", "pacing", "difficulty", "meta"].includes(key)) {
      return fail(`unknown top-level key "${key}"`);
    }
  }
  if (delta.meta !== undefined) {
    return fail("meta is managed by the save worker and cannot be written by the editor");
  }
  if (delta.schema !== undefined && delta.schema !== 1) {
    return fail("schema must be 1");
  }
  if (delta.schedules !== undefined && delta.schedules !== null) {
    if (!isRecord(delta.schedules)) {
      return fail("schedules must be an object");
    }
    for (const [listKey, byPacing] of Object.entries(delta.schedules)) {
      if (listKey !== "ghostWaves" && listKey !== "extraRivals") {
        return fail(`unknown schedule "${listKey}" (mystery ghosts, Ace and Youngster schedules are locked)`);
      }
      if (byPacing === null) {
        continue;
      }
      if (!isRecord(byPacing)) {
        return fail(`schedules.${listKey} must be an object`);
      }
      for (const [pacing, byDiff] of Object.entries(byPacing)) {
        if (pacing !== "normal" && pacing !== "sprint") {
          return fail(`schedules.${listKey}: unknown pacing "${pacing}"`);
        }
        if (byDiff === null) {
          continue;
        }
        if (!isRecord(byDiff)) {
          return fail(`schedules.${listKey}.${pacing} must be an object`);
        }
        for (const [diff, list] of Object.entries(byDiff)) {
          if (diff !== "elite" && diff !== "hell") {
            return fail(`schedules.${listKey}.${pacing}: only elite and hell are editable (got "${diff}")`);
          }
          if (list === null) {
            continue;
          }
          const err = listKey === "ghostWaves" ? checkGhostList(list, pacing) : checkRivalList(list, pacing);
          if (err) {
            return fail(`schedules.${listKey}.${pacing}.${diff}: ${err}`);
          }
        }
      }
    }
  }
  if (delta.pacing !== undefined && delta.pacing !== null) {
    if (!isRecord(delta.pacing)) {
      return fail("pacing must be an object");
    }
    for (const [key, value] of Object.entries(delta.pacing)) {
      if (key === "earlyMovePowerStartPct") {
        if (value !== null && (!isInt(value) || !inRange(value, TIMELINE_RANGES.earlyMovePowerStartPct))) {
          return fail("pacing.earlyMovePowerStartPct must be an integer 10..100");
        }
        continue;
      }
      if (key !== "normal" && key !== "sprint") {
        return fail(`pacing: unknown key "${key}" (finalWave, progression scale and checkpoints are locked)`);
      }
      if (value === null) {
        continue;
      }
      if (!isRecord(value)) {
        return fail(`pacing.${key} must be an object`);
      }
      for (const [field, fieldValue] of Object.entries(value)) {
        if (field === "sprintVoucherCredit" && key === "sprint") {
          if (fieldValue === null) {
            continue;
          }
          const err = checkVoucherCredit(fieldValue);
          if (err) {
            return fail(`pacing.sprint.sprintVoucherCredit: ${err}`);
          }
          continue;
        }
        const check = PACING_FIELD_CHECKS[key][field as keyof ErTimelinePacingOverride];
        if (!check) {
          return fail(`pacing.${key}: "${field}" is not editable`);
        }
        if (fieldValue === null) {
          continue;
        }
        const err = check(fieldValue);
        if (err) {
          return fail(`pacing.${key}.${field} ${err}`);
        }
      }
    }
  }
  if (delta.difficulty !== undefined && delta.difficulty !== null) {
    if (!isRecord(delta.difficulty)) {
      return fail("difficulty must be an object");
    }
    for (const [key, value] of Object.entries(delta.difficulty)) {
      if (value === null) {
        continue;
      }
      if (key === "hellLevelHandicap") {
        const err = checkHandicap(value);
        if (err) {
          return fail(`difficulty.hellLevelHandicap: ${err}`);
        }
      } else if (key === "youngsterInnateUnlockLevels") {
        const err = checkYoungster(value);
        if (err) {
          return fail(`difficulty.youngsterInnateUnlockLevels: ${err}`);
        }
      } else {
        return fail(`difficulty: unknown key "${key}"`);
      }
    }
  }
  return { ok: true };
}

/** Resolve a (possibly partial / invalid) overrides file against the shipped defaults. Invalid fields warn and fall back. */
export function resolveTimeline(overrides: unknown, warn: (message: string) => void = () => {}): ResolvedTimeline {
  const o = isRecord(overrides) ? overrides : {};
  const schedules = isRecord(o.schedules) ? o.schedules : {};
  const pacingIn = isRecord(o.pacing) ? o.pacing : {};
  const difficultyIn = isRecord(o.difficulty) ? o.difficulty : {};
  const D = TIMELINE_DEFAULTS;

  const ghostWaves = {} as ResolvedTimeline["ghostWaves"];
  const extraRivals = {} as ResolvedTimeline["extraRivals"];
  for (const pacing of TIMELINE_PACINGS) {
    const ghostIn =
      isRecord(schedules.ghostWaves) && isRecord(schedules.ghostWaves[pacing]) ? schedules.ghostWaves[pacing] : {};
    const rivalIn =
      isRecord(schedules.extraRivals) && isRecord(schedules.extraRivals[pacing]) ? schedules.extraRivals[pacing] : {};
    ghostWaves[pacing] = {
      youngster: [],
      ace: [],
      elite: [...D.ghostWaves[pacing].elite],
      hell: [...D.ghostWaves[pacing].hell],
      mystery: [...D.locked.mysteryGhostWaves[pacing]],
    };
    extraRivals[pacing] = {
      youngster: [],
      ace: [],
      elite: clone(D.extraRivals[pacing].elite) as ErTimelineRivalEntry[],
      hell: clone(D.extraRivals[pacing].hell) as ErTimelineRivalEntry[],
      mystery: [],
    };
    for (const diff of TIMELINE_EDITABLE_DIFFICULTIES) {
      const ghosts = (ghostIn as Record<string, unknown>)[diff];
      if (ghosts !== undefined && ghosts !== null) {
        const err = checkGhostList(ghosts, pacing);
        if (err) {
          warn(`schedules.ghostWaves.${pacing}.${diff}: ${err}; using shipped default`);
        } else {
          ghostWaves[pacing][diff] = sortedUnique(ghosts as number[]);
        }
      }
      const rivals = (rivalIn as Record<string, unknown>)[diff];
      if (rivals !== undefined && rivals !== null) {
        const err = checkRivalList(rivals, pacing);
        if (err) {
          warn(`schedules.extraRivals.${pacing}.${diff}: ${err}; using shipped default`);
        } else {
          const byWave = new Map<number, ErRivalStage>();
          for (const entry of rivals as ErTimelineRivalEntry[]) {
            byWave.set(entry.wave, entry.stage);
          }
          extraRivals[pacing][diff] = [...byWave.entries()]
            .sort(([a], [b]) => a - b)
            .map(([wave, stage]) => ({ wave, stage }));
        }
      }
    }
  }

  const resolvePacing = (pacing: TimelinePacing): ResolvedPacing => {
    const src = isRecord(pacingIn[pacing]) ? (pacingIn[pacing] as Record<string, unknown>) : {};
    const out: ResolvedPacing = {
      finalWave: D.locked.finalWave[pacing],
      progressionScale: D.locked.progressionScale[pacing],
      checkpointInterval: D.locked.checkpointInterval[pacing],
      majorCheckpointInterval: D.locked.majorCheckpointInterval[pacing],
      mysteryEncounterMaxWave: D.pacing[pacing].mysteryEncounterMaxWave,
      mysteryEncounterTarget: D.pacing[pacing].mysteryEncounterTarget,
      finaleRoutingStartWave: D.pacing[pacing].finaleRoutingStartWave,
      gymInterval: D.pacing[pacing].gymInterval,
      earlyMovePowerCapWave: D.pacing[pacing].earlyMovePowerCapWave,
    };
    for (const field of Object.keys(PACING_FIELD_CHECKS[pacing]) as Array<keyof ErTimelinePacingOverride>) {
      const value = src[field];
      if (value === undefined || value === null) {
        continue;
      }
      const err = PACING_FIELD_CHECKS[pacing][field](value);
      if (err) {
        warn(`pacing.${pacing}.${field} ${err}; using shipped default`);
      } else {
        out[field] = value as number;
      }
    }
    return out;
  };

  const sprintSrc = isRecord(pacingIn.sprint) ? pacingIn.sprint : {};
  const voucherDefault = D.pacing.sprint.sprintVoucherCredit;
  const sprintVoucherCredit = {
    mode: voucherDefault.mode as "off" | "additive",
    rates: { ...voucherDefault.rates } as Record<SprintVoucherDifficulty, number>,
  };
  if (sprintSrc.sprintVoucherCredit !== undefined && sprintSrc.sprintVoucherCredit !== null) {
    const err = checkVoucherCredit(sprintSrc.sprintVoucherCredit);
    if (err) {
      warn(`pacing.sprint.sprintVoucherCredit: ${err}; using shipped default`);
    } else {
      const credit = sprintSrc.sprintVoucherCredit as ErTimelineSprintVoucherCredit;
      sprintVoucherCredit.mode = credit.mode ?? "off";
      for (const [diff, rate] of Object.entries(credit.rates ?? {})) {
        if (typeof rate === "number") {
          sprintVoucherCredit.rates[diff as SprintVoucherDifficulty] = rate;
        }
      }
    }
  }

  let earlyMovePowerStartPct: number = D.pacing.earlyMovePowerStartPct;
  if (pacingIn.earlyMovePowerStartPct !== undefined && pacingIn.earlyMovePowerStartPct !== null) {
    if (
      isInt(pacingIn.earlyMovePowerStartPct)
      && inRange(pacingIn.earlyMovePowerStartPct, TIMELINE_RANGES.earlyMovePowerStartPct)
    ) {
      earlyMovePowerStartPct = pacingIn.earlyMovePowerStartPct;
    } else {
      warn("pacing.earlyMovePowerStartPct must be an integer 10..100; using shipped default");
    }
  }

  let hellLevelHandicap = clone(D.difficulty.hellLevelHandicap) as ErTimelineHellHandicapStep[];
  if (difficultyIn.hellLevelHandicap !== undefined && difficultyIn.hellLevelHandicap !== null) {
    const err = checkHandicap(difficultyIn.hellLevelHandicap);
    if (err) {
      warn(`difficulty.hellLevelHandicap: ${err}; using shipped default`);
    } else {
      hellLevelHandicap = clone(difficultyIn.hellLevelHandicap as ErTimelineHellHandicapStep[]);
    }
  }
  let youngsterInnateUnlockLevels = { ...D.difficulty.youngsterInnateUnlockLevels };
  if (difficultyIn.youngsterInnateUnlockLevels !== undefined && difficultyIn.youngsterInnateUnlockLevels !== null) {
    const err = checkYoungster(difficultyIn.youngsterInnateUnlockLevels);
    if (err) {
      warn(`difficulty.youngsterInnateUnlockLevels: ${err}; using shipped default`);
    } else {
      const y = difficultyIn.youngsterInnateUnlockLevels as { slot2: number; slot3: number };
      youngsterInnateUnlockLevels = { slot2: y.slot2, slot3: y.slot3 };
    }
  }

  return {
    ghostWaves,
    extraRivals,
    pacing: {
      normal: resolvePacing("normal"),
      sprint: resolvePacing("sprint"),
      earlyMovePowerStartPct,
      sprintVoucherCredit,
    },
    difficulty: { hellLevelHandicap, youngsterInnateUnlockLevels },
  };
}

/** The shipped-default resolution (memoised; never mutate the result). */
let defaultResolved: ResolvedTimeline | null = null;
export function defaultTimeline(): ResolvedTimeline {
  defaultResolved ??= resolveTimeline({ schema: 1 });
  return defaultResolved;
}

/**
 * Re-express a resolved timeline as the minimal payload: every field equal to its shipped default is
 * dropped. Locked and meta fields never appear. Deterministic key and list order.
 */
export function compactTimeline(resolved: ResolvedTimeline): ErTimelinePayload {
  const base = defaultTimeline();
  const out: ErTimelinePayload = { schema: 1 };
  const schedules: NonNullable<ErTimelinePayload["schedules"]> = {};
  for (const listKey of ["ghostWaves", "extraRivals"] as const) {
    for (const pacing of TIMELINE_PACINGS) {
      for (const diff of TIMELINE_EDITABLE_DIFFICULTIES) {
        const value = resolved[listKey][pacing][diff];
        if (!sameJson(value, base[listKey][pacing][diff])) {
          const byPacing = (schedules[listKey] ??= {}) as Record<string, Record<string, unknown>>;
          (byPacing[pacing] ??= {})[diff] = clone(value);
        }
      }
    }
  }
  if (Object.keys(schedules).length > 0) {
    out.schedules = schedules;
  }
  const pacingOut: NonNullable<ErTimelinePayload["pacing"]> = {};
  for (const pacing of TIMELINE_PACINGS) {
    const fields: Record<string, unknown> = {};
    for (const field of Object.keys(PACING_FIELD_CHECKS[pacing]) as Array<keyof ErTimelinePacingOverride>) {
      if (resolved.pacing[pacing][field] !== base.pacing[pacing][field]) {
        fields[field] = resolved.pacing[pacing][field];
      }
    }
    if (pacing === "sprint" && !sameJson(resolved.pacing.sprintVoucherCredit, base.pacing.sprintVoucherCredit)) {
      const credit: ErTimelineSprintVoucherCredit = { mode: resolved.pacing.sprintVoucherCredit.mode };
      const rates: Partial<Record<SprintVoucherDifficulty, number>> = {};
      for (const diff of ["youngster", "ace", "elite", "hell"] as const) {
        if (resolved.pacing.sprintVoucherCredit.rates[diff] !== base.pacing.sprintVoucherCredit.rates[diff]) {
          rates[diff] = resolved.pacing.sprintVoucherCredit.rates[diff];
        }
      }
      if (Object.keys(rates).length > 0) {
        credit.rates = rates;
      }
      fields.sprintVoucherCredit = credit;
    }
    if (Object.keys(fields).length > 0) {
      (pacingOut as Record<string, unknown>)[pacing] = fields;
    }
  }
  if (resolved.pacing.earlyMovePowerStartPct !== base.pacing.earlyMovePowerStartPct) {
    pacingOut.earlyMovePowerStartPct = resolved.pacing.earlyMovePowerStartPct;
  }
  if (Object.keys(pacingOut).length > 0) {
    out.pacing = pacingOut;
  }
  const difficultyOut: NonNullable<ErTimelinePayload["difficulty"]> = {};
  if (!sameJson(resolved.difficulty.hellLevelHandicap, base.difficulty.hellLevelHandicap)) {
    difficultyOut.hellLevelHandicap = clone(resolved.difficulty.hellLevelHandicap);
  }
  if (!sameJson(resolved.difficulty.youngsterInnateUnlockLevels, base.difficulty.youngsterInnateUnlockLevels)) {
    difficultyOut.youngsterInnateUnlockLevels = { ...resolved.difficulty.youngsterInnateUnlockLevels };
  }
  if (Object.keys(difficultyOut).length > 0) {
    out.difficulty = difficultyOut;
  }
  return out;
}

/** Resolve then compact: drops meta, invalid fields and default-equal fields. */
export function normalizeTimelineOverrides(overrides: unknown): ErTimelinePayload {
  return compactTimeline(resolveTimeline(overrides));
}

/** True when the payload carries no non-default rule. */
export function isVanillaTimeline(overrides: unknown): boolean {
  return Object.keys(normalizeTimelineOverrides(overrides)).length === 1;
}

/** Co-op/save parity hash. Meta-only, default-equal and empty files all hash to `"vanilla"`. */
export function computeTimelineHash(overrides: unknown): string {
  const normalized = normalizeTimelineOverrides(overrides);
  return Object.keys(normalized).length === 1 ? "vanilla" : hashCanonical(normalized);
}

// -----------------------------------------------------------------------------
// Daily UTC rollover guard (§4.4)
// -----------------------------------------------------------------------------

export function nextUtcMidnightIso(nowMs: number): string {
  const d = new Date(nowMs);
  return new Date(Date.UTC(d.getUTCFullYear(), d.getUTCMonth(), d.getUTCDate() + 1)).toISOString();
}

/** The slice of the rules a Daily Run reads. */
export function timelineDailyProjection(overrides: unknown): unknown {
  const r = resolveTimeline(overrides);
  const upTo50 = (list: number[]) => list.filter(w => w <= 50);
  return {
    ghosts: { elite: upTo50(r.ghostWaves.normal.elite), hell: upTo50(r.ghostWaves.normal.hell) },
    rivals: {
      elite: r.extraRivals.normal.elite.filter(e => e.wave <= 50),
      hell: r.extraRivals.normal.hell.filter(e => e.wave <= 50),
    },
    difficulty: r.difficulty,
    earlyMovePowerStartPct: r.pacing.earlyMovePowerStartPct,
    earlyMovePowerCapWave: r.pacing.normal.earlyMovePowerCapWave,
  };
}

/**
 * Compute the `meta.daily` stamp for a commit that turns `previousFile` into `nextFile`.
 * - Projection unchanged: keep a still-pending deferral, drop an expired one.
 * - Projection changed: keep a still-pending deferral (its `previous` is what today's Daily already uses),
 *   otherwise defer to the next UTC midnight with the pre-commit payload as `previous`.
 */
export function stampTimelineDailyMeta(
  previousFile: ErModeTimelineOverrides | null | undefined,
  nextFile: ErModeTimelineOverrides,
  nowMs: number,
): ErTimelineDailyMeta | undefined {
  const pending = previousFile?.meta?.daily;
  const stillPending = pending != null && nowMs < Date.parse(pending.effectiveFromUtc);
  const changed = !sameJson(timelineDailyProjection(previousFile ?? {}), timelineDailyProjection(nextFile));
  if (stillPending) {
    return clone(pending);
  }
  if (!changed) {
    return;
  }
  return { effectiveFromUtc: nextUtcMidnightIso(nowMs), previous: normalizeTimelineOverrides(previousFile ?? {}) };
}

/** The payload a Daily Run started at `nowMs` must use. */
export function resolveDailyPayload(
  file: ErModeTimelineOverrides | null | undefined,
  nowMs: number,
): ErTimelinePayload {
  const daily = file?.meta?.daily;
  if (daily != null && nowMs < Date.parse(daily.effectiveFromUtc)) {
    return normalizeTimelineOverrides(daily.previous);
  }
  return normalizeTimelineOverrides(file ?? {});
}

// -----------------------------------------------------------------------------
// Schedules
// -----------------------------------------------------------------------------

export function gymIntervalFor(ctx: Pick<TimelineCtx, "mode" | "pacing">, r: ResolvedTimeline): number {
  if (!isClassicFamily(ctx.mode)) {
    return 30;
  }
  return r.pacing[effectivePacing(ctx.mode, ctx.pacing)].gymInterval;
}

export function gymOffsetFor(ctx: Pick<TimelineCtx, "mode" | "pacing" | "seedB">): number {
  if (effectivePacing(ctx.mode, ctx.pacing) === "sprint") {
    return TIMELINE_DEFAULTS.locked.gymOffset.sprint;
  }
  return ctx.seedB && isClassicFamily(ctx.mode)
    ? TIMELINE_DEFAULTS.locked.gymOffset.normalSeedB
    : TIMELINE_DEFAULTS.locked.gymOffset.normalSeedA;
}

/** GameMode.isTrainerBoss for a non-END biome (includes the final wave, as the game does). */
export function isTrainerBossWave(wave: number, ctx: TimelineCtx, r: ResolvedTimeline): boolean {
  if (ctx.mode === "daily") {
    return wave > 10 && wave < 50 && wave % 10 === 0;
  }
  return wave % gymIntervalFor(ctx, r) === gymOffsetFor(ctx);
}

/** The scheduled gym (GameMode.isWaveTrainer gym branch: never the final wave). */
export function isGymWave(wave: number, ctx: TimelineCtx, r: ResolvedTimeline): boolean {
  if (ctx.mode === "daily" || ctx.mode === "showdown") {
    return false;
  }
  return wave % gymIntervalFor(ctx, r) === gymOffsetFor(ctx) && !isWaveFinal(wave, ctx.mode, ctx.pacing);
}

export function gymWaves(ctx: TimelineCtx, r: ResolvedTimeline): number[] {
  const final = finalWaveFor(ctx.mode, ctx.pacing);
  const out: number[] = [];
  for (let w = 1; w <= final; w++) {
    if (isGymWave(w, ctx, r)) {
      out.push(w);
    }
  }
  return out;
}

/** Both seed alignments' gyms (Sprint ignores the seed, so both lists are equal). */
export function gymWavesBoth(ctx: TimelineCtx, r: ResolvedTimeline): { seedA: number[]; seedB: number[] } {
  return { seedA: gymWaves({ ...ctx, seedB: false }, r), seedB: gymWaves({ ...ctx, seedB: true }, r) };
}

export function fixedBattleWaves(mode: TimelineMode, pacing: TimelinePacing): number[] {
  if (!isClassicFamily(mode)) {
    return [];
  }
  const table = effectivePacing(mode, pacing) === "sprint" ? SPRINT_STORY_SOURCE_WAVES : CLASSIC_FIXED_BATTLES;
  return Object.keys(table)
    .map(Number)
    .sort((a, b) => a - b);
}

export function fixedBattleLabel(wave: number, mode: TimelineMode, pacing: TimelinePacing): string | null {
  if (!isClassicFamily(mode)) {
    return null;
  }
  const source = effectivePacing(mode, pacing) === "sprint" ? SPRINT_STORY_SOURCE_WAVES[wave] : wave;
  return source === undefined ? null : (CLASSIC_FIXED_BATTLES[source] ?? null);
}

export function storySourceWave(wave: number, pacing: TimelinePacing): number {
  return pacing === "sprint" ? (SPRINT_STORY_SOURCE_WAVES[wave] ?? wave) : wave;
}

export function ghostWavesFor(r: ResolvedTimeline, pacing: TimelinePacing, difficulty: TimelineDifficulty): number[] {
  return r.ghostWaves[pacing][difficulty] ?? [];
}

export function extraRivalsFor(
  r: ResolvedTimeline,
  pacing: TimelinePacing,
  difficulty: TimelineDifficulty,
): ErTimelineRivalEntry[] {
  return r.extraRivals[pacing][difficulty] ?? [];
}

export function extraRivalAt(
  wave: number,
  r: ResolvedTimeline,
  pacing: TimelinePacing,
  difficulty: TimelineDifficulty,
): ErRivalStage | null {
  return extraRivalsFor(r, pacing, difficulty).find(e => e.wave === wave)?.stage ?? null;
}

export interface RivalSequenceEntry extends ErTimelineRivalEntry {
  extra: boolean;
  /** Index into ER_RIVAL_LADDER this encounter fields. */
  ladderIndex: number;
}

/** Canonical + extra rivals in wave order, each with its ER team ladder stage (er-trainer-runtime-hook stageFor). */
export function rivalSequence(
  r: ResolvedTimeline,
  pacing: TimelinePacing,
  difficulty: TimelineDifficulty,
): RivalSequenceEntry[] {
  const all = [
    ...CANONICAL_RIVALS[pacing].map(e => ({ ...e, extra: false })),
    ...extraRivalsFor(r, pacing, difficulty).map(e => ({ ...e, extra: true })),
  ];
  // Stable sort by wave keeps canonical before extra on a shared wave (as erRivalWaveSequence does).
  all.sort((a, b) => a.wave - b.wave);
  return all.map((e, pos) => ({ ...e, ladderIndex: rivalStageAt(pos, all.length) }));
}

export function rivalStageAt(pos: number, len: number): number {
  return Math.round((len > 1 ? pos / (len - 1) : 1) * (ER_RIVAL_LADDER.length - 1));
}

/** Position in the ghost gauntlet (drives the triple-battle roll); -1 when not a scheduled ghost. */
export function ghostGauntletIndex(
  wave: number,
  r: ResolvedTimeline,
  pacing: TimelinePacing,
  difficulty: TimelineDifficulty,
): number {
  return ghostWavesFor(r, pacing, difficulty).indexOf(wave);
}

/** The effective Normal-pacing cadence (tuning override, else shipped default; undefined = no forcing). */
export function effectiveCadence(
  difficulty: TimelineDifficulty,
  knobs: Pick<TimelineKnobs, "trainerCadence">,
): number | undefined {
  const tuned = knobs.trainerCadence[difficulty];
  if (typeof tuned === "number" && tuned >= 1) {
    return Math.floor(tuned);
  }
  return DEFAULT_TRAINER_CADENCE[difficulty];
}

/** er-battle-frequency erForcesTrainerWave, exactly (no gym/fixed exclusions). */
export function cadenceForcesTrainer(
  wave: number,
  r: ResolvedTimeline,
  pacing: TimelinePacing,
  difficulty: TimelineDifficulty,
  knobs: Pick<TimelineKnobs, "trainerCadence">,
): boolean {
  if (pacing === "sprint") {
    const slot = chapterSlot(wave, "sprint");
    return (
      extraRivalAt(wave, r, pacing, difficulty) === null
      && ((difficulty === "elite" && slot === 3) || (difficulty === "hell" && slot >= 2 && slot <= 4))
    );
  }
  const cadence = effectiveCadence(difficulty, knobs);
  if (cadence === undefined || extraRivalAt(wave, r, pacing, difficulty) !== null) {
    return false;
  }
  return wave % cadence === 0;
}

/** er-battle-frequency erSprintForcedTrainerSlots. */
export function sprintForcedSlots(difficulty: TimelineDifficulty, scheduledSlots: readonly number[]): number[] {
  const scheduled = new Set(scheduledSlots.filter(slot => slot >= 1 && slot <= 4));
  if (difficulty === "elite") {
    return scheduled.size > 0 ? [] : [3];
  }
  if (difficulty === "hell") {
    const required = Math.max(0, 3 - scheduled.size);
    return [2, 3, 4].filter(slot => !scheduled.has(slot)).slice(0, required);
  }
  return [];
}

/**
 * Whether the run deterministically forces a generic trainer on `wave` (GameMode.isWaveTrainer's
 * forced branches, without the random biome roll).
 */
export function forcedTrainerWave(wave: number, ctx: TimelineCtx, r: ResolvedTimeline, knobs: TimelineKnobs): boolean {
  if (!isClassicFamily(ctx.mode)) {
    return false;
  }
  const pacing = effectivePacing(ctx.mode, ctx.pacing);
  const fixed = new Set(fixedBattleWaves(ctx.mode, pacing));
  if (pacing === "sprint") {
    if (isChapterStart(wave, "sprint") || isCheckpointWave(wave, "sprint")) {
      return false;
    }
    const slot = chapterSlot(wave, "sprint");
    const ghosts = ghostWavesFor(r, pacing, ctx.difficulty);
    if (ctx.difficulty !== "elite" && ctx.difficulty !== "hell") {
      return false;
    }
    const chapterStart = wave - slot + 1;
    const scheduled: number[] = [];
    for (let s = 1; s <= 4; s++) {
      const w = chapterStart + s - 1;
      if (fixed.has(w) || extraRivalAt(w, r, pacing, ctx.difficulty) !== null || ghosts.includes(w)) {
        scheduled.push(s);
      }
    }
    return sprintForcedSlots(ctx.difficulty, scheduled).includes(slot);
  }
  if (wave % 10 === 1 || wave % 10 === 0) {
    return false;
  }
  return (
    cadenceForcesTrainer(wave, r, pacing, ctx.difficulty, knobs) && !isTrainerBossWave(wave, ctx, r) && !fixed.has(wave)
  );
}

/** Forced trainers per 10 waves at a Normal cadence (x0 and x1 waves never host one). */
export function cadenceDensityPer10(cadence: number): number {
  if (!(cadence >= 1)) {
    return 0;
  }
  let hits = 0;
  for (let w = 1; w <= 1000; w++) {
    if (w % cadence === 0 && w % 10 !== 0 && w % 10 !== 1) {
      hits++;
    }
  }
  return Math.round((hits / 100) * 100) / 100;
}

// -----------------------------------------------------------------------------
// Curves
// -----------------------------------------------------------------------------

/** Early-wave move power. Showdown is exempt (Appendix A3 fix): its wave-1 duel deals full power. */
export function earlyMovePowerMult(
  wave: number,
  mode: TimelineMode,
  pacing: TimelinePacing,
  r: ResolvedTimeline,
): number {
  if (mode === "showdown") {
    return 1;
  }
  const capWave = r.pacing[effectivePacing(mode, pacing)].earlyMovePowerCapWave;
  const start = r.pacing.earlyMovePowerStartPct / 100;
  const w = Math.max(1, Math.floor(Number.isFinite(wave) ? wave : capWave));
  if (w >= capWave || start >= 1) {
    return 1;
  }
  return start + ((1 - start) * (w - 1)) / (capWave - 1);
}

export function hellHandicapAt(progressionWaveValue: number, r: ResolvedTimeline): number {
  for (const step of r.difficulty.hellLevelHandicap) {
    if (progressionWaveValue < step.belowProgressionWave) {
      return step.levels;
    }
  }
  return 0;
}

export function youngsterFreeInnateSlots(level: number, r: ResolvedTimeline): number {
  const { slot2, slot3 } = r.difficulty.youngsterInnateUnlockLevels;
  if (level >= slot3) {
    return 3;
  }
  if (level >= slot2) {
    return 2;
  }
  return 1;
}

/** GameMode.getMysteryEncounterLegalWaves (Fun follows Sprint: Appendix A1 fix). */
export function meLegalWaves(mode: TimelineMode, pacing: TimelinePacing, r: ResolvedTimeline): [number, number] {
  switch (mode) {
    case "classic":
    case "challenge":
    case "coop":
    case "fun":
      return [1, r.pacing[effectivePacing(mode, pacing)].mysteryEncounterMaxWave];
    default:
      return [0, 0];
  }
}

export function meTarget(mode: TimelineMode, pacing: TimelinePacing, r: ResolvedTimeline): number {
  return r.pacing[effectivePacing(mode, pacing)].mysteryEncounterTarget;
}

/** battle-scene isMysteryEncounterValidForWave, minus run state. */
export function isMeEligibleWave(
  wave: number,
  mode: TimelineMode,
  pacing: TimelinePacing,
  r: ResolvedTimeline,
): boolean {
  const [min, max] = meLegalWaves(mode, pacing, r);
  if (max === 0 || wave < min || wave > max) {
    return false;
  }
  const p = effectivePacing(mode, pacing);
  return !isBossWave(wave, mode, p) && !(p === "sprint" ? isChapterStart(wave, "sprint") : wave % 10 === 1);
}

export function finaleStartFor(pacing: TimelinePacing, r: ResolvedTimeline): number {
  return r.pacing[pacing].finaleRoutingStartWave;
}

export function lateGameMargin(pacing: TimelinePacing, r: ResolvedTimeline): number {
  return r.pacing[pacing].finalWave - r.pacing[pacing].finaleRoutingStartWave;
}

export function endEntryWave(pacing: TimelinePacing): number {
  const final = TIMELINE_DEFAULTS.locked.finalWave[pacing];
  return pacing === "sprint" ? Math.max(1, final - 4) : Math.max(1, final - 9);
}

/** Battle.getLevelForWave base (before the Gaussian offset). */
export function enemyLevelBase(dw: number, knobs: Pick<TimelineKnobs, "waveSlope" | "quadDivisor">): number {
  return 1 + dw / knobs.waveSlope + (dw / knobs.quadDivisor) ** 2;
}

/** Boss level band [lo, hi] (final boss rounds up to the next 25). */
export function bossLevelBand(
  dw: number,
  knobs: Pick<TimelineKnobs, "waveSlope" | "quadDivisor" | "bossMult">,
  isFinal: boolean,
): [number, number] {
  const ret = Math.floor(enemyLevelBase(dw, knobs) * knobs.bossMult);
  if (isFinal) {
    const capped = Math.ceil(ret / 25) * 25;
    return [capped, capped];
  }
  const spread = Math.floor(dw / 10);
  return [ret - spread, ret + spread];
}

/** GameMode.getMaxExpLevelForWave (divisors are hardcoded in the engine). */
export function playerExpCap(wave: number, mode: TimelineMode, pacing: TimelinePacing): number {
  const dw =
    mode === "daily"
      ? difficultyWave(Math.ceil(Math.max(1, wave) / 10) * 10, mode, pacing)
      : Math.ceil(difficultyWave(Math.max(1, wave), mode, pacing) / 10) * 10;
  const base = (1 + dw / 2 + (dw / 25) ** 2) * 1.2;
  return Math.ceil(base / 2) * 2 + 2;
}

/** Trainer BST cap at a progression wave; null = uncapped (or a vanilla difficulty). */
export function bstCapAt(
  pw: number,
  difficulty: TimelineDifficulty,
  isBoss: boolean,
  knobs: Pick<TimelineKnobs, "eliteBstCaps" | "hellBstCaps" | "bstBossHeadroom">,
): number | null {
  if (difficulty !== "elite" && difficulty !== "hell" && difficulty !== "mystery") {
    return null;
  }
  const ladder = difficulty === "elite" ? knobs.eliteBstCaps : knobs.hellBstCaps;
  for (const [maxWave, cap] of ladder) {
    if (pw <= maxWave) {
      return cap + (isBoss ? knobs.bstBossHeadroom : 0);
    }
  }
  return null;
}

export function legendAllowed(
  pw: number,
  difficulty: TimelineDifficulty,
  knobs: Pick<TimelineKnobs, "legendFromWave">,
): boolean {
  return difficulty === "hell" || difficulty === "mystery" || pw >= knobs.legendFromWave;
}

export function megaAllowed(
  pw: number,
  difficulty: TimelineDifficulty,
  knobs: Pick<TimelineKnobs, "megaMinWaveNonHell">,
): boolean {
  return difficulty === "hell" || difficulty === "mystery" || pw >= knobs.megaMinWaveNonHell;
}

export function wardStoneActive(
  pw: number,
  difficulty: TimelineDifficulty,
  knobs: Pick<TimelineKnobs, "wardStoneFromWave">,
): boolean {
  const key = difficulty === "mystery" ? "hell" : difficulty === "youngster" ? "ace" : difficulty;
  return pw >= knobs.wardStoneFromWave[key];
}

export function trainerStrengthFrac(
  pw: number,
  difficulty: TimelineDifficulty,
  knobs: Pick<TimelineKnobs, "waveProgressionSpan">,
): number {
  const span =
    difficulty === "hell" || difficulty === "mystery"
      ? knobs.waveProgressionSpan.hell
      : knobs.waveProgressionSpan.elite;
  return Math.max(0, Math.min(1, pw / span));
}

/** er-reward-rates getErRewardTier. */
export function rewardTierAt(
  wave: number,
  pacing: TimelinePacing,
  knobs: Pick<TimelineKnobs, "tierEquivalentWaves">,
): number {
  const eq = Math.min(200, Math.max(1, Math.floor(wave)) * TIMELINE_DEFAULTS.locked.progressionScale[pacing]);
  return Math.min(9, Math.floor((eq - 1) / knobs.tierEquivalentWaves)) + 1;
}

/** Hell Training Cache payout waves (equivalent 50/100/150/200). */
export function trainingCacheWaves(pacing: TimelinePacing): number[] {
  const scale = TIMELINE_DEFAULTS.locked.progressionScale[pacing];
  return [50, 100, 150, 200].map(eq => eq / scale);
}

/** victory-phase Super EXP Charm waves: checkpoint waves with pw % 30 === (seedB ? 0 : 20), pw ≤ 250. */
export function superExpCharmWaves(ctx: TimelineCtx): number[] {
  const pacing = effectivePacing(ctx.mode, ctx.pacing);
  const final = finalWaveFor(ctx.mode, pacing);
  const target =
    ctx.mode === "endless" || ctx.mode === "splicedEndless" ? 10 : ctx.seedB && isClassicFamily(ctx.mode) ? 0 : 20;
  const out: number[] = [];
  for (let w = 1; w <= final; w++) {
    const checkpoint = pacing === "sprint" ? isCheckpointWave(w, "sprint") : w % 10 === 0;
    const pw = pacing === "sprint" ? progressionWave(w, "sprint") : w;
    if (checkpoint && pw <= 250 && pw % 30 === target) {
      out.push(w);
    }
  }
  return out;
}

/** trainer-party-template getGymLeaderPartyTemplate for Classic/Challenge (raw run wave). */
export function gymTemplateAt(wave: number): number {
  if (wave <= 20) {
    return 1;
  }
  if (wave <= 30) {
    return 2;
  }
  if (wave <= 60) {
    return 3;
  }
  if (wave <= 90) {
    return 4;
  }
  return 5;
}

/** One Sprint trainer-victory voucher step: credit += rate; payout floor(credit). */
export function sprintVoucherCreditStep(
  credit: number,
  difficulty: TimelineDifficulty,
  r: ResolvedTimeline,
): { credit: number; awards: number } {
  const key: SprintVoucherDifficulty = difficulty === "mystery" ? "hell" : difficulty;
  const next = credit + r.pacing.sprintVoucherCredit.rates[key];
  const awards = Math.floor(next);
  return { credit: next - awards, awards };
}

/** Expected extra vouchers per Sprint run from the add-on (trainer victories × rate). */
export function expectedSprintVoucherExtra(
  difficulty: TimelineDifficulty,
  r: ResolvedTimeline,
  knobs: TimelineKnobs,
): number {
  if (r.pacing.sprintVoucherCredit.mode !== "additive") {
    return 0;
  }
  const ctx: TimelineCtx = { mode: "classic", pacing: "sprint", difficulty, seedB: false };
  let trainers = 0;
  for (let w = 1; w <= 100; w++) {
    const snap = battleKindAt(w, ctx, r, knobs);
    if (snap !== "wild" && snap !== "final") {
      trainers++;
    }
  }
  const key: SprintVoucherDifficulty = difficulty === "mystery" ? "hell" : difficulty;
  return Math.floor(trainers * r.pacing.sprintVoucherCredit.rates[key]);
}

export interface CustomTrainerWindow {
  index: number;
  from: number;
  to: number;
  chancePct: number;
}

/** Custom-trainer windows on the run axis (er-custom-trainers). */
export function customTrainerWindows(
  knobs: Pick<TimelineKnobs, "ctr">,
  mode: TimelineMode,
  pacing: TimelinePacing,
): { windows: CustomTrainerWindow[]; expected: number; tailPastFinal: boolean } {
  const final = finalWaveFor(mode, pacing);
  const size = Math.max(1, Math.floor(knobs.ctr.windowSize));
  const windows: CustomTrainerWindow[] = [];
  for (let from = 1, index = 0; from <= final; from += size, index++) {
    windows.push({ index, from, to: from + size - 1, chancePct: knobs.ctr.windowChancePct });
  }
  return {
    windows,
    expected: Math.round((final / size) * (knobs.ctr.windowChancePct / 100) * 10) / 10,
    tailPastFinal: windows.length > 0 && windows.at(-1).to > final,
  };
}

/** Biome overstay notoriety envelope (er-biome-notoriety): ramp over 10 waves after the free window. */
export function notorietyEnvelope(overstayWaves: number): { bst: number; level: number } {
  const t = Math.min(1, Math.max(0, overstayWaves) / 10);
  return { bst: Math.round(t * 100), level: Math.round(t * 10) };
}

/** Closed-form inverse of the level curve from the W100 / W200 base levels (§3.3). */
export function solveLevelCurve(
  level100: number,
  level200: number,
): { waveSlope: number; quadDivisor: number; feasible: boolean } {
  const y = (level200 - 2 * level100 + 1) / 20000;
  const x = (level100 - 1 - 10000 * y) / 100;
  const feasible = y > 0 && x > 0;
  const clamp = (v: number, lo: number, hi: number) => Math.min(hi, Math.max(lo, v));
  const waveSlope = clamp(x > 0 ? 1 / x : 10, 0.5, 10);
  const quadDivisor = clamp(y > 0 ? 1 / Math.sqrt(y) : 100, 5, 100);
  return {
    waveSlope: Math.round(waveSlope * 1000) / 1000,
    quadDivisor: Math.round(quadDivisor * 1000) / 1000,
    feasible,
  };
}

// -----------------------------------------------------------------------------
// Snapshots and milestones
// -----------------------------------------------------------------------------

export type TimelineBattleKind = "final" | "fixed" | "gym" | "boss" | "rival" | "ghost" | "forced-trainer" | "wild";

/** The deterministic battle kind of a wave (random biome trainer rolls show as "wild"). */
export function battleKindAt(
  wave: number,
  ctx: TimelineCtx,
  r: ResolvedTimeline,
  knobs: TimelineKnobs,
): TimelineBattleKind {
  const pacing = effectivePacing(ctx.mode, ctx.pacing);
  if (isWaveFinal(wave, ctx.mode, pacing)) {
    return "final";
  }
  if (fixedBattleWaves(ctx.mode, pacing).includes(wave)) {
    return "fixed";
  }
  if (isGymWave(wave, ctx, r)) {
    return "gym";
  }
  if (isClassicFamily(ctx.mode) && extraRivalAt(wave, r, pacing, ctx.difficulty) !== null) {
    return "rival";
  }
  if (isClassicFamily(ctx.mode) && ghostWavesFor(r, pacing, ctx.difficulty).includes(wave)) {
    return "ghost";
  }
  if (isBossWave(wave, ctx.mode, pacing)) {
    return "boss";
  }
  if (forcedTrainerWave(wave, ctx, r, knobs)) {
    return "forced-trainer";
  }
  return "wild";
}

export interface WaveSnapshot {
  wave: number;
  pacing: TimelinePacing;
  progressionWave: number;
  difficultyWave: number;
  chapter: number;
  slot: number;
  kind: TimelineBattleKind;
  fixedLabel: string | null;
  rival: { stage: ErRivalStage; ladder: string; position: number; of: number; extra: boolean } | null;
  ghost: { index: number; of: number } | null;
  isBoss: boolean;
  gym: { seedA: boolean; seedB: boolean; template: number };
  superExpCharm: { seedA: boolean; seedB: boolean };
  enemyBase: number;
  bossBand: [number, number] | null;
  expCap: number;
  bstCap: number | null;
  legendAllowed: boolean;
  megaAllowed: boolean;
  wardStone: boolean;
  strengthFrac: number;
  movePowerPct: number;
  hellHandicap: number;
  rewardTier: number;
  meEligible: boolean;
  meWindow: [number, number];
  finaleZone: boolean;
  trainingCache: boolean;
  customTrainerWindow: CustomTrainerWindow | null;
}

export function waveSnapshot(wave: number, ctx: TimelineCtx, r: ResolvedTimeline, knobs: TimelineKnobs): WaveSnapshot {
  const pacing = effectivePacing(ctx.mode, ctx.pacing);
  const pw = progressionWave(wave, pacing);
  const dw = difficultyWave(wave, ctx.mode, pacing);
  const isBoss = isBossWave(wave, ctx.mode, pacing);
  const final = isWaveFinal(wave, ctx.mode, pacing);
  const seq = isClassicFamily(ctx.mode) ? rivalSequence(r, pacing, ctx.difficulty) : [];
  const rivalPos = seq.findIndex(e => e.wave === wave);
  const ghosts = isClassicFamily(ctx.mode) ? ghostWavesFor(r, pacing, ctx.difficulty) : [];
  const ghostIdx = ghosts.indexOf(wave);
  const ctxA = { ...ctx, seedB: false };
  const ctxB = { ...ctx, seedB: true };
  const windows = customTrainerWindows(knobs, ctx.mode, pacing).windows;
  return {
    wave,
    pacing,
    progressionWave: pw,
    difficultyWave: dw,
    chapter: chapterIndex(wave, pacing) + 1,
    slot: chapterSlot(wave, pacing),
    kind: battleKindAt(wave, ctx, r, knobs),
    fixedLabel: fixedBattleLabel(wave, ctx.mode, pacing),
    rival:
      rivalPos >= 0
        ? {
            stage: seq[rivalPos].stage,
            ladder: ER_RIVAL_LADDER[seq[rivalPos].ladderIndex],
            position: rivalPos + 1,
            of: seq.length,
            extra: seq[rivalPos].extra,
          }
        : null,
    ghost: ghostIdx >= 0 ? { index: ghostIdx, of: ghosts.length } : null,
    isBoss,
    gym: { seedA: isGymWave(wave, ctxA, r), seedB: isGymWave(wave, ctxB, r), template: gymTemplateAt(wave) },
    superExpCharm: {
      seedA: superExpCharmWaves(ctxA).includes(wave),
      seedB: superExpCharmWaves(ctxB).includes(wave),
    },
    enemyBase: Math.round(enemyLevelBase(dw, knobs) * 10) / 10,
    bossBand: isBoss ? bossLevelBand(dw, knobs, final && isClassicFamily(ctx.mode)) : null,
    expCap: playerExpCap(wave, ctx.mode, pacing),
    bstCap: bstCapAt(pw, ctx.difficulty, isBoss, knobs),
    legendAllowed: legendAllowed(pw, ctx.difficulty, knobs),
    megaAllowed: megaAllowed(pw, ctx.difficulty, knobs),
    wardStone: wardStoneActive(pw, ctx.difficulty, knobs),
    strengthFrac: Math.round(trainerStrengthFrac(pw, ctx.difficulty, knobs) * 1000) / 1000,
    movePowerPct: Math.round(earlyMovePowerMult(wave, ctx.mode, pacing, r) * 1000) / 10,
    hellHandicap: ctx.difficulty === "hell" ? hellHandicapAt(pw, r) : 0,
    rewardTier: rewardTierAt(wave, pacing, knobs),
    meEligible: isMeEligibleWave(wave, ctx.mode, pacing, r),
    meWindow: meLegalWaves(ctx.mode, pacing, r),
    finaleZone: isClassicFamily(ctx.mode) && wave >= finaleStartFor(pacing, r),
    trainingCache: ctx.difficulty === "hell" && trainingCacheWaves(pacing).includes(wave),
    customTrainerWindow: windows.find(win => wave >= win.from && wave <= win.to) ?? null,
  };
}

export const MILESTONE_WAVES: Readonly<Record<TimelinePacing, readonly number[]>> = Object.freeze({
  normal: [25, 50, 100, 145, 190, 200],
  sprint: [13, 25, 50, 73, 95, 100],
});

export interface MilestoneRow {
  wave: number;
  label: string;
  enemyBase: number;
  bossBand: [number, number] | null;
  expCap: number;
  bstCap: number | null;
  ghostsSoFar: number;
  rivalsSoFar: number;
  rewardTier: number;
  movePowerPct: number;
  hellHandicap: number;
  /** Boss band upper edge exceeds the player EXP cap by more than 6 levels. */
  bossOverCap: boolean;
}

export function milestones(ctx: TimelineCtx, r: ResolvedTimeline, knobs: TimelineKnobs): MilestoneRow[] {
  const pacing = effectivePacing(ctx.mode, ctx.pacing);
  const final = finalWaveFor(ctx.mode, pacing);
  const waves = ctx.mode === "daily" ? [10, 20, 30, 40, 45, 50] : MILESTONE_WAVES[pacing].filter(w => w <= final);
  return waves.map(wave => {
    const s = waveSnapshot(wave, ctx, r, knobs);
    return {
      wave,
      label: `W${wave}`,
      enemyBase: s.enemyBase,
      bossBand: s.bossBand,
      expCap: s.expCap,
      bstCap: s.bstCap,
      ghostsSoFar: ghostWavesFor(r, pacing, ctx.difficulty).filter(w => w <= wave).length,
      rivalsSoFar: rivalSequence(r, pacing, ctx.difficulty).filter(e => e.wave <= wave).length,
      rewardTier: s.rewardTier,
      movePowerPct: s.movePowerPct,
      hellHandicap: s.hellHandicap,
      bossOverCap: s.bossBand !== null && s.bossBand[1] > s.expCap + 6,
    };
  });
}

// -----------------------------------------------------------------------------
// Legality and collisions (§5)
// -----------------------------------------------------------------------------

/**
 * Issues a single ghost or rival placement would raise on its own (used for the editor's pre-click halos,
 * the AI repair pass and validateTimelineCollisions). `others` are the OTHER list's waves for the same lane
 * (rivals when placing a ghost and vice versa).
 */
export function waveLegality(
  wave: number,
  kind: "ghost" | "rival",
  pacing: TimelinePacing,
  difficulty: TimelineDifficulty,
  r: ResolvedTimeline,
  others: readonly number[] = kind === "ghost"
    ? extraRivalsFor(r, pacing, difficulty).map(e => e.wave)
    : ghostWavesFor(r, pacing, difficulty),
): TimelineIssue[] {
  const issues: TimelineIssue[] = [];
  const add = (code: string, severity: TimelineIssueSeverity, message: string) =>
    issues.push({ code, severity, message, pacing, difficulty, wave, kind });
  const final = TIMELINE_DEFAULTS.locked.finalWave[pacing];
  if (!Number.isInteger(wave) || wave < 1 || wave > final) {
    add("E_WAVE_RANGE", "error", `W${wave} is outside the ${final}-wave run.`);
    return issues;
  }
  if (wave === 1) {
    add("E_WAVE_ONE", "error", "Wave 1 is the run opener.");
  }
  if (wave === final) {
    add("E_FINAL_WAVE", "error", `W${final} is the finale boss.`);
  }
  if (isCheckpointWave(wave, pacing) && wave !== final) {
    add("E_BOSS_WAVE", "error", `W${wave} is a boss wave (every ${checkpointInterval(pacing)} waves).`);
  }
  const ctxA: TimelineCtx = { mode: "classic", pacing, difficulty, seedB: false };
  const ctxB: TimelineCtx = { ...ctxA, seedB: true };
  const gymA = isGymWave(wave, ctxA, r);
  const gymB = pacing === "normal" && isGymWave(wave, ctxB, r);
  if (gymA || gymB) {
    const seeds = pacing === "sprint" ? "" : gymA && gymB ? " (both seeds)" : gymA ? " (Seed A)" : " (Seed B)";
    add("E_GYM_WAVE", "error", `A gym leader owns W${wave}${seeds}.`);
  }
  if (pacing === "normal" && wave % 10 === 1 && wave !== 1) {
    add("E_X1_WAVE", "error", `W${wave} follows a full heal; trainer sprites fail to load on x1 waves.`);
  }
  if (pacing === "sprint" && isChapterStart(wave, "sprint") && wave !== 1) {
    add("W_CHAPTER_START", "warning", `W${wave} opens a Sprint chapter (x1-equivalent).`);
  }
  const fixed = fixedBattleWaves("classic", pacing);
  if (fixed.includes(wave)) {
    add("E_FIXED_WAVE", "error", `${fixedBattleLabel(wave, "classic", pacing)} owns W${wave}.`);
  }
  const nearFixed = fixed.filter(f => f !== wave && Math.abs(f - wave) <= 2);
  if (nearFixed.length > 0) {
    const names = nearFixed.map(f => `W${f} ${fixedBattleLabel(f, "classic", pacing)}`).join(", ");
    if (kind === "rival") {
      add("E_RIVAL_NEAR_FIXED", "error", `Extra rivals keep 2 waves clear of story battles (${names}).`);
    } else {
      add("I_GHOST_NEAR_FIXED", "info", `Within 2 waves of ${names}.`);
    }
  }
  if (others.includes(wave)) {
    add(
      "E_GHOST_RIVAL_SAME",
      "error",
      `A ${kind === "ghost" ? "rival" : "ghost"} is already on W${wave}; the rival would win.`,
    );
  }
  const gymsA = gymWaves(ctxA, r);
  const gymsB = pacing === "normal" ? gymWaves(ctxB, r) : [];
  const nearA = gymsA.find(g => g !== wave && Math.abs(g - wave) <= 2);
  const nearB = gymsB.find(g => g !== wave && Math.abs(g - wave) <= 2);
  if (nearA !== undefined || nearB !== undefined) {
    const parts = [
      nearA === undefined ? null : `W${nearA}${pacing === "normal" ? " (Seed A)" : ""}`,
      nearB === undefined ? null : `W${nearB} (Seed B)`,
    ].filter(Boolean);
    add("I_NEAR_GYM", "info", `Within 2 waves of gym ${parts.join(", ")}.`);
  }
  const nearOther = others.find(o => o !== wave && Math.abs(o - wave) <= 2);
  if (kind === "ghost" && nearOther !== undefined) {
    add("I_NEAR_RIVAL", "info", `Within 2 waves of the rival at W${nearOther}.`);
  }
  if (kind === "ghost") {
    if (difficulty === "hell" && progressionWave(wave, pacing) > 100) {
      add("I_LATE_HELL_OVERLAP", "info", "Late Hell ghost: shares the late-Hell ghost pool.");
    }
    if (wave === final - 1) {
      add("I_PRE_FINALE", "info", "Ghost directly before the finale.");
    }
  }
  return issues;
}

function scheduleIssues(
  r: ResolvedTimeline,
  pacing: TimelinePacing,
  difficulty: TimelineEditableDifficulty,
): TimelineIssue[] {
  const issues: TimelineIssue[] = [];
  const ghosts = ghostWavesFor(r, pacing, difficulty);
  const rivals = extraRivalsFor(r, pacing, difficulty);
  const rivalWaves = rivals.map(e => e.wave);
  if (ghosts.length > TIMELINE_RANGES.ghostCount[pacing]) {
    issues.push({
      code: "E_COUNT",
      severity: "error",
      pacing,
      difficulty,
      kind: "ghost",
      message: `More than ${TIMELINE_RANGES.ghostCount[pacing]} ghost waves.`,
    });
  }
  if (rivals.length > TIMELINE_RANGES.rivalCount[pacing]) {
    issues.push({
      code: "E_COUNT",
      severity: "error",
      pacing,
      difficulty,
      kind: "rival",
      message: `More than ${TIMELINE_RANGES.rivalCount[pacing]} extra rivals.`,
    });
  }
  for (const wave of ghosts) {
    issues.push(
      ...waveLegality(wave, "ghost", pacing, difficulty, r, rivalWaves).filter(i => i.code !== "E_GHOST_RIVAL_SAME"),
    );
  }
  for (const wave of rivalWaves) {
    issues.push(...waveLegality(wave, "rival", pacing, difficulty, r, ghosts));
  }
  const seq = rivalSequence(r, pacing, difficulty);
  let maxStage = -1;
  for (const entry of seq) {
    const stageIdx = RIVAL_STAGES.indexOf(entry.stage);
    if (stageIdx < maxStage && entry.extra) {
      issues.push({
        code: "W_RIVAL_STAGE_ORDER",
        severity: "warning",
        pacing,
        difficulty,
        wave: entry.wave,
        kind: "rival",
        message: `${entry.stage.replace("_", " ")} at W${entry.wave} follows a stronger rival.`,
      });
    }
    maxStage = Math.max(maxStage, stageIdx);
  }
  return issues;
}

function pacingIssues(r: ResolvedTimeline, knobs: TimelineKnobs): TimelineIssue[] {
  const issues: TimelineIssue[] = [];
  for (const pacing of TIMELINE_PACINGS) {
    const p = r.pacing[pacing];
    const shippedInterval = TIMELINE_DEFAULTS.pacing[pacing].gymInterval;
    const ctxA: TimelineCtx = { mode: "classic", pacing, difficulty: "elite", seedB: false };
    const both = gymWavesBoth(ctxA, r);
    if (both.seedA.length < 3 || (pacing === "normal" && both.seedB.length < 3)) {
      issues.push({
        code: "W_GYM_COUNT_LOW",
        severity: "warning",
        pacing,
        message: `Fewer than 3 gyms per run at interval ${p.gymInterval}.`,
      });
    }
    if (p.gymInterval !== shippedInterval) {
      issues.push({
        code: "W_SUPER_EXP_DESYNC",
        severity: "warning",
        pacing,
        message: `Super EXP Charm keeps its fixed 30-wave cycle; with gyms every ${p.gymInterval} it no longer lands on gym waves.`,
      });
    }
    if (pacing === "sprint") {
      issues.push({
        code: "I_SUPER_EXP_SPRINT_SEED_B",
        severity: "info",
        pacing,
        message:
          "Sprint Seed B awards the Super EXP Charm on W15/30/45/60/75/90, off the gym cadence (shipped behaviour).",
      });
    }
    for (const list of [both.seedA, pacing === "normal" ? both.seedB : []]) {
      for (let i = 1; i < list.length; i++) {
        if (gymTemplateAt(list[i]) - gymTemplateAt(list[i - 1]) > 1) {
          issues.push({
            code: "I_TEMPLATE_GAP",
            severity: "info",
            pacing,
            wave: list[i],
            message: `Gym W${list[i - 1]} → W${list[i]} skips a gym-leader party template.`,
          });
        }
      }
    }
    if (pacing === "normal") {
      let eligible = 0;
      for (let w = 1; w <= p.mysteryEncounterMaxWave; w++) {
        if (isMeEligibleWave(w, "classic", "normal", r)) {
          eligible++;
        }
      }
      if (p.mysteryEncounterTarget > eligible / 4) {
        issues.push({
          code: "W_ME_TARGET_INFEASIBLE",
          severity: "warning",
          pacing,
          message: `Target ${p.mysteryEncounterTarget} exceeds ${Math.floor(eligible / 4)} (eligible wild waves / 4).`,
        });
      }
      if (p.mysteryEncounterMaxWave >= 182) {
        issues.push({
          code: "W_ME_INTO_E4",
          severity: "warning",
          pacing,
          message: "Mystery Encounters would reach the Elite Four.",
        });
      }
    } else {
      if (p.mysteryEncounterTarget > Math.floor(p.mysteryEncounterMaxWave / 5)) {
        issues.push({
          code: "W_ME_TARGET_INFEASIBLE",
          severity: "warning",
          pacing,
          message: `Target ${p.mysteryEncounterTarget} exceeds one encounter per chapter (${Math.floor(p.mysteryEncounterMaxWave / 5)}).`,
        });
      }
      if (p.mysteryEncounterMaxWave >= 91) {
        issues.push({
          code: "W_ME_INTO_E4",
          severity: "warning",
          pacing,
          message: "Mystery Encounters would reach the Elite Four (W91+).",
        });
      }
    }
  }
  for (const diff of ["elite", "hell"] as const) {
    const cadence = effectiveCadence(diff, knobs);
    if (cadence !== undefined && cadence % 10 === 0) {
      issues.push({
        code: "W_CADENCE_ZERO",
        severity: "warning",
        difficulty: diff,
        message: `${diff} cadence ${cadence} never forces a trainer (multiples of 10 are boss waves).`,
      });
    } else if (cadence !== undefined && knobs.trainerCadence[diff] !== undefined) {
      issues.push({
        code: "I_CADENCE_DENSITY",
        severity: "info",
        difficulty: diff,
        message: `${diff} cadence ${cadence}: ${cadenceDensityPer10(cadence)} forced trainers per 10 waves.`,
      });
    }
  }
  for (const diff of ["ace", "youngster"] as const) {
    if (knobs.trainerCadence[diff] !== undefined) {
      issues.push({
        code: "W_VANILLA_CADENCE",
        severity: "warning",
        difficulty: diff,
        message: `${diff} is pure vanilla (#345); its forced-trainer cadence should not be set.`,
      });
    }
  }
  const win = customTrainerWindows(knobs, "classic", "normal");
  if (win.tailPastFinal) {
    issues.push({
      code: "W_CT_WINDOW_TAIL",
      severity: "info",
      message: `The last custom-trainer window (W${win.windows.at(-1).from}+) runs past W200.`,
    });
  }
  return issues;
}

export function issueKey(issue: TimelineIssue): string {
  return `${issue.code}|${issue.pacing ?? ""}|${issue.difficulty ?? ""}|${issue.kind ?? ""}|${issue.wave ?? ""}`;
}

export interface TimelineValidation {
  issues: TimelineIssue[];
  errors: number;
  warnings: number;
  infos: number;
  /** Counts that exclude issues already present in the baseline. */
  newErrors: number;
  newWarnings: number;
}

/**
 * Full collision + rule check. `baseline` (default: the shipped defaults) marks issues that already exist
 * there with `baseline: true`; when given, ripple warnings (rival stage / ghost index) are also computed.
 */
export function validateTimelineCollisions(
  r: ResolvedTimeline,
  knobs: TimelineKnobs = DEFAULT_TIMELINE_KNOBS,
  opts: { baseline?: ResolvedTimeline; baselineKnobs?: TimelineKnobs } = {},
): TimelineValidation {
  const collect = (res: ResolvedTimeline, k: TimelineKnobs) => {
    const all: TimelineIssue[] = [];
    for (const pacing of TIMELINE_PACINGS) {
      for (const diff of TIMELINE_EDITABLE_DIFFICULTIES) {
        all.push(...scheduleIssues(res, pacing, diff));
      }
    }
    all.push(...pacingIssues(res, k));
    return all;
  };
  const issues = collect(r, knobs);
  const baseline = opts.baseline ?? defaultTimeline();
  const baseKeys = new Set(collect(baseline, opts.baselineKnobs ?? knobs).map(issueKey));
  for (const issue of issues) {
    issue.baseline = baseKeys.has(issueKey(issue));
  }
  if (opts.baseline) {
    issues.push(...rippleIssues(baseline, r));
  }
  const count = (sev: TimelineIssueSeverity, onlyNew: boolean) =>
    issues.filter(i => i.severity === sev && (!onlyNew || !i.baseline)).length;
  return {
    issues,
    errors: count("error", false),
    warnings: count("warning", false),
    infos: count("info", false),
    newErrors: count("error", true),
    newWarnings: count("warning", true),
  };
}

/** Ripple warnings an edit causes relative to `before` (rival ER stage + ghost gauntlet index). */
export function rippleIssues(before: ResolvedTimeline, after: ResolvedTimeline): TimelineIssue[] {
  const out: TimelineIssue[] = [];
  for (const pacing of TIMELINE_PACINGS) {
    for (const diff of TIMELINE_EDITABLE_DIFFICULTIES) {
      const a = rivalSequence(before, pacing, diff);
      const b = rivalSequence(after, pacing, diff);
      if (
        !sameJson(
          a.map(e => [e.wave, e.stage]),
          b.map(e => [e.wave, e.stage]),
        )
      ) {
        const changed = b.filter(e => {
          const prev = a.find(x => x.wave === e.wave && x.stage === e.stage);
          return prev !== undefined && prev.ladderIndex !== e.ladderIndex;
        });
        if (changed.length >= 2) {
          out.push({
            code: "W_RIVAL_STAGE_RIPPLE",
            severity: "warning",
            pacing,
            difficulty: diff,
            kind: "rival",
            message: `Changes the ER team stage of ${changed.length} rivals (${changed.map(e => `W${e.wave}`).join(", ")}).`,
          });
        }
      }
      const ga = ghostWavesFor(before, pacing, diff);
      const gb = ghostWavesFor(after, pacing, diff);
      const shifted = gb.filter(w => ga.includes(w) && ga.indexOf(w) !== gb.indexOf(w));
      if (shifted.length > 0) {
        out.push({
          code: "W_GHOST_INDEX_SHIFT",
          severity: "warning",
          pacing,
          difficulty: diff,
          kind: "ghost",
          message: `Shifts the gauntlet index (triple-battle roll) of ${shifted.length} later ghosts.`,
        });
      }
    }
  }
  return out;
}

// -----------------------------------------------------------------------------
// Mirror Normal → Sprint (§1.5)
// -----------------------------------------------------------------------------

export interface MirrorMove {
  from: number;
  ideal: number;
  to: number | null;
  reason: string;
}

/** Map a Normal schedule onto Sprint: round(w/2), then the nearest legal Sprint wave within ±3. */
export function mirrorToSprint(
  list: readonly number[],
  kind: "ghost" | "rival",
  difficulty: TimelineEditableDifficulty,
  r: ResolvedTimeline,
): { waves: number[]; moves: MirrorMove[] } {
  const others =
    kind === "ghost"
      ? extraRivalsFor(r, "sprint", difficulty).map(e => e.wave)
      : ghostWavesFor(r, "sprint", difficulty);
  const taken = new Set<number>();
  const moves: MirrorMove[] = [];
  const fixed = fixedBattleWaves("classic", "sprint");
  for (const from of [...list].sort((a, b) => a - b)) {
    const ideal = Math.round(from / 2);
    const candidates: Array<{ w: number; score: number[] }> = [];
    for (let d = -3; d <= 3; d++) {
      const w = ideal + d;
      if (taken.has(w)) {
        continue;
      }
      const issues = waveLegality(w, kind, "sprint", difficulty, r, others);
      if (issues.some(i => i.severity === "error")) {
        continue;
      }
      candidates.push({
        w,
        score: [
          chapterIndex(w, "sprint") === chapterIndex(ideal, "sprint") ? 0 : 1,
          isChapterStart(w, "sprint") ? 1 : 0,
          kind === "rival" && fixed.some(f => Math.abs(f - w) <= 2) ? 1 : 0,
          Math.abs(d),
          w,
        ],
      });
    }
    candidates.sort((a, b) => {
      for (let i = 0; i < a.score.length; i++) {
        if (a.score[i] !== b.score[i]) {
          return a.score[i] - b.score[i];
        }
      }
      return 0;
    });
    const pick = candidates[0]?.w ?? null;
    if (pick !== null) {
      taken.add(pick);
    }
    const reason =
      pick === null
        ? "no legal Sprint wave within ±3"
        : pick === ideal
          ? "exact"
          : (waveLegality(ideal, kind, "sprint", difficulty, r, others).find(i => i.severity !== "info")?.code
            ?? "taken");
    moves.push({ from, ideal, to: pick, reason });
  }
  return { waves: sortedUnique([...taken]), moves };
}

// -----------------------------------------------------------------------------
// PacingContract bridge (§6.2)
// -----------------------------------------------------------------------------

export type TimelineWorldPacingMode = "classic" | "sprint";
export type TimelineClockPhase = "DAY" | "DUSK" | "NIGHT" | "DAWN";

export interface TimelinePacingContract {
  readonly finalWave: Readonly<Record<TimelineWorldPacingMode, number>>;
  readonly lateGameMargin: number;
  readonly finaleRoutingStartWave: Readonly<Record<TimelineWorldPacingMode, number>>;
  endEntryWave(mode: TimelineWorldPacingMode): number;
  clockPhase(wave: number, cycleOffset?: number): TimelineClockPhase;
  isFinaleZone(wave: number, mode: TimelineWorldPacingMode): boolean;
  estimatedLevelAt(wave: number, mode: TimelineWorldPacingMode): number;
  estimatedBstBudgetAt(wave: number, mode: TimelineWorldPacingMode, difficulty?: TimelineDifficulty): number;
  bstCapAt(wave: number, mode: TimelineWorldPacingMode, difficulty?: TimelineDifficulty): number | null;
}

export function clockPhaseAt(wave: number, cycleOffset = 0): TimelineClockPhase {
  const safeWave = Number.isFinite(wave) ? Math.max(0, Math.floor(wave)) : 0;
  const safeOffset = Number.isFinite(cycleOffset) ? Math.floor(cycleOffset) : 0;
  const waveCycle = (((safeWave + safeOffset) % 40) + 40) % 40;
  if (waveCycle < 15) {
    return "DAY";
  }
  if (waveCycle < 20) {
    return "DUSK";
  }
  if (waveCycle < 35) {
    return "NIGHT";
  }
  return "DAWN";
}

export function buildTimelinePacingContract(
  r: ResolvedTimeline,
  knobs: TimelineKnobs = DEFAULT_TIMELINE_KNOBS,
): TimelinePacingContract {
  const toPacing = (mode: TimelineWorldPacingMode): TimelinePacing => (mode === "sprint" ? "sprint" : "normal");
  const finalWave = { classic: r.pacing.normal.finalWave, sprint: r.pacing.sprint.finalWave };
  const finaleRoutingStartWave = {
    classic: r.pacing.normal.finaleRoutingStartWave,
    sprint: r.pacing.sprint.finaleRoutingStartWave,
  };
  const capAt = (wave: number, mode: TimelineWorldPacingMode, difficulty: TimelineDifficulty = "elite") =>
    bstCapAt(progressionWave(wave, toPacing(mode)), difficulty, false, knobs);
  return {
    finalWave,
    lateGameMargin: lateGameMargin("normal", r),
    finaleRoutingStartWave,
    endEntryWave: mode => endEntryWave(toPacing(mode)),
    clockPhase: clockPhaseAt,
    isFinaleZone: (wave, mode) => wave >= (finaleRoutingStartWave[mode] ?? finaleRoutingStartWave.classic),
    estimatedLevelAt: (wave, mode) =>
      Math.max(1, Math.round(enemyLevelBase(difficultyWave(Math.max(1, wave), "classic", toPacing(mode)), knobs))),
    estimatedBstBudgetAt: (wave, mode, difficulty = "elite") => {
      const cap = capAt(wave, mode, difficulty);
      if (cap !== null) {
        return cap;
      }
      const ladder = difficulty === "hell" || difficulty === "mystery" ? knobs.hellBstCaps : knobs.eliteBstCaps;
      return ladder.length > 0 ? ladder.at(-1)[1] : 600;
    },
    bstCapAt: capAt,
  };
}

/** The `catalog.worldRules.pacing` shape Biome & World Studio reads. */
export function worldRulesPacing(r: ResolvedTimeline): {
  finalWave: Record<TimelineWorldPacingMode, number>;
  lateGameMargin: number;
  finaleRoutingStartWave: Record<TimelineWorldPacingMode, number>;
  endEntryWave: Record<TimelineWorldPacingMode, number>;
} {
  return {
    finalWave: { classic: r.pacing.normal.finalWave, sprint: r.pacing.sprint.finalWave },
    lateGameMargin: lateGameMargin("normal", r),
    finaleRoutingStartWave: {
      classic: r.pacing.normal.finaleRoutingStartWave,
      sprint: r.pacing.sprint.finaleRoutingStartWave,
    },
    endEntryWave: { classic: endEntryWave("normal"), sprint: endEntryWave("sprint") },
  };
}

// -----------------------------------------------------------------------------
// Knob sourcing
// -----------------------------------------------------------------------------

/**
 * Build TimelineKnobs from the editor/runtime sources. `balance(key)` returns the CURRENT value of an
 * er-balance-tuning key (or undefined for the shipped default); invalid shapes fall back to defaults.
 */
export function knobsFromSources(sources: {
  balance?: (key: string) => unknown;
  trainerFrequency?: Partial<Record<string, { trainerCadence?: unknown; factoryTeamPct?: unknown } | undefined>>;
  ctrConfig?: { windowSize?: unknown; windowChancePct?: unknown } | null;
}): TimelineKnobs {
  const D = DEFAULT_TIMELINE_KNOBS;
  const get = (field: keyof typeof TIMELINE_BALANCE_KEYS & keyof TimelineKnobs) => {
    const v = sources.balance?.(TIMELINE_BALANCE_KEYS[field]);
    return v === undefined || v === null ? D[field] : v;
  };
  const num = (
    field:
      | "waveSlope"
      | "quadDivisor"
      | "bossMult"
      | "bstBossHeadroom"
      | "legendFromWave"
      | "megaMinWaveNonHell"
      | "tierEquivalentWaves"
      | "hellTrainingPresenceRequired",
  ) => {
    const v = get(field);
    return typeof v === "number" && Number.isFinite(v) && v > 0 ? v : (D[field] as number);
  };
  const pairs = (field: "eliteBstCaps" | "hellBstCaps") => {
    const v = get(field);
    return Array.isArray(v) && v.every(p => Array.isArray(p) && p.length === 2 && p.every(n => typeof n === "number"))
      ? (v as [number, number][]).map(([a, b]) => [a, b] as [number, number])
      : D[field].map(([a, b]) => [a, b] as [number, number]);
  };
  const map = <T extends Record<string, number>>(field: "waveProgressionSpan" | "wardStoneFromWave"): T => {
    const v = get(field);
    const base = { ...(D[field] as unknown as T) };
    if (isRecord(v)) {
      for (const key of Object.keys(base)) {
        if (typeof v[key] === "number") {
          (base as Record<string, number>)[key] = v[key] as number;
        }
      }
    }
    return base;
  };
  const cache = get("hellTrainingCache");
  const trainerCadence: Partial<Record<TimelineDifficulty, number>> = {};
  const factoryTeamPct: Partial<Record<TimelineDifficulty, number>> = {};
  for (const [diff, entry] of Object.entries(sources.trainerFrequency ?? {})) {
    if (!TIMELINE_DIFFICULTIES.includes(diff as TimelineDifficulty) || !isRecord(entry)) {
      continue;
    }
    if (typeof entry.trainerCadence === "number" && entry.trainerCadence >= 1) {
      trainerCadence[diff as TimelineDifficulty] = Math.floor(entry.trainerCadence);
    }
    if (typeof entry.factoryTeamPct === "number") {
      factoryTeamPct[diff as TimelineDifficulty] = entry.factoryTeamPct;
    }
  }
  const ctr = sources.ctrConfig ?? {};
  return {
    waveSlope: num("waveSlope"),
    quadDivisor: num("quadDivisor"),
    bossMult: num("bossMult"),
    eliteBstCaps: pairs("eliteBstCaps"),
    hellBstCaps: pairs("hellBstCaps"),
    bstBossHeadroom: num("bstBossHeadroom"),
    legendFromWave: num("legendFromWave"),
    waveProgressionSpan: map<{ elite: number; hell: number }>("waveProgressionSpan"),
    megaMinWaveNonHell: num("megaMinWaveNonHell"),
    wardStoneFromWave: map<{ ace: number; elite: number; hell: number }>("wardStoneFromWave"),
    tierEquivalentWaves: num("tierEquivalentWaves"),
    hellTrainingCache: Array.isArray(cache) ? (cache as number[]).slice() : D.hellTrainingCache.slice(),
    hellTrainingPresenceRequired: num("hellTrainingPresenceRequired"),
    trainerCadence,
    factoryTeamPct,
    ctr: {
      windowSize:
        typeof ctr.windowSize === "number" && ctr.windowSize >= 1 ? Math.floor(ctr.windowSize) : D.ctr.windowSize,
      windowChancePct:
        typeof ctr.windowChancePct === "number" && ctr.windowChancePct >= 0
          ? Math.floor(ctr.windowChancePct)
          : D.ctr.windowChancePct,
    },
  };
}

// -----------------------------------------------------------------------------
// Catalog (editor + AI container data)
// -----------------------------------------------------------------------------

export const TIMELINE_MODE_LABELS: Readonly<Record<TimelineMode, string>> = Object.freeze({
  classic: "Classic",
  challenge: "Challenge",
  fun: "Fun Mode",
  coop: "Co-op",
  llm: "LLM Director",
  daily: "Daily Run",
  endless: "Endless",
  splicedEndless: "Spliced Endless",
  showdown: "Showdown",
});

/** Static, data-only description of the timeline engine for the editor and the AI container. */
export function buildTimelineCatalog() {
  const modes = TIMELINE_MODES.map(mode => ({
    key: mode,
    label: TIMELINE_MODE_LABELS[mode],
    sprintCapable: sprintCapable(mode),
    classicFamily: isClassicFamily(mode),
    finalWave: { normal: finalWaveFor(mode, "normal"), sprint: finalWaveFor(mode, "sprint") },
    meWindow: {
      normal: meLegalWaves(mode, "normal", defaultTimeline()),
      sprint: meLegalWaves(mode, "sprint", defaultTimeline()),
    },
    hasGyms: isClassicFamily(mode),
    hasSchedules: isClassicFamily(mode),
    earlyMovePower: mode !== "showdown",
  }));
  return {
    version: 1,
    defaults: clone(TIMELINE_DEFAULTS),
    ranges: clone(TIMELINE_RANGES),
    modes,
    fixedBattles: {
      normal: Object.entries(CLASSIC_FIXED_BATTLES).map(([w, label]) => ({ wave: Number(w), label })),
      sprint: Object.entries(SPRINT_STORY_SOURCE_WAVES).map(([w, source]) => ({
        wave: Number(w),
        sourceWave: source,
        label: CLASSIC_FIXED_BATTLES[source],
      })),
    },
    canonicalRivals: clone(CANONICAL_RIVALS),
    rivalLadder: [...ER_RIVAL_LADDER],
    milestoneWaves: clone(MILESTONE_WAVES),
    defaultKnobs: clone(DEFAULT_TIMELINE_KNOBS),
    defaultTrainerCadence: { ...DEFAULT_TRAINER_CADENCE },
    balanceKeys: { ...TIMELINE_BALANCE_KEYS },
    issueDocs: { ...TIMELINE_ISSUE_DOCS },
  };
}
