/*
 * SPDX-FileCopyrightText: 2024-2026 Pagefault Games
 *
 * SPDX-License-Identifier: AGPL-3.0-only
 */

// =============================================================================
// Elite Redux — ghost-team gauntlet wave schedule (#217).
//
// Pure scheduling, intentionally split from er-ghost-teams.ts (which pulls in
// heavy battle/pokemon modules) so this can be imported/tested in isolation.
// =============================================================================

import { globalScene } from "#app/global-scene";
import { getErDifficulty } from "#data/elite-redux/er-run-difficulty";
import { getErRunPacing } from "#data/elite-redux/er-run-pacing";
import { getActiveTimeline } from "#data/elite-redux/timeline-studio/er-timeline-runtime";
import { Challenges } from "#enums/challenges";

// Ghost-wave schedule (shipped defaults live in timeline-studio/er-timeline-core TIMELINE_DEFAULTS; the
// Mode & Run Timeline Studio edits Elite/Hell through er-mode-timeline-overrides.json). The defaults avoid
// fixed battles, boss waves (% 10 === 0), x1 waves (% 10 === 1) and gym waves; the studio's collision
// engine keeps edits to the same rules.
//
// ER (#364): a few MID-RUN ghost waves pepper the climb; the endgame gauntlet stays dense. Spawning still
// requires a pool team that reached at least that wave.
//
// ACE = pure vanilla PokeRogue (#345): NO ghost trainers at all; Youngster likewise. The dev-gated mystery
// gauntlet keeps the shipped Hell list (Normal) and none in Sprint - both locked.

/** The ordered ghost waves for the current run's difficulty. */
export function ghostWavesForCurrentRun(): readonly number[] {
  return getActiveTimeline().ghostWaves[getErRunPacing()][getErDifficulty()] ?? [];
}

/** Whether `waveIndex` is a ghost-trainer wave for the current difficulty. */
export function isErGhostWave(waveIndex: number): boolean {
  return ghostWavesForCurrentRun().includes(waveIndex);
}

/**
 * ER (#422): the Ghost Trainers challenge - EVERY trainer battle fields a
 * ghost team. An explicit player opt-in, so it applies on any difficulty
 * (the per-difficulty schedule above still drives normal runs).
 */
export function isErGhostChallengeActive(): boolean {
  try {
    return (globalScene.gameMode?.challenges ?? []).some(c => c.id === Challenges.GHOST_TRAINERS && c.value > 0);
  } catch {
    return false;
  }
}
