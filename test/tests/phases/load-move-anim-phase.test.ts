import * as battleAnims from "#data/battle-anims";
import { MoveId } from "#enums/move-id";
import { LoadMoveAnimPhase } from "#phases/load-move-anim-phase";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

describe("LoadMoveAnimPhase", () => {
  let anims: { initMoveAnim: ReturnType<typeof vi.fn>; loadMoveAnimAssets: ReturnType<typeof vi.fn> };

  beforeEach(() => {
    anims = {
      initMoveAnim: vi.spyOn(battleAnims, "initMoveAnim") as any,
      loadMoveAnimAssets: vi.spyOn(battleAnims, "loadMoveAnimAssets") as any,
    };
    vi.useFakeTimers();
  });
  afterEach(() => {
    vi.useRealTimers();
    vi.restoreAllMocks();
  });

  function startPhase() {
    const phase = new LoadMoveAnimPhase(MoveId.TACKLE);
    const end = vi.spyOn(phase, "end").mockImplementation(() => {});
    phase.start();
    return end;
  }

  it("ends once when loading succeeds", async () => {
    anims.initMoveAnim.mockResolvedValue(undefined);
    anims.loadMoveAnimAssets.mockResolvedValue(undefined);
    const end = startPhase();
    await vi.advanceTimersByTimeAsync(10);
    await vi.advanceTimersByTimeAsync(5000);
    expect(end).toHaveBeenCalledTimes(1);
  });

  it("ends when loading rejects", async () => {
    anims.initMoveAnim.mockRejectedValue(new Error("boom"));
    const end = startPhase();
    await vi.advanceTimersByTimeAsync(10);
    expect(end).toHaveBeenCalledTimes(1);
  });

  it("ends via the watchdog when loading never finishes", async () => {
    anims.initMoveAnim.mockReturnValue(new Promise(() => {}));
    const end = startPhase();
    await vi.advanceTimersByTimeAsync(2000);
    expect(end).not.toHaveBeenCalled();
    await vi.advanceTimersByTimeAsync(2000);
    expect(end).toHaveBeenCalledTimes(1);
  });
});
