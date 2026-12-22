/*
 * SPDX-FileCopyrightText: 2024-2026 Pagefault Games
 *
 * SPDX-License-Identifier: AGPL-3.0-only
 */

// EVALUATE (game) side of `effect.pass-positive-stages`: the Bonded Charm "soft baton pass" (er-relics.ts
// erBondedCharmSnapshot / erBondedCharmApply) for any rule. The rule runs on "When I switch out"
// (PreSwitchOutAbAttr), which SwitchSummonPhase applies AFTER the outgoing Pokemon's leaveField() reset its stages
// and BEFORE the incoming Pokemon's fieldSetup(true) (which would wipe stages set earlier). So the phase calls
// erSnapshotPassableStages before the reset, the effect only queues the pass, and the phase calls erApplyStagePass
// once the incoming Pokemon is set up, exactly where the Bonded Charm snapshot is applied.

import { globalScene } from "#app/global-scene";
import { getPokemonNameWithAffix } from "#app/messages";
import { BATTLE_STATS, type BattleStat } from "#enums/stat";
import type { Pokemon } from "#field/pokemon";

interface StageSnapshot {
  readonly stages: readonly [BattleStat, number][];
  readonly waveIndex: number;
  readonly turn: number;
}

/** Positive stages of each outgoing Pokemon, read before leaveField() reset them. */
const SNAPSHOTS = new WeakMap<Pokemon, StageSnapshot>();
/** Outgoing Pokemon whose rule asked to pass its stages on this switch. */
const QUEUED = new WeakSet<Pokemon>();

function battleClock(): { waveIndex: number; turn: number } {
  const battle = globalScene.currentBattle;
  return { waveIndex: battle?.waveIndex ?? -1, turn: battle?.turn ?? -1 };
}

function currentSnapshot(pokemon: Pokemon): StageSnapshot | undefined {
  const snapshot = SNAPSHOTS.get(pokemon);
  if (snapshot === undefined) {
    return;
  }
  const clock = battleClock();
  return snapshot.waveIndex === clock.waveIndex && snapshot.turn === clock.turn ? snapshot : undefined;
}

/**
 * Records the outgoing Pokemon's positive stat stages. SwitchSummonPhase calls it before every leaveField() that
 * clears effects; a call after the reset (no positive stage left) keeps the earlier snapshot instead of erasing it.
 */
export function erSnapshotPassableStages(outgoing: Pokemon): void {
  const stages: [BattleStat, number][] = [];
  for (const stat of BATTLE_STATS) {
    const stage = outgoing.getStatStage(stat);
    if (stage > 0) {
      stages.push([stat, stage]);
    }
  }
  if (stages.length > 0) {
    SNAPSHOTS.set(outgoing, { stages, ...battleClock() });
  }
}

/** True when the Pokemon switching out this turn had positive stages to pass. */
export function erHasPassableStages(outgoing: Pokemon): boolean {
  return currentSnapshot(outgoing) !== undefined;
}

/** The effect's part: pass this switch's snapshot to whoever comes in. */
export function erQueueStagePass(outgoing: Pokemon): void {
  QUEUED.add(outgoing);
}

/**
 * SwitchSummonPhase calls this after the incoming Pokemon's fieldSetup(true), beside erBondedCharmApply. Applies the
 * queued snapshot (same setStatStage as Bonded Charm) and always clears the outgoing Pokemon's record.
 */
export function erApplyStagePass(outgoing: Pokemon, incoming: Pokemon): void {
  const snapshot = currentSnapshot(outgoing);
  const queued = QUEUED.has(outgoing);
  SNAPSHOTS.delete(outgoing);
  QUEUED.delete(outgoing);
  if (!queued || snapshot === undefined || incoming === outgoing) {
    return;
  }
  for (const [stat, stage] of snapshot.stages) {
    incoming.setStatStage(stat, stage);
  }
  globalScene.phaseManager.queueMessage(
    `${getPokemonNameWithAffix(incoming)} inherited ${getPokemonNameWithAffix(outgoing)}'s stat boosts!`,
  );
}
