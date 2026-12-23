/*
 * SPDX-FileCopyrightText: 2024-2026 Pagefault Games
 * SPDX-License-Identifier: AGPL-3.0-only
 */

import {
  resetCoopAbilityOperationState,
  setCoopAbilityOperationEpoch,
  setCoopAbilityOperationRevisionFloor,
} from "#data/elite-redux/coop/coop-ability-operation";
import {
  resetCoopBargainOperationState,
  setCoopBargainOperationEpoch,
  setCoopBargainOperationRevisionFloor,
} from "#data/elite-redux/coop/coop-bargain-operation";
import {
  resetCoopBiomeOperationState,
  setCoopBiomeOperationEpoch,
  setCoopBiomeOperationRevisionFloor,
} from "#data/elite-redux/coop/coop-biome-operation";
import {
  resetCoopCatchFullOperationState,
  setCoopCatchFullOperationEpoch,
  setCoopCatchFullOperationRevisionFloor,
} from "#data/elite-redux/coop/coop-catch-full-operation";
import {
  resetCoopColosseumOperationState,
  setCoopColosseumOperationEpoch,
  setCoopColosseumOperationRevisionFloor,
} from "#data/elite-redux/coop/coop-colosseum-operation";
import {
  resetCoopFaintSwitchOperationState,
  setCoopFaintSwitchOperationEpoch,
  setCoopFaintSwitchOperationRevisionFloor,
} from "#data/elite-redux/coop/coop-faint-switch-operation";
import {
  resetCoopLearnMoveOperationState,
  setCoopLearnMoveOperationEpoch,
  setCoopLearnMoveOperationRevisionFloor,
} from "#data/elite-redux/coop/coop-learn-move-operation";
import {
  resetCoopMeOperationState,
  setCoopMeOperationEpoch,
  setCoopMeOperationRevisionFloor,
} from "#data/elite-redux/coop/coop-me-operation";
import {
  COOP_OPERATION_SURFACES,
  type CoopOperationSurfaceClass,
} from "#data/elite-redux/coop/coop-operation-surface-registry";
import {
  resetCoopRevivalOperationState,
  setCoopRevivalOperationEpoch,
  setCoopRevivalOperationRevisionFloor,
} from "#data/elite-redux/coop/coop-revival-operation";
import {
  resetCoopRewardOperationState,
  setCoopRewardOperationEpoch,
  setCoopRewardOperationRevisionFloor,
} from "#data/elite-redux/coop/coop-reward-operation";
import {
  resetCoopStormglassOperationState,
  setCoopStormglassOperationEpoch,
  setCoopStormglassOperationRevisionFloor,
} from "#data/elite-redux/coop/coop-stormglass-operation";
import {
  type CoopWaveAdvanceOperationBinding,
  resetCoopWaveAdvanceOperationState,
  setCoopWaveAdvanceOperationEpoch,
  setCoopWaveAdvanceOperationRevisionFloor,
} from "#data/elite-redux/coop/coop-wave-operation";

interface CoopOperationSurfaceLifecycle {
  setEpoch(epoch: number, waveBinding?: CoopWaveAdvanceOperationBinding | null): void;
  setRevisionFloor(highWater: number, waveBinding?: CoopWaveAdvanceOperationBinding | null): void;
  reset(waveBinding?: CoopWaveAdvanceOperationBinding | null): void;
}

/**
 * Epoch, revision floor and reset for every operation surface. Only `op:wave` takes the wave binding: other
 * surfaces also accept a binding of the same shape, so their setters are wrapped to never receive it.
 */
export const COOP_OPERATION_SURFACE_LIFECYCLE: Record<CoopOperationSurfaceClass, CoopOperationSurfaceLifecycle> = {
  "op:ability": {
    setEpoch: epoch => setCoopAbilityOperationEpoch(epoch),
    setRevisionFloor: highWater => setCoopAbilityOperationRevisionFloor(highWater),
    reset: () => resetCoopAbilityOperationState(),
  },
  "op:bargain": {
    setEpoch: epoch => setCoopBargainOperationEpoch(epoch),
    setRevisionFloor: highWater => setCoopBargainOperationRevisionFloor(highWater),
    reset: () => resetCoopBargainOperationState(),
  },
  "op:biome": {
    setEpoch: epoch => setCoopBiomeOperationEpoch(epoch),
    setRevisionFloor: highWater => setCoopBiomeOperationRevisionFloor(highWater),
    reset: () => resetCoopBiomeOperationState(),
  },
  "op:catchFull": {
    setEpoch: epoch => setCoopCatchFullOperationEpoch(epoch),
    setRevisionFloor: highWater => setCoopCatchFullOperationRevisionFloor(highWater),
    reset: () => resetCoopCatchFullOperationState(),
  },
  "op:colosseum": {
    setEpoch: epoch => setCoopColosseumOperationEpoch(epoch),
    setRevisionFloor: highWater => setCoopColosseumOperationRevisionFloor(highWater),
    reset: () => resetCoopColosseumOperationState(),
  },
  "op:faintSwitch": {
    setEpoch: epoch => setCoopFaintSwitchOperationEpoch(epoch),
    setRevisionFloor: highWater => setCoopFaintSwitchOperationRevisionFloor(highWater),
    reset: () => resetCoopFaintSwitchOperationState(),
  },
  "op:learnMove": {
    setEpoch: epoch => setCoopLearnMoveOperationEpoch(epoch),
    setRevisionFloor: highWater => setCoopLearnMoveOperationRevisionFloor(highWater),
    reset: () => resetCoopLearnMoveOperationState(),
  },
  "op:me": {
    setEpoch: epoch => setCoopMeOperationEpoch(epoch),
    setRevisionFloor: highWater => setCoopMeOperationRevisionFloor(highWater),
    reset: () => resetCoopMeOperationState(),
  },
  "op:revival": {
    setEpoch: epoch => setCoopRevivalOperationEpoch(epoch),
    setRevisionFloor: highWater => setCoopRevivalOperationRevisionFloor(highWater),
    reset: () => resetCoopRevivalOperationState(),
  },
  "op:reward": {
    setEpoch: epoch => setCoopRewardOperationEpoch(epoch),
    setRevisionFloor: highWater => setCoopRewardOperationRevisionFloor(highWater),
    reset: () => resetCoopRewardOperationState(),
  },
  "op:stormglass": {
    setEpoch: epoch => setCoopStormglassOperationEpoch(epoch),
    setRevisionFloor: highWater => setCoopStormglassOperationRevisionFloor(highWater),
    reset: () => resetCoopStormglassOperationState(),
  },
  "op:wave": {
    setEpoch: (epoch, waveBinding) => setCoopWaveAdvanceOperationEpoch(epoch, waveBinding),
    setRevisionFloor: (highWater, waveBinding) => setCoopWaveAdvanceOperationRevisionFloor(highWater, waveBinding),
    reset: waveBinding => resetCoopWaveAdvanceOperationState(waveBinding),
  },
};

/** Apply the session controller's host-negotiated epoch, so every surface rejects prior-run ids. */
export function applyCoopOperationEpoch(epoch: number, waveBinding?: CoopWaveAdvanceOperationBinding | null): void {
  if (!Number.isSafeInteger(epoch) || epoch <= 0) {
    return;
  }
  for (const surface of COOP_OPERATION_SURFACES) {
    COOP_OPERATION_SURFACE_LIFECYCLE[surface].setEpoch(epoch, waveBinding);
  }
}

/** Restore each surface's saved `op:*` high-water mark after a cold resume. */
export function restoreCoopOperationRevisionFloors(
  marks: Readonly<Record<string, number>>,
  waveBinding?: CoopWaveAdvanceOperationBinding | null,
): void {
  for (const surface of COOP_OPERATION_SURFACES) {
    COOP_OPERATION_SURFACE_LIFECYCLE[surface].setRevisionFloor(marks[surface] ?? 0, waveBinding);
  }
}

/** Session teardown: drop every surface's operation state. */
export function resetCoopOperationSurfaces(waveBinding?: CoopWaveAdvanceOperationBinding | null): void {
  for (const surface of COOP_OPERATION_SURFACES) {
    COOP_OPERATION_SURFACE_LIFECYCLE[surface].reset(waveBinding);
  }
}
