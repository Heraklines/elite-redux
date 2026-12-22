import { beginReplayRecording, clearReplayRecording } from "#data/elite-redux/replay-recorder";
import { beginShowdownTelemetry, sealShowdownTelemetry } from "#data/elite-redux/showdown/showdown-telemetry";
import { GameManager } from "#test/framework/game-manager";
import Phaser from "phaser";
import { afterEach, beforeAll, describe, expect, it, vi } from "vitest";

describe("Showdown telemetry and VITE_TELEMETRY", () => {
  // The seal reads the current scene; without a fresh one a previous file's torn-down scene is left behind.
  beforeAll(() => {
    new GameManager(new Phaser.Game({ type: Phaser.HEADLESS }));
  });

  afterEach(() => {
    clearReplayRecording();
    vi.restoreAllMocks();
    vi.unstubAllEnvs();
  });

  const send = async (flag: string) => {
    vi.stubEnv("VITE_TELEMETRY", flag);
    vi.stubEnv("VITE_SERVER_URL_TELEMETRY", "https://tel.test");
    // A real recording: a spy would not reach the module the test setup has already loaded.
    beginReplayRecording({ seed: "tel", gameModeId: 0, roster: [], currentWave: () => 1 } as never);
    const fetchSpy = vi.spyOn(globalThis, "fetch").mockResolvedValue(new Response(""));
    beginShowdownTelemetry({ role: "host", matchId: "m", hostUid: "h", guestUid: "g", hostTeam: [], guestTeam: [] });
    sealShowdownTelemetry({ winner: "host", reason: "victory", voided: false });
    return JSON.parse(String(fetchSpy.mock.calls[0][1]?.body));
  };

  it("sends only the summary when telemetry is off", async () => {
    const payload = await send("off");
    expect(payload).toMatchObject({ matchId: "m", winner: "host", replayTrace: null });
  });
});
