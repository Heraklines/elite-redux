/*
 * SPDX-FileCopyrightText: 2024-2026 Pagefault Games
 *
 * SPDX-License-Identifier: AGPL-3.0-only
 */

// =============================================================================
// Mode & Run Timeline runtime adapter.
//
// Resolves `er-mode-timeline-overrides.json` once and serves the ACTIVE rules: the run's pin when one is
// set (new run / resumed save / Daily), otherwise the shipped bundle. Imports only the pure core, the JSON
// and the GameModes enum, so er-run-pacing / er-run-difficulty can depend on it without a cycle.
// =============================================================================

import { GameModes } from "#enums/game-modes";
import timelineOverridesJson from "../er-mode-timeline-overrides.json";
import {
  computeTimelineHash,
  type ErModeTimelineOverrides,
  type ErTimelinePayload,
  normalizeTimelineOverrides,
  type ResolvedTimeline,
  resolveDailyPayload,
  resolveTimeline,
  type TimelineMode,
} from "./er-timeline-core";

/** The per-run snapshot persisted on the session save (`erTimelinePin`). */
export interface ErTimelinePin {
  v: 1;
  hash: string;
  overrides: ErTimelinePayload;
}

let bundle: ErModeTimelineOverrides = timelineOverridesJson as ErModeTimelineOverrides;
let bundleResolved: ResolvedTimeline | null = null;
let bundleHash: string | null = null;
let pin: ErTimelinePin | null = null;
let pinResolved: ResolvedTimeline | null = null;

function bundleTimeline(): ResolvedTimeline {
  bundleResolved ??= resolveTimeline(bundle, message => console.warn(`[er-timeline] ${message}`));
  return bundleResolved;
}

/** The rules the current run plays by (pin, else the shipped bundle). Never mutate the result. */
export function getActiveTimeline(): ResolvedTimeline {
  if (pin !== null) {
    pinResolved ??= resolveTimeline(pin.overrides);
    return pinResolved;
  }
  return bundleTimeline();
}

/** Content hash of the shipped bundle (`"vanilla"` when it carries no rule). */
export function getErTimelineBundleHash(): string {
  bundleHash ??= computeTimelineHash(bundle);
  return bundleHash;
}

/** Hash of the run pin, or null when no run is pinned. */
export function getErTimelinePinHash(): string | null {
  return pin?.hash ?? null;
}

/** The hash the current run plays by (pin, else bundle). */
export function getErTimelineHash(): string {
  return getErTimelinePinHash() ?? getErTimelineBundleHash();
}

export function timelineModeForGameMode(modeId: GameModes): TimelineMode {
  switch (modeId) {
    case GameModes.CLASSIC:
      return "classic";
    case GameModes.CHALLENGE:
      return "challenge";
    case GameModes.FUN:
      return "fun";
    case GameModes.COOP:
      return "coop";
    case GameModes.LLM_DIRECTOR:
      return "llm";
    case GameModes.DAILY:
      return "daily";
    case GameModes.ENDLESS:
      return "endless";
    case GameModes.SPLICED_ENDLESS:
      return "splicedEndless";
    case GameModes.SHOWDOWN:
      return "showdown";
  }
}

function setPin(overrides: ErTimelinePayload): ErTimelinePin {
  pin = { v: 1, hash: computeTimelineHash(overrides), overrides };
  pinResolved = null;
  return pin;
}

/**
 * Pin the rules for a new run. Daily uses the pre-commit payload while a same-day deferral is pending
 * (§4.4); every other mode pins the current bundle.
 */
export function pinErTimelineForRun(opts: { mode: TimelineMode; nowMs?: number }): ErTimelinePin {
  const payload =
    opts.mode === "daily" ? resolveDailyPayload(bundle, opts.nowMs ?? Date.now()) : normalizeTimelineOverrides(bundle);
  return setPin(payload);
}

/** The pin to persist on the session save (undefined when the run is unpinned). */
export function getErTimelineSaveData(): ErTimelinePin | undefined {
  return pin === null ? undefined : { v: 1, hash: pin.hash, overrides: JSON.parse(JSON.stringify(pin.overrides)) };
}

/** Restore a saved pin. Legacy saves (no pin) fall back to the current bundle. */
export function restoreErTimelinePin(saved: unknown): void {
  const candidate = saved as Partial<ErTimelinePin> | null | undefined;
  if (candidate?.v !== 1 || typeof candidate.overrides !== "object" || candidate.overrides === null) {
    clearErTimelinePin();
    return;
  }
  setPin(normalizeTimelineOverrides(candidate.overrides));
}

export function clearErTimelinePin(): void {
  pin = null;
  pinResolved = null;
}

/** Test seam: swap the shipped bundle (undefined restores the JSON) and clear any pin. */
export function setErTimelineOverridesForTesting(overrides?: ErModeTimelineOverrides): void {
  bundle = overrides ?? (timelineOverridesJson as ErModeTimelineOverrides);
  bundleResolved = null;
  bundleHash = null;
  clearErTimelinePin();
}
