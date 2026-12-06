/*
 * SPDX-FileCopyrightText: 2024-2026 Pagefault Games
 *
 * SPDX-License-Identifier: AGPL-3.0-only
 */

// =============================================================================
// Universal floating "Send Logs" button (available in BOTH dev AND production
// / zip builds so every tester can export full diagnostic logs).
//
// When clicked:
//   1. Prompts for an optional short note (Cancel skips the note and still saves).
//   2. Builds a complete diagnostic report (state, build identity, frametime &
//      hitch summary, asset load/retry diagnostics, co-op control-plane, verbose
//      console ring buffer, and replay trace).
//   3. Opens a native save-location file picker (`showSaveFilePicker`, letting
//      the player pick the folder and filename directly) when supported by the
//      browser, with an automatic `<a download>` fallback otherwise.
//   4. Also copies to clipboard and posts to `/__devlog` when a dev server is
//      present.
// =============================================================================

import { globalScene } from "#app/global-scene";
import {
  formatCoopControlPlane,
  formatLiveCoopReportCorrelation,
} from "#data/elite-redux/coop/coop-diagnostics";
import { formatBootDiagnostics } from "#data/elite-redux/er-boot-diagnostics";
import { DEVLOG_REPLAY_TRACE_MARKER } from "#data/elite-redux/er-bug-report";
import { getErDifficulty } from "#data/elite-redux/er-run-difficulty";
import { getReplayTrace } from "#data/elite-redux/replay-recorder";
import { formatErBuildIdentity, getErBuildIdentity } from "#utils/build-identity";
import { formatConsoleSnapshot } from "#utils/console-ring-buffer";
import { formatPerfDiagnosticsReport } from "#utils/perf-diagnostics";

export const SEND_LOGS_BUTTON_ID = "er-dev-log-btn";

interface SaveFilePickerWritable {
  write(data: string | Blob): Promise<void>;
  close(): Promise<void>;
}

interface SaveFilePickerHandle {
  createWritable(): Promise<SaveFilePickerWritable>;
}

interface WindowWithFilePicker extends Window {
  showSaveFilePicker?: (options?: {
    suggestedName?: string;
    types?: { description?: string; accept: Record<string, string[]> }[];
  }) => Promise<SaveFilePickerHandle>;
}

export interface SendLogsContextProvider {
  getScenarioLabel?: () => string | null;
  getShareCode?: () => string | null;
  onSent?: (report: string, comment: string) => void;
}

let contextProvider: SendLogsContextProvider | null = null;

/** Allow dev-tools (when loaded) to enrich Send Logs with active scenario metadata. */
export function registerSendLogsContextProvider(provider: SendLogsContextProvider): void {
  contextProvider = provider;
}

function captureStateHeader(): string {
  try {
    const s = globalScene;
    const party =
      s
        ?.getPlayerParty?.()
        ?.map(p => {
          const moves = p
            ?.getMoveset?.()
            ?.map(m => m?.getMove?.()?.name ?? `?${m?.moveId ?? ""}`)
            .join("/");
          return `${p?.species?.name ?? "?"}(L${p?.level ?? "?"} ${p?.hp ?? "?"}hp f${p?.formIndex ?? 0}${p?.shiny ? ` sh${p?.variant ?? 0}` : ""} [${moves ?? ""}])`;
        })
        .join(", ") ?? "";
    const enemy =
      s
        ?.getEnemyParty?.()
        ?.map(p => {
          const moves = p
            ?.getMoveset?.()
            ?.map(m => m?.getMove?.()?.name ?? `?${m?.moveId ?? ""}`)
            .join("/");
          return `${p?.species?.name ?? "?"}(L${p?.level ?? "?"} f${p?.formIndex ?? 0}${p?.shiny ? ` sh${p?.variant ?? 0}` : ""} [${moves ?? ""}])`;
        })
        .join(", ") ?? "";
    const build = getErBuildIdentity().id;
    const bootDiag = (() => {
      try {
        return formatBootDiagnostics();
      } catch {
        return "";
      }
    })();
    const phaseName = s?.phaseManager?.getCurrentPhase?.()?.phaseName ?? "?";
    return [
      `url:      ${typeof location !== "undefined" ? location.href : "?"}`,
      `build:    ${build}`,
      `ua:       ${typeof navigator === "undefined" ? "?" : navigator.userAgent}`,
      ...(bootDiag ? [bootDiag] : []),
      `mode:     ${s?.gameMode?.modeId ?? "?"}  diff:${getErDifficulty()}  wave:${s?.currentBattle?.waveIndex ?? "?"}  phase:${phaseName}`,
      `seed:     ${s?.seed ?? "?"}`,
      `party:    ${party}`,
      `enemy:    ${enemy}`,
    ].join("\n");
  } catch (err) {
    return `state capture failed: ${String(err)}`;
  }
}

export function buildDiagnosticLogReport(comment?: string): string {
  const commentBlock = comment?.trim() ? `----- COMMENT -----\n${comment.trim()}\n\n` : "";
  const scenarioLabel = contextProvider?.getScenarioLabel?.();
  const shareCode = contextProvider?.getShareCode?.();
  const scenarioBlock = scenarioLabel ? `scenario: ${scenarioLabel}\n` : "";
  const shareBlock = shareCode ? `share-code: ${shareCode}\n` : "";

  const buildIdentityBlock = (() => {
    try {
      return `${formatErBuildIdentity()}\n\n`;
    } catch {
      return "";
    }
  })();

  const correlationBlock = (() => {
    try {
      const b = formatLiveCoopReportCorrelation();
      return b ? `${b}\n\n` : "";
    } catch {
      return "";
    }
  })();

  const controlPlaneBlock = (() => {
    try {
      const b = formatCoopControlPlane();
      return b ? `${b}\n\n` : "";
    } catch {
      return "";
    }
  })();

  const perfBlock = (() => {
    try {
      return `${formatPerfDiagnosticsReport()}\n\n`;
    } catch {
      return "";
    }
  })();

  const replayBlock = (() => {
    let trace = "(none)";
    try {
      const t = getReplayTrace();
      if (t != null) {
        trace = JSON.stringify(t);
      }
    } catch {
      /* ignore */
    }
    return `${DEVLOG_REPLAY_TRACE_MARKER}\n${trace}\n`;
  })();

  return (
    `${scenarioBlock}${shareBlock}${captureStateHeader()}\n\n${commentBlock}`
    + `${buildIdentityBlock}${correlationBlock}${controlPlaneBlock}${perfBlock}`
    + `----- CONSOLE -----\n${formatConsoleSnapshot()}\n\n${replayBlock}`
  );
}

/**
 * Prompt the user to choose where to save the log file using the native File
 * System Access API (`showSaveFilePicker`) when available, falling back to a
 * standard browser download otherwise.
 */
export async function saveLogReportToDisk(
  report: string,
  suggestedName = `prr-log-${new Date().toISOString().replace(/[:.]/g, "-")}.txt`,
): Promise<"picked" | "cancelled" | "downloaded" | "failed"> {
  const win = typeof window !== "undefined" ? (window as WindowWithFilePicker) : undefined;
  if (typeof win?.showSaveFilePicker === "function") {
    try {
      const handle = await win.showSaveFilePicker({
        suggestedName,
        types: [
          {
            description: "PokeRogue Redux Log File",
            accept: { "text/plain": [".txt", ".log"] },
          },
        ],
      });
      const writable = await handle.createWritable();
      await writable.write(report);
      await writable.close();
      return "picked";
    } catch (err) {
      if (err && typeof err === "object" && (err as { name?: string }).name === "AbortError") {
        return "cancelled";
      }
      // Fall through to standard browser download if picker failed for security/sandbox reasons.
    }
  }

  try {
    const blob = new Blob([report], { type: "text/plain;charset=utf-8" });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = suggestedName;
    a.style.display = "none";
    document.body.appendChild(a);
    a.click();
    a.remove();
    setTimeout(() => URL.revokeObjectURL(url), 1000);
    return "downloaded";
  } catch {
    return "failed";
  }
}

const DEFAULT_BUTTON_LABEL = "Send Logs";
let sendInFlight = false;
let resetLabelTimer: ReturnType<typeof setTimeout> | null = null;

async function handleSendLogsClick(button: HTMLButtonElement): Promise<void> {
  if (sendInFlight) {
    return;
  }
  sendInFlight = true;
  if (resetLabelTimer !== null) {
    clearTimeout(resetLabelTimer);
    resetLabelTimer = null;
  }
  try {
    const comment = window.prompt("Optional note about what happened (Cancel to skip):", "") ?? "";
    const report = buildDiagnosticLogReport(comment);
    contextProvider?.onSent?.(report, comment);

    // Open the native file/folder save picker FIRST while the user gesture is still fresh!
    const saveResult = await saveLogReportToDisk(report);

    let localOk = false;
    try {
      const res = await fetch("/__devlog", { method: "POST", body: report });
      localOk = res.ok;
    } catch {
      localOk = false;
    }

    let copied = false;
    try {
      if (navigator.clipboard?.writeText) {
        await navigator.clipboard.writeText(report);
        copied = true;
      }
    } catch {
      copied = false;
    }

    if (saveResult === "picked") {
      button.textContent = localOk ? "Saved + Sent" : "Saved ✓";
    } else if (saveResult === "downloaded") {
      button.textContent = localOk ? "Downloaded + Sent" : "Downloaded ✓";
    } else if (saveResult === "cancelled") {
      button.textContent = localOk ? "Sent (local)" : copied ? "Copied ✓" : "Cancelled";
    } else {
      button.textContent = localOk ? "Sent ✓" : copied ? "Copied ✓" : "Save Failed";
    }

    resetLabelTimer = setTimeout(() => {
      button.textContent = DEFAULT_BUTTON_LABEL;
      resetLabelTimer = null;
    }, 2000);
  } finally {
    sendInFlight = false;
  }
}

/** Inject the floating top-right "Send Logs" button in all builds. Idempotent. */
export function installSendLogsButton(): void {
  if (typeof document === "undefined" || !document.body || document.getElementById(SEND_LOGS_BUTTON_ID)) {
    return;
  }
  const button = document.createElement("button");
  button.id = SEND_LOGS_BUTTON_ID;
  button.type = "button";
  button.textContent = "Send Logs";
  button.title = "Save a full diagnostic log file (frametime, hitches, assets, console)";
  Object.assign(button.style, {
    position: "fixed",
    top: "6px",
    right: "6px",
    zIndex: "99999",
    padding: "5px 9px",
    font: "12px/1.2 monospace",
    color: "#fff",
    background: "#b3245c",
    border: "1px solid #fff",
    borderRadius: "6px",
    cursor: "pointer",
    opacity: "0.85",
  } satisfies Partial<CSSStyleDeclaration>);
  // Keep out of keyboard focus path so Space/Enter gameplay never re-triggers it.
  button.tabIndex = -1;
  button.addEventListener("mousedown", e => e.preventDefault());
  button.addEventListener("click", () => {
    button.blur();
    handleSendLogsClick(button).catch(() => {});
  });
  document.body.appendChild(button);
}
