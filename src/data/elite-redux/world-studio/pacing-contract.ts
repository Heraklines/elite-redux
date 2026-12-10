/*
 * SPDX-FileCopyrightText: 2024-2026 Pagefault Games
 *
 * SPDX-License-Identifier: AGPL-3.0-only
 */

import { erBalanceNum, erBalancePairs } from "#data/elite-redux/er-balance-tuning";
import {
  buildTimelinePacingContract,
  DEFAULT_TIMELINE_KNOBS,
  type TimelineClockPhase,
  type TimelineKnobs,
  type TimelinePacingContract,
  type TimelineWorldPacingMode,
} from "#data/elite-redux/timeline-studio/er-timeline-core";
import { getActiveTimeline } from "#data/elite-redux/timeline-studio/er-timeline-runtime";

export type WorldClockPhase = TimelineClockPhase;
export type WorldPacingMode = TimelineWorldPacingMode;
export type PacingContract = TimelinePacingContract;

/** The live level-curve and BST-ladder knobs (er-balance-tuning.json) the contract's estimates use. */
function runtimeCurveKnobs(): TimelineKnobs {
  const pairs = (key: string) => erBalancePairs(key).map(([wave, cap]) => [wave, cap] as [number, number]);
  return {
    ...DEFAULT_TIMELINE_KNOBS,
    waveSlope: erBalanceNum("vanilla.level.waveSlope"),
    quadDivisor: erBalanceNum("vanilla.level.quadDivisor"),
    bossMult: erBalanceNum("vanilla.level.bossMult"),
    eliteBstCaps: pairs("er.elite.bstCaps"),
    hellBstCaps: pairs("er.hell.bstCaps"),
    bstBossHeadroom: erBalanceNum("er.elite.bstBossHeadroom"),
  };
}

let customPacingProvider: (() => PacingContract) | null = null;

/**
 * Test/editor seam: swap the contract provider. The default provider is the Mode & Run Timeline's active
 * rules (run pin, else the shipped bundle) with the exact enemy-level formula and BST ladders.
 */
export function registerPacingContractProvider(provider: (() => PacingContract) | null): void {
  customPacingProvider = provider;
}

export function getPacingContract(): PacingContract {
  return customPacingProvider
    ? customPacingProvider()
    : buildTimelinePacingContract(getActiveTimeline(), runtimeCurveKnobs());
}
