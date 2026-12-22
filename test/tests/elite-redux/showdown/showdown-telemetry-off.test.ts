import * as recorder from "#data/elite-redux/replay-recorder";
import { beginShowdownTelemetry, sealShowdownTelemetry } from "#data/elite-redux/showdown/showdown-telemetry";
import { afterEach, describe, expect, it, vi } from "vitest";

describe("Showdown telemetry and VITE_TELEMETRY", () => {
  afterEach(() => {
    vi.restoreAllMocks();
    vi.unstubAllEnvs();
  });

  const send = async (flag: string) => {
    vi.stubEnv("VITE_TELEMETRY", flag);
    vi.stubEnv("VITE_SERVER_URL_TELEMETRY", "https://tel.test");
    vi.spyOn(recorder, "getReplayTrace").mockReturnValue({ turns: [] } as never);
    const fetchSpy = vi.spyOn(globalThis, "fetch").mockResolvedValue(new Response(""));
    beginShowdownTelemetry({ role: "host", matchId: "m", hostUid: "h", guestUid: "g", hostTeam: [], guestTeam: [] });
    sealShowdownTelemetry({ winner: "host", reason: "victory", voided: false });
    return JSON.parse(String(fetchSpy.mock.calls[0][1]?.body));
  };

  it("sends only the summary when telemetry is off", async () => {
    const payload = await send("off");
    expect(payload).toMatchObject({ matchId: "m", winner: "host", replayTrace: null });
  });

  it("sends the replay trace on a telemetry build", async () => {
    expect((await send("prod")).replayTrace).toEqual({ turns: [] });
  });
});
