import { globalScene, initGlobalScene } from "#app/global-scene";
import { getErShinyLabAnimatedSpriteFxTime } from "#sprites/er-shiny-lab-sprite-fx";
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

  it("gives each frame of an animated sprite one effect time, whatever the clock says", () => {
    const clock = { now: 0 };
    initGlobalScene({ time: clock } as unknown as typeof globalScene);
    const frames = Array.from({ length: 30 }, (_, i) => ({ index: i + 1 }));
    const anims = { currentAnim: { frames, duration: 9000 }, currentFrame: frames[0] };
    const states = new Set<string>();
    const times: number[] = [];
    // Two minutes of 100 ms refreshes over a sprite that shows each frame for 300 ms.
    for (let tick = 0; tick < 1200; tick++) {
      clock.now = tick * 100;
      anims.currentFrame = frames[Math.floor(tick / 3) % frames.length];
      const time = getErShinyLabAnimatedSpriteFxTime({ anims } as unknown as Phaser.GameObjects.Sprite, 100, 4000);
      times.push(time);
      states.add(`${anims.currentFrame.index}|${time.toFixed(2)}`);
    }
    expect(states.size).toBe(30);
    // 9 s of sprite animation holds two 4 s effect loops.
    expect(Math.max(...times)).toBeLessThan(4);
    expect(times[45]).toBeCloseTo(0, 5);
  });

  it("keeps a slow effect slow over a short animation, and still repeats", () => {
    const clock = { now: 0 };
    initGlobalScene({ time: clock } as unknown as typeof globalScene);
    const frames = Array.from({ length: 9 }, (_, i) => ({ index: i + 1 }));
    const anims = { currentAnim: { frames, duration: 900 }, currentFrame: frames[0] };
    const times: number[] = [];
    // 0.25x speed: one effect loop takes 16 s, and the 0.9 s sprite animation plays 18 times in it.
    for (let tick = 0; tick < 1200; tick++) {
      clock.now = tick * 100 + 40;
      anims.currentFrame = frames[tick % frames.length];
      times.push(getErShinyLabAnimatedSpriteFxTime({ anims } as unknown as Phaser.GameObjects.Sprite, 100, 16000));
    }
    expect(new Set(times.map(t => t.toFixed(3))).size).toBe(162);
    // No jumps: each tick moves the effect on by about the 100 ms that passed.
    const steps = times.slice(1).map((t, i) => (t - times[i] + 16) % 16);
    expect(Math.min(...steps)).toBeCloseTo(16 / 162, 5);
    expect(Math.max(...steps)).toBeCloseTo(16 / 162, 5);
  });
});
