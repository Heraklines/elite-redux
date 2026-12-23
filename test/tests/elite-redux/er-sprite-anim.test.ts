/*
 * SPDX-FileCopyrightText: 2024-2026 Pagefault Games
 *
 * SPDX-License-Identifier: AGPL-3.0-only
 */

import {
  applyErAtlasFrameRate,
  erAtlasClips,
  erAtlasFrameDurations,
  erAtlasFrameRate,
  getErActionAnimKey,
  isErLivingSpriteAtlas,
  moveCategoryToErSpriteClip,
  registerErSpriteAnims,
  removeErSpriteAnims,
  syncErAtlasFrameDurations,
} from "#data/elite-redux/er-sprite-anim";
import { MoveCategory } from "#enums/move-category";
import { MoveId } from "#enums/move-id";
import { describe, expect, it, vi } from "vitest";

interface FakeAnimFrame {
  key: string;
  frame: string;
  duration: number;
}

interface FakeAnim {
  key: string;
  frames: FakeAnimFrame[];
  frameRate: number;
  repeat: number;
}

function makeFakeAnimManager() {
  const store = new Map<string, FakeAnim>();
  return {
    store,
    exists: (key: string) => store.has(key),
    get: (key: string) => store.get(key) as unknown as Phaser.Animations.Animation,
    remove: (key: string) => {
      store.delete(key);
    },
    create: (cfg: {
      key: string;
      frames: Phaser.Types.Animations.AnimationFrame[];
      frameRate: number;
      repeat: number;
    }) => {
      const anim: FakeAnim = {
        key: cfg.key,
        frames: cfg.frames.map(f => ({ key: f.key ?? "", frame: String(f.frame), duration: 0 })),
        frameRate: cfg.frameRate,
        repeat: cfg.repeat,
      };
      store.set(cfg.key, anim);
      return anim as unknown as Phaser.Animations.Animation;
    },
  };
}

function makeFrames(key: string, count: number): Phaser.Types.Animations.AnimationFrame[] {
  return Array.from({ length: count }, (_, i) => ({
    key,
    frame: `${String(i + 1).padStart(4, "0")}.png`,
  }));
}

describe("er-sprite-anim multi-clip & per-frame timing", () => {
  it("extracts frameRate, durations_ms, and validated clips cleanly", () => {
    expect(erAtlasFrameRate(undefined)).toBeUndefined();
    expect(erAtlasFrameDurations({})).toBeUndefined();
    expect(erAtlasClips({})).toBeUndefined();

    const customData = {
      animation: {
        frameRate: 8,
        durations_ms: [200, 150, 100, 100, 80, 120],
        clips: {
          idle: { start: 0, end: 1 },
          status: { start: 2, end: 3 },
          special: { start: 4, end: 5, impactFrame: 0 },
          invalidRange: { start: 5, end: 2 },
        },
      },
    };

    expect(erAtlasFrameRate(customData)).toBe(8);
    expect(erAtlasFrameDurations(customData)).toEqual([200, 150, 100, 100, 80, 120]);
    const clips = erAtlasClips(customData);
    expect(clips).toEqual({
      idle: { start: 0, end: 1, repeat: -1 },
      status: { start: 2, end: 3, repeat: 0 },
      special: { start: 4, end: 5, repeat: 0, impactFrame: 0 },
    });
  });

  it("keeps backwards compatibility for atlases without clips", () => {
    const mgr = makeFakeAnimManager();
    const key = "er__regitube";
    const frames = makeFrames(key, 4);
    const customData = { animation: { durations_ms: [120, 120, 120, 120] } };

    registerErSpriteAnims(mgr as unknown as Phaser.Animations.AnimationManager, key, frames, customData);

    expect(mgr.store.size).toBe(1);
    const anim = mgr.store.get(key)!;
    expect(anim.frames.map(f => f.frame)).toEqual(["0001.png", "0002.png", "0003.png", "0004.png"]);
    expect(anim.repeat).toBe(-1);
    expect(anim.frameRate).toBeCloseTo(1000 / 120, 3);
    expect(anim.frames.map(f => f.duration)).toEqual([120, 120, 120, 120]);
  });

  it("locks batch 4-clip idle to static Frame 0 while registering situational action clips under <key>__<clip>", () => {
    const mgr = makeFakeAnimManager();
    const key = "er__iron_exo";
    const frames = makeFrames(key, 10);
    const customData = {
      animation: {
        frameRate: 8,
        durations_ms: [220, 200, 180, 150, 140, 90, 85, 110, 95, 130],
        clips: {
          idle: { start: 0, end: 2, repeat: -1 },
          status: { start: 3, end: 4, repeat: 0 },
          special: { start: 5, end: 7, repeat: 0 },
          physical: { start: 8, end: 9, repeat: 0 },
          "move:5018": { start: 5, end: 6, repeat: 0, frameRate: 12 },
        },
      },
    };

    expect(isErLivingSpriteAtlas(erAtlasClips(customData))).toBe(false);
    registerErSpriteAnims(mgr as unknown as Phaser.Animations.AnimationManager, key, frames, customData);

    // Batch 4-clip sheet: base key locks to crisp Frame 0
    const idle = mgr.store.get(key)!;
    expect(idle.repeat).toBe(-1);
    expect(idle.frames.map(f => f.frame)).toEqual(["0001.png"]);

    // Situational clips are still registered as one-shot with exact frame slices & durations
    const special = mgr.store.get(getErActionAnimKey(key, "special"))!;
    expect(special.repeat).toBe(0);
    expect(special.frames.map(f => f.frame)).toEqual(["0006.png", "0007.png", "0008.png"]);
    expect(special.frames.map(f => f.duration)).toEqual([90, 85, 110]);

    const physical = mgr.store.get(getErActionAnimKey(key, "physical"))!;
    expect(physical.repeat).toBe(0);
    expect(physical.frames.map(f => f.frame)).toEqual(["0009.png", "0010.png"]);
    expect(physical.frames.map(f => f.duration)).toEqual([95, 130]);

    const status = mgr.store.get(getErActionAnimKey(key, "status"))!;
    expect(status.repeat).toBe(0);
    expect(status.frames.map(f => f.frame)).toEqual(["0004.png", "0005.png"]);
    expect(status.frames.map(f => f.duration)).toEqual([150, 140]);

    const moveClip = mgr.store.get(getErActionAnimKey(key, "move:5018"))!;
    expect(moveClip.frameRate).toBe(12);
    expect(moveClip.frames.map(f => f.frame)).toEqual(["0006.png", "0007.png"]);

    // Eviction removes base + all action & move clips
    removeErSpriteAnims(mgr as unknown as Phaser.Animations.AnimationManager, key, customData);
    expect(mgr.store.size).toBe(0);
  });

  it("keeps full multi-frame idle for bespoke Living Sprite suites (Eevee, Eeveelutions, Venusaur, etc.)", () => {
    const mgr = makeFakeAnimManager();
    const key = "pkmn__133";
    const frames = makeFrames(key, 12);
    const customData = {
      animation: {
        frameRate: 8,
        durations_ms: [220, 200, 180, 150, 140, 90, 85, 110, 95, 130, 100, 100],
        clips: {
          idle: { start: 0, end: 2, repeat: -1 },
          idle_fidget: { start: 3, end: 4, repeat: 0 },
          low_hp: { start: 5, end: 6, repeat: -1 },
          physical: { start: 7, end: 8, repeat: 0 },
          special: { start: 9, end: 10, repeat: 0 },
          status: { start: 11, end: 11, repeat: 0 },
        },
      },
    };

    expect(isErLivingSpriteAtlas(erAtlasClips(customData))).toBe(true);
    registerErSpriteAnims(mgr as unknown as Phaser.Animations.AnimationManager, key, frames, customData);

    const idle = mgr.store.get(key)!;
    expect(idle.repeat).toBe(-1);
    expect(idle.frames.map(f => f.frame)).toEqual(["0001.png", "0002.png", "0003.png"]);
    expect(idle.frames.map(f => f.duration)).toEqual([220, 200, 180]);
  });

  it("scales per-frame durations proportionally for status frameRate changes and clears on Freeze", () => {
    const mgr = makeFakeAnimManager();
    const key = "er__skulberus";
    const frames = makeFrames(key, 3);
    const customData = { animation: { frameRate: 10, durations_ms: [100, 150, 200] } };

    mgr.create({ key, frames, frameRate: 10, repeat: -1 });
    applyErAtlasFrameRate(mgr as unknown as Phaser.Animations.AnimationManager, key, customData);
    const anim = mgr.store.get(key)!;
    expect(anim.frames.map(f => f.duration)).toEqual([100, 150, 200]);

    // Paralysis (5 fps = half speed -> double ms per frame)
    syncErAtlasFrameDurations(anim as unknown as Phaser.Animations.Animation, customData, 5);
    expect(anim.frames.map(f => f.duration)).toEqual([200, 300, 400]);

    // Freeze (0 fps -> clear durations so Phaser halts cleanly)
    syncErAtlasFrameDurations(anim as unknown as Phaser.Animations.Animation, customData, 0);
    expect(anim.frames.map(f => f.duration)).toEqual([0, 0, 0]);

    // Cured -> restores authored cadence
    syncErAtlasFrameDurations(anim as unknown as Phaser.Animations.Animation, customData, 10);
    expect(anim.frames.map(f => f.duration)).toEqual([100, 150, 200]);
  });

  it("maps MoveCategory values to the expected situational clip names", () => {
    expect(moveCategoryToErSpriteClip(MoveCategory.PHYSICAL)).toBe("physical");
    expect(moveCategoryToErSpriteClip(MoveCategory.SPECIAL)).toBe("special");
    expect(moveCategoryToErSpriteClip(MoveCategory.STATUS)).toBe("status");
  });

  it("Pokemon.playActionAnim plays matching clip, returns to idle on complete, and guards stale tokens", async () => {
    const { globalScene: prevScene, initGlobalScene } = await import("#app/global-scene");
    const { Pokemon } = await import("#field/pokemon");

    const mgr = makeFakeAnimManager();
    const baseKey = "er__iron_exo";
    const frames = makeFrames(baseKey, 8);
    const customData = {
      animation: {
        frameRate: 10,
        clips: {
          idle: { start: 0, end: 1 },
          physical: { start: 2, end: 3 },
          special: { start: 4, end: 5 },
          status: { start: 6, end: 7 },
          [`move:${MoveId.HYPER_BEAM}`]: { start: 4, end: 5 },
        },
      },
    };
    registerErSpriteAnims(mgr as unknown as Phaser.Animations.AnimationManager, baseKey, frames, customData);

    initGlobalScene({
      moveAnimations: true,
      anims: mgr,
    } as any);

    const listeners: Array<(anim?: { key: string }) => void> = [];
    const sprite = {
      active: true,
      play: vi.fn(),
      once: vi.fn((_ev: string, cb: (anim?: { key: string }) => void) => {
        listeners.push(cb);
      }),
    };
    const tintSprite = { active: true, play: vi.fn() };
    const playAnimSpy = vi.fn();

    const fakeMon = {
      active: true,
      erActionAnimToken: 0,
      isOnField: () => true,
      getSprite: () => sprite,
      getTintSprite: () => tintSprite,
      getBattleSpriteKey: () => baseKey,
      tryPlaySprite: Pokemon.prototype.tryPlaySprite,
      playAnim() {
        this.erActionAnimToken++;
        playAnimSpy();
      },
    };

    // 1. Special move triggers __special
    expect(Pokemon.prototype.playActionAnim.call(fakeMon, MoveCategory.SPECIAL, MoveId.THUNDERBOLT)).toBe(true);
    expect(sprite.play).toHaveBeenLastCalledWith(`${baseKey}__special`);
    expect(tintSprite.play).toHaveBeenLastCalledWith(`${baseKey}__special`);

    // Completing __special returns smoothly to idle via playAnim()
    listeners.pop()!({ key: `${baseKey}__special` });
    expect(playAnimSpy).toHaveBeenCalledTimes(1);

    // 2. Per-move override wins over category clip
    expect(Pokemon.prototype.playActionAnim.call(fakeMon, MoveCategory.SPECIAL, MoveId.HYPER_BEAM)).toBe(true);
    expect(sprite.play).toHaveBeenLastCalledWith(`${baseKey}__move:${MoveId.HYPER_BEAM}`);
    const firstComplete = listeners.pop()!;

    // 3. Multi-hit / superseding physical move invalidates previous completion listener
    expect(Pokemon.prototype.playActionAnim.call(fakeMon, MoveCategory.PHYSICAL, MoveId.TACKLE)).toBe(true);
    expect(sprite.play).toHaveBeenLastCalledWith(`${baseKey}__physical`);
    firstComplete({ key: `${baseKey}__move:${MoveId.HYPER_BEAM}` });
    expect(playAnimSpy).toHaveBeenCalledTimes(1); // stale callback ignored!

    // Active physical clip completing returns to idle
    listeners.pop()!({ key: `${baseKey}__physical` });
    expect(playAnimSpy).toHaveBeenCalledTimes(2);

    // 4. Disabled Move Animations -> strict no-op
    initGlobalScene({ moveAnimations: false, anims: mgr } as any);
    expect(Pokemon.prototype.playActionAnim.call(fakeMon, MoveCategory.STATUS, MoveId.SWORDS_DANCE)).toBe(false);
    initGlobalScene(prevScene);
  });
});
