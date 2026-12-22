/*
 * SPDX-FileCopyrightText: 2024-2026 Pagefault Games
 * SPDX-License-Identifier: AGPL-3.0-only
 */

// Plumbing every co-op operation surface needs. A `binding` pins the runtime captured before an await;
// without one the installed runtime is used. A captured `durability: null` never falls back to it.

import type { CoopDurabilityManager } from "#data/elite-redux/coop/coop-durability";
import type { CoopAuthoritativeEnvelopeV1 } from "#data/elite-redux/coop/coop-operation-envelope";
import {
  isCoopOperationJournalActive,
  isCoopOperationJournalActiveFor,
  tryJournalCoopCommittedEnvelope,
  tryJournalCoopCommittedEnvelopeFor,
} from "#data/elite-redux/coop/coop-operation-journal";
import {
  CoopOperationGuest,
  CoopOperationHost,
  type CoopRuntimeOpState,
  maybeCoopOpSurfaceState,
  requireCoopOpSurfaceState,
  requireCoopOpSurfaceStateFor,
} from "#data/elite-redux/coop/coop-operation-runtime";

/** Stable runtime selectors captured before an await or timer can resume on another client. */
export interface CoopOperationBinding {
  readonly opState: CoopRuntimeOpState;
  readonly durability: CoopDurabilityManager | null;
}

export function coopOpState<T>(surface: string, binding?: CoopOperationBinding | null): T {
  return binding == null
    ? requireCoopOpSurfaceState<T>(surface)
    : requireCoopOpSurfaceStateFor<T>(binding.opState, surface);
}

/** Like {@linkcode coopOpState}, but `null` when no runtime is installed (reset paths). */
export function maybeCoopOpState<T>(surface: string, binding?: CoopOperationBinding | null): T | null {
  return binding == null
    ? maybeCoopOpSurfaceState<T>(surface)
    : requireCoopOpSurfaceStateFor<T>(binding.opState, surface);
}

export function coopOpJournalActive(binding?: CoopOperationBinding | null): boolean {
  return binding == null ? isCoopOperationJournalActive() : isCoopOperationJournalActiveFor(binding.durability);
}

export function retainCoopOpEnvelope(
  envelope: CoopAuthoritativeEnvelopeV1,
  binding?: CoopOperationBinding | null,
): boolean {
  return binding == null
    ? tryJournalCoopCommittedEnvelope(envelope)
    : tryJournalCoopCommittedEnvelopeFor(binding.durability, envelope);
}

/** A `[coop-op]` error is a wiring bug and must never degrade to the legacy fallback. */
export function isCoopOpRuntimeError(error: unknown): boolean {
  return error instanceof Error && error.message.startsWith("[coop-op]");
}

interface CoopOpClockSeed {
  readonly epoch: number;
  readonly revisionFloor: number;
}

export function newCoopOpHost(s: CoopOpClockSeed, binding?: CoopOperationBinding | null): CoopOperationHost {
  const seed = { epoch: s.epoch, initialRevision: s.revisionFloor };
  return binding == null
    ? CoopOperationHost.forActiveRuntime(seed)
    : CoopOperationHost.forRuntime(binding.opState, seed);
}

export function newCoopOpGuest(s: CoopOpClockSeed, binding?: CoopOperationBinding | null): CoopOperationGuest {
  const seed = { epoch: s.epoch, initialRevision: s.revisionFloor };
  return binding == null
    ? CoopOperationGuest.forActiveRuntime(seed)
    : CoopOperationGuest.forRuntime(binding.opState, seed);
}
