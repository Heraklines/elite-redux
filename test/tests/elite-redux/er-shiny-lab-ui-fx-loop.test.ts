import { globalScene, initGlobalScene } from "#app/global-scene";
import { ErTrainerAuraFx } from "#sprites/er-trainer-aura-fx";
import { afterEach, describe, expect, it, vi } from "vitest";

describe("ER animated look outside battle", () => {
  const original = globalScene;
  afterEach(() => initGlobalScene(original));

  it("repeats after one loop, so no new textures are rendered forever", () => {
    const clock = { now: 700 };
    initGlobalScene({ time: clock } as unknown as typeof globalScene);
    const refresh = vi.fn((..._args: unknown[]) => true);
    const fx = Object.assign(Object.create(ErTrainerAuraFx.prototype), {
      destroyed: false,
      look: { params: { speed: 1 } },
      entries: [{ overlay: { refresh }, base: { texture: { key: "t" }, setVisible: vi.fn() } }],
    }) as ErTrainerAuraFx;

    fx.refresh();
    clock.now += 4000; // one loop at speed 1
    fx.refresh();

    expect(refresh.mock.calls[1][2]).toBe(refresh.mock.calls[0][2]);
  });
});
