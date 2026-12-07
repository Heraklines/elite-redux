/*
 * SPDX-FileCopyrightText: 2024-2026 Pagefault Games
 *
 * SPDX-License-Identifier: AGPL-3.0-only
 */

// =============================================================================
// Lightweight frametime / hitch monitor + structured diagnostic telemetry.
//
// Runs in both dev and production builds with negligible overhead:
//  - Measures requestAnimationFrame deltas and logs any frame >= threshold
//    (default 100ms; configurable via `globalThis.__prrHitchThresholdMs`) with
//    active phase, UI mode, wave/biome, active operation spans, and Phaser
//    loader state so every hitch identifies WHERE and WHY it occurred.
//  - Tracks synchronous and asynchronous operation spans (saves, asset loads,
//    encounters, egg hatches, evolutions) and retains a bounded ring buffer of
//    recent hitches and asset load issues for the Send Logs export.
// =============================================================================

import { globalScene } from "#app/global-scene";
import { BiomeId } from "#enums/biome-id";
import { UiMode } from "#enums/ui-mode";

const DEFAULT_HITCH_THRESHOLD_MS = 100;
const DEFAULT_SLOW_ASYNC_MS = 1200;
const MAX_HITCH_RECORDS = 150;
const MAX_ASSET_EVENTS = 150;

export interface HitchRecord {
  ts: number;
  kind: "frame" | "sync-span" | "async-span";
  durationMs: number;
  label: string;
  phase: string;
  uiMode: string;
  wave: number | null;
  biome: string;
  activeSpans: string[];
  loaderLoading: boolean;
  loaderPending: number;
  loaderInflight: number;
  heapMb: number | null;
  detail?: string | undefined;
}

export interface AssetDiagEvent {
  ts: number;
  kind: "error" | "retry" | "fallback" | "timeout" | "slow";
  key: string;
  detail: string;
}

const hitchBuffer: HitchRecord[] = [];
const assetEventBuffer: AssetDiagEvent[] = [];
const activeSyncSpans: string[] = [];
const activeAsyncSpans = new Map<number, { label: string; startedAt: number; detail?: string | undefined }>();
let nextSpanId = 1;

let rafMonitorInstalled = false;
let lastRafTs = 0;
let totalFramesObserved = 0;
let totalHitchesObserved = 0;
let worstFrameMs = 0;
let lastVisibilityHiddenTs = 0;

function getHitchThresholdMs(): number {
  const override = (globalThis as { __prrHitchThresholdMs?: unknown }).__prrHitchThresholdMs;
  if (typeof override === "number" && Number.isFinite(override) && override >= 16) {
    return override;
  }
  return DEFAULT_HITCH_THRESHOLD_MS;
}

function nowMs(): number {
  return typeof performance !== "undefined" && typeof performance.now === "function"
    ? performance.now()
    : Date.now();
}

function readHeapMb(): number | null {
  const perf = performance as unknown as { memory?: { usedJSHeapSize?: number } } | undefined;
  const used = perf?.memory?.usedJSHeapSize;
  return typeof used === "number" && Number.isFinite(used) ? Math.round((used / (1024 * 1024)) * 10) / 10 : null;
}

function captureSceneContext(): {
  phase: string;
  uiMode: string;
  wave: number | null;
  biome: string;
  loaderLoading: boolean;
  loaderPending: number;
  loaderInflight: number;
} {
  try {
    const scene = globalScene as unknown as {
      phaseManager?: { getCurrentPhase?: () => { phaseName?: string } | null };
      ui?: { getMode?: () => UiMode };
      currentBattle?: { waveIndex?: number };
      arena?: { biomeId?: BiomeId };
      load?: {
        isLoading?: () => boolean;
        list?: { size?: number };
        inflight?: { size?: number };
      };
    } | null;
    const phase = scene?.phaseManager?.getCurrentPhase?.()?.phaseName ?? "none";
    const rawMode = scene?.ui?.getMode?.();
    const uiMode = rawMode != null ? (UiMode[rawMode] ?? String(rawMode)) : "none";
    const wave = scene?.currentBattle?.waveIndex ?? null;
    const rawBiome = scene?.arena?.biomeId;
    const biome = rawBiome != null ? (BiomeId[rawBiome] ?? String(rawBiome)) : "none";
    const loaderLoading = scene?.load?.isLoading?.() ?? false;
    const loaderPending = scene?.load?.list?.size ?? 0;
    const loaderInflight = scene?.load?.inflight?.size ?? 0;
    return { phase, uiMode, wave, biome, loaderLoading, loaderPending, loaderInflight };
  } catch {
    return {
      phase: "?",
      uiMode: "?",
      wave: null,
      biome: "?",
      loaderLoading: false,
      loaderPending: 0,
      loaderInflight: 0,
    };
  }
}

function pushHitch(record: HitchRecord): void {
  totalHitchesObserved++;
  hitchBuffer.push(record);
  if (hitchBuffer.length > MAX_HITCH_RECORDS) {
    hitchBuffer.splice(0, hitchBuffer.length - MAX_HITCH_RECORDS);
  }
  const spansStr = record.activeSpans.length > 0 ? ` spans=[${record.activeSpans.join(", ")}]` : "";
  const loaderStr = record.loaderLoading || record.loaderPending > 0 || record.loaderInflight > 0
    ? ` loader=(loading=${record.loaderLoading} pending=${record.loaderPending} inflight=${record.loaderInflight})`
    : "";
  const heapStr = record.heapMb != null ? ` heap=${record.heapMb}MB` : "";
  const detailStr = record.detail ? ` detail=${record.detail}` : "";
  const line = `[hitch:${record.kind}] ${record.durationMs.toFixed(1)}ms label=${record.label} phase=${record.phase} ui=${record.uiMode} wave=${record.wave ?? "-"} biome=${record.biome}${spansStr}${loaderStr}${heapStr}${detailStr}`;
  if (record.durationMs >= 250) {
    console.warn(line);
  } else {
    console.log(line);
  }
}

/** Record an asset loading diagnostic (error, retry, timeout, substitute fallback, or slow load). */
export function recordAssetDiag(kind: AssetDiagEvent["kind"], key: string, detail: string): void {
  assetEventBuffer.push({ ts: Date.now(), kind, key, detail });
  if (assetEventBuffer.length > MAX_ASSET_EVENTS) {
    assetEventBuffer.splice(0, assetEventBuffer.length - MAX_ASSET_EVENTS);
  }
  const line = `[asset:${kind}] key=${key} ${detail}`;
  if (kind === "error" || kind === "fallback" || kind === "timeout") {
    console.warn(line);
  } else {
    console.log(line);
  }
}

/** Measure a synchronous operation and log it as a hitch if it exceeds the frame threshold. */
export function measureSyncSpan<T>(label: string, fn: () => T, detail?: string): T {
  const start = nowMs();
  activeSyncSpans.push(label);
  try {
    return fn();
  } finally {
    const idx = activeSyncSpans.lastIndexOf(label);
    if (idx !== -1) {
      activeSyncSpans.splice(idx, 1);
    }
    const elapsed = nowMs() - start;
    if (elapsed >= getHitchThresholdMs()) {
      const ctx = captureSceneContext();
      pushHitch({
        ts: Date.now(),
        kind: "sync-span",
        durationMs: elapsed,
        label,
        ...ctx,
        activeSpans: [...activeSyncSpans, ...Array.from(activeAsyncSpans.values()).map(s => s.label)],
        heapMb: readHeapMb(),
        detail,
      });
    }
  }
}

/** Start tracking an asynchronous span (asset load, save, encounter transition). Returns an end() callback. */
export function startAsyncSpan(label: string, detail?: string, slowThresholdMs = DEFAULT_SLOW_ASYNC_MS): (endDetail?: string) => number {
  const id = nextSpanId++;
  const startedAt = nowMs();
  activeAsyncSpans.set(id, { label, startedAt, detail });
  let ended = false;
  return (endDetail?: string): number => {
    if (ended) {
      return 0;
    }
    ended = true;
    activeAsyncSpans.delete(id);
    const elapsed = nowMs() - startedAt;
    if (elapsed >= slowThresholdMs) {
      const ctx = captureSceneContext();
      pushHitch({
        ts: Date.now(),
        kind: "async-span",
        durationMs: elapsed,
        label,
        ...ctx,
        activeSpans: [...activeSyncSpans, ...Array.from(activeAsyncSpans.values()).map(s => s.label)],
        heapMb: readHeapMb(),
        detail: endDetail ?? detail,
      });
    }
    return elapsed;
  };
}

/** Install the requestAnimationFrame frametime/hitch monitor. Safe to call multiple times. */
export function installPerfDiagnostics(): void {
  if (rafMonitorInstalled || typeof requestAnimationFrame !== "function") {
    return;
  }
  rafMonitorInstalled = true;

  if (typeof document !== "undefined" && typeof document.addEventListener === "function") {
    document.addEventListener("visibilitychange", () => {
      if (document.hidden) {
        lastVisibilityHiddenTs = nowMs();
      } else {
        // Reset baseline on tab resume so background throttling isn't misreported as a hitch.
        lastRafTs = 0;
      }
    });
  }

  const tick = (ts: number): void => {
    if (lastRafTs > 0) {
      const dt = ts - lastRafTs;
      totalFramesObserved++;
      const tabHiddenRecently =
        (typeof document !== "undefined" && document.hidden)
        || (lastVisibilityHiddenTs > 0 && ts - lastVisibilityHiddenTs < 2000);
      if (!tabHiddenRecently) {
        if (dt > worstFrameMs) {
          worstFrameMs = dt;
        }
        const threshold = getHitchThresholdMs();
        if (dt >= threshold) {
          const ctx = captureSceneContext();
          const runningAsync = Array.from(activeAsyncSpans.values()).map(
            s => `${s.label}(${Math.round(nowMs() - s.startedAt)}ms)`,
          );
          pushHitch({
            ts: Date.now(),
            kind: "frame",
            durationMs: dt,
            label: `raf:${ctx.phase}/${ctx.uiMode}`,
            ...ctx,
            activeSpans: [...activeSyncSpans, ...runningAsync],
            heapMb: readHeapMb(),
          });
        }
      }
    }
    lastRafTs = ts;
    requestAnimationFrame(tick);
  };

  requestAnimationFrame(tick);
}

/** Snapshot of recorded hitches (oldest -> newest). */
export function getHitchSnapshot(): HitchRecord[] {
  return hitchBuffer.slice();
}

/** Snapshot of recorded asset diagnostic events (oldest -> newest). */
export function getAssetDiagSnapshot(): AssetDiagEvent[] {
  return assetEventBuffer.slice();
}

/** Reset metrics (for unit tests). */
export function resetPerfDiagnosticsForTests(): void {
  hitchBuffer.length = 0;
  assetEventBuffer.length = 0;
  activeSyncSpans.length = 0;
  activeAsyncSpans.clear();
  totalFramesObserved = 0;
  totalHitchesObserved = 0;
  worstFrameMs = 0;
}

/** Human-readable section appended to Send Logs / bug reports. */
export function formatPerfDiagnosticsReport(): string {
  const threshold = getHitchThresholdMs();
  const lines: string[] = [
    `----- FRAMETIME & ASSET DIAGNOSTICS (threshold=${threshold}ms) -----`,
    `frames=${totalFramesObserved} hitches=${totalHitchesObserved} worstFrame=${worstFrameMs.toFixed(1)}ms assetEvents=${assetEventBuffer.length}`,
  ];
  if (hitchBuffer.length > 0) {
    lines.push("Recent hitches:");
    for (const h of hitchBuffer.slice(-50)) {
      const t = new Date(h.ts).toISOString().slice(11, 23);
      const spans = h.activeSpans.length > 0 ? ` spans=[${h.activeSpans.join(", ")}]` : "";
      const detail = h.detail ? ` detail=${h.detail}` : "";
      lines.push(
        `  [${t}] ${h.kind} ${h.durationMs.toFixed(1)}ms ${h.label} phase=${h.phase} ui=${h.uiMode} wave=${h.wave ?? "-"} biome=${h.biome} loader=(${h.loaderLoading ? "busy" : "idle"} p=${h.loaderPending} i=${h.loaderInflight})${spans}${detail}`,
      );
    }
  }
  if (assetEventBuffer.length > 0) {
    lines.push("Recent asset events:");
    for (const e of assetEventBuffer.slice(-60)) {
      const t = new Date(e.ts).toISOString().slice(11, 23);
      lines.push(`  [${t}] ${e.kind} key=${e.key} ${e.detail}`);
    }
  }
  return lines.join("\n");
}
