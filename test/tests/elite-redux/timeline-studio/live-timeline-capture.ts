/*
 * SPDX-FileCopyrightText: 2024-2026 Pagefault Games
 *
 * SPDX-License-Identifier: AGPL-3.0-only
 */

// Records what the LIVE runtime does across pacing x difficulty x seed alignment x wave, in a compact
// JSON shape. The golden fixture (golden-parity.json) was captured with this helper from the pre-studio
// baseline, before any runtime consumer was rewired; the timeline tests compare both the pure core and
// the rewired runtime against it.

import type { BattleScene } from "#app/battle-scene";
import { getGameMode } from "#app/game-mode";
import { globalScene, initGlobalScene } from "#app/global-scene";
import {
  erExtraRivalTypeForWave,
  erForcesTrainerWave,
  erRivalWaveSequence,
} from "#data/elite-redux/er-battle-frequency";
import { erInLateGameZone } from "#data/elite-redux/er-biome-structure";
import { ghostWavesForCurrentRun, isErGhostWave } from "#data/elite-redux/er-ghost-waves";
import { getErRewardTier } from "#data/elite-redux/er-reward-rates";
import {
  applyErHellEnemyLevelScaling,
  type ErDifficulty,
  erYoungsterFreeInnateSlots,
  resetErDifficulty,
  setErDifficulty,
} from "#data/elite-redux/er-run-difficulty";
import {
  type ErRunPacing,
  getErEarlyWaveMovePowerMultiplier,
  getErFinaleRoutingStartWave,
  getErGymInterval,
  getErMysteryEncounterTarget,
  resetErRunPacing,
  setErRunPacing,
} from "#data/elite-redux/er-run-pacing";
import { BiomeId } from "#enums/biome-id";
import { GameModes } from "#enums/game-modes";
import { TrainerType } from "#enums/trainer-type";

export const CAPTURE_DIFFICULTIES: readonly ErDifficulty[] = ["youngster", "ace", "elite", "hell", "mystery"];
export const CAPTURE_PACINGS: readonly ErRunPacing[] = ["normal", "sprint"];

export interface LiveDifficultyCapture {
  ghostWaves: number[];
  ghostIndex: [number, number][];
  extraRivals: [number, string][];
  rivalSequence: [number, string][];
  forcedCadenceWaves: number[];
  hellHandicap: [number, number][];
  youngsterInnates: number[];
}

export interface LivePacingCapture {
  final: number;
  gymInterval: number;
  meTarget: number;
  finaleRoutingStartWave: number;
  lateZoneStart: number;
  movePower: number[];
  rewardTierStarts: number[];
  gymBoss: { seedA: number[]; seedB: number[] };
  boss: number[];
  modes: Record<string, { finalWaves: number[]; meWindow: [number, number] }>;
  difficulties: Record<string, LiveDifficultyCapture>;
}

export type LiveTimelineCapture = Record<string, LivePacingCapture>;

const MODE_KEYS: ReadonlyArray<readonly [string, GameModes]> = [
  ["classic", GameModes.CLASSIC],
  ["challenge", GameModes.CHALLENGE],
  ["fun", GameModes.FUN],
  ["coop", GameModes.COOP],
  ["llm", GameModes.LLM_DIRECTOR],
  ["daily", GameModes.DAILY],
  ["endless", GameModes.ENDLESS],
  ["splicedEndless", GameModes.SPLICED_ENDLESS],
  ["showdown", GameModes.SHOWDOWN],
];

const round6 = (n: number): number => Math.round(n * 1e6) / 1e6;

function withStubParty<T>(topLevel: number, fn: () => T): T {
  const previous = globalScene;
  initGlobalScene({ getPlayerParty: () => [{ level: topLevel }] } as unknown as BattleScene);
  try {
    return fn();
  } finally {
    initGlobalScene(previous);
  }
}

/** Capture the live runtime's timeline behaviour. Leaves pacing/difficulty reset. */
export function captureLiveTimeline(): LiveTimelineCapture {
  const out: LiveTimelineCapture = {};
  try {
    for (const pacing of CAPTURE_PACINGS) {
      setErRunPacing(pacing);
      setErDifficulty("ace");
      const final = pacing === "sprint" ? 100 : 200;
      const classic = getGameMode(GameModes.CLASSIC);
      const waves = Array.from({ length: final }, (_, i) => i + 1);
      const movePower: number[] = [];
      for (const w of waves) {
        const mult = getErEarlyWaveMovePowerMultiplier(w);
        if (mult >= 1) {
          break;
        }
        movePower.push(round6(mult));
      }
      const rewardTierStarts: number[] = [];
      let lastTier = 0;
      for (const w of waves) {
        const tier = getErRewardTier(w, pacing);
        if (tier !== lastTier) {
          rewardTierStarts.push(w);
          lastTier = tier;
        }
      }
      const modes: LivePacingCapture["modes"] = {};
      for (const [key, id] of MODE_KEYS) {
        const mode = getGameMode(id);
        const finalWaves: number[] = [];
        for (let w = 1; w <= 500; w++) {
          if (mode.isWaveFinal(w)) {
            finalWaves.push(w);
          }
        }
        modes[key] = { finalWaves, meWindow: [...mode.getMysteryEncounterLegalWaves()] as [number, number] };
      }
      const difficulties: Record<string, LiveDifficultyCapture> = {};
      for (const difficulty of CAPTURE_DIFFICULTIES) {
        setErDifficulty(difficulty);
        const ghostWaves = [...ghostWavesForCurrentRun()];
        for (const w of waves) {
          if (isErGhostWave(w) !== ghostWaves.includes(w)) {
            throw new Error(`ghost list/predicate disagree at ${w}`);
          }
        }
        const extraRivals: [number, string][] = [];
        const forcedCadenceWaves: number[] = [];
        const hellHandicap: [number, number][] = [];
        for (const w of waves) {
          const rival = erExtraRivalTypeForWave(w);
          if (rival !== null) {
            extraRivals.push([w, TrainerType[rival]]);
          }
          if (erForcesTrainerWave(w)) {
            forcedCadenceWaves.push(w);
          }
          const scaled = withStubParty(50, () => applyErHellEnemyLevelScaling([50], w));
          const handicap = 50 - (scaled?.[0] ?? 50);
          if (handicap !== 0) {
            hellHandicap.push([w, handicap]);
          }
        }
        difficulties[difficulty] = {
          ghostWaves,
          ghostIndex: ghostWaves.map(w => [w, ghostWavesForCurrentRun().indexOf(w)]),
          extraRivals,
          rivalSequence: erRivalWaveSequence().map(([w, t]) => [w, TrainerType[t]]),
          forcedCadenceWaves,
          hellHandicap,
          youngsterInnates: Array.from({ length: 100 }, (_, i) => erYoungsterFreeInnateSlots(i + 1)),
        };
      }
      setErDifficulty("ace");
      out[pacing] = {
        final,
        gymInterval: getErGymInterval(),
        meTarget: getErMysteryEncounterTarget(),
        finaleRoutingStartWave: getErFinaleRoutingStartWave(),
        lateZoneStart: waves.find(w => erInLateGameZone(w)) ?? -1,
        movePower,
        rewardTierStarts,
        gymBoss: {
          seedA: waves.filter(w => classic.isTrainerBoss(w, BiomeId.PLAINS, false)),
          seedB: waves.filter(w => classic.isTrainerBoss(w, BiomeId.PLAINS, true)),
        },
        boss: waves.filter(w => classic.isBoss(w)),
        modes,
        difficulties,
      };
    }
  } finally {
    resetErRunPacing();
    resetErDifficulty();
  }
  return out;
}
