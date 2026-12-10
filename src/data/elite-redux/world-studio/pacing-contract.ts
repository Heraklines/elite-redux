/*
 * SPDX-FileCopyrightText: 2024-2026 Pagefault Games
 *
 * SPDX-License-Identifier: AGPL-3.0-only
 */

import { getErRunPacingProfile } from "#data/elite-redux/er-run-pacing";

export type WorldClockPhase = "DAY" | "DUSK" | "NIGHT" | "DAWN";
export type WorldPacingMode = "classic" | "sprint";

export interface PacingContract {
  readonly finalWave: Readonly<Record<WorldPacingMode, number>>;
  readonly lateGameMargin: number;
  readonly finaleRoutingStartWave: Readonly<Record<WorldPacingMode, number>>;
  endEntryWave(mode: WorldPacingMode): number;
  clockPhase(wave: number, cycleOffset?: number): WorldClockPhase;
  isFinaleZone(wave: number, mode: WorldPacingMode): boolean;
  estimatedLevelAt(wave: number, mode: WorldPacingMode): number;
  estimatedBstBudgetAt(wave: number, mode: WorldPacingMode): number;
}

const DEFAULT_LATE_GAME_MARGIN = 30;

function computeClockPhase(wave: number, cycleOffset = 0): WorldClockPhase {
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

function buildDefaultPacingContract(): PacingContract {
  const normal = getErRunPacingProfile("normal");
  const sprint = getErRunPacingProfile("sprint");
  const finalWave: Record<WorldPacingMode, number> = {
    classic: normal.finalWave,
    sprint: sprint.finalWave,
  };
  const finaleRoutingStartWave: Record<WorldPacingMode, number> = {
    classic: normal.finaleRoutingStartWave,
    sprint: sprint.finaleRoutingStartWave,
  };

  return {
    finalWave,
    lateGameMargin: DEFAULT_LATE_GAME_MARGIN,
    finaleRoutingStartWave,
    endEntryWave(mode: WorldPacingMode): number {
      return mode === "sprint" ? Math.max(1, sprint.finalWave - 4) : Math.max(1, normal.finalWave - 9);
    },
    clockPhase: computeClockPhase,
    isFinaleZone(wave: number, mode: WorldPacingMode): boolean {
      const start = finaleRoutingStartWave[mode] ?? normal.finaleRoutingStartWave;
      return wave >= start;
    },
    estimatedLevelAt(wave: number, mode: WorldPacingMode): number {
      const scaledWave = mode === "sprint" ? wave * sprint.progressionScale : wave;
      return Math.max(5, Math.min(200, Math.round(5 + scaledWave * 0.975)));
    },
    estimatedBstBudgetAt(wave: number, mode: WorldPacingMode): number {
      const progress = Math.max(0, Math.min(1, wave / Math.max(1, finalWave[mode])));
      return Math.round(310 + progress * 290);
    },
  };
}

let customPacingProvider: (() => PacingContract) | null = null;

/**
 * Swap hook for the upcoming Mode & Run Timeline Studio so Biome & World Studio
 * automatically consumes live editable pacing curves without any UI rework.
 */
export function registerPacingContractProvider(provider: (() => PacingContract) | null): void {
  customPacingProvider = provider;
}

export function getPacingContract(): PacingContract {
  return customPacingProvider ? customPacingProvider() : buildDefaultPacingContract();
}
