// The fusion palette copies each sprite frame to the corner of its own canvas, so the colours must be read back
// from (0, 0) - reading at the frame's sheet position gave wrong colours for any frame not at the sheet corner.

import type { BattleScene } from "#app/battle-scene";
import { initGlobalScene } from "#app/global-scene";
import { Pokemon } from "#field/pokemon";
import Phaser from "phaser";
import { afterEach, describe, expect, it, vi } from "vitest";

/** A canvas that only holds pixels in the area drawImage wrote to: its top-left `w` x `h`. */
function fakeCanvas() {
  let drawn = { w: 0, h: 0 };
  const context = {
    drawImage: (...args: number[]) => {
      drawn = { w: args[7], h: args[8] };
    },
    getImageData: (x: number, y: number, w: number, h: number) => {
      const data = new Uint8ClampedArray(w * h * 4);
      for (let py = 0; py < h; py++) {
        for (let px = 0; px < w; px++) {
          if (x + px < drawn.w && y + py < drawn.h) {
            data.set([10, 20, 30, 255], (py * w + px) * 4);
          }
        }
      }
      return { data };
    },
  };
  return { width: 0, height: 0, getContext: () => context, remove: () => {} };
}

function runFusionPalette(createCanvas: () => unknown, cutX: number, name: string): number[][] | undefined {
  const frame = { cutX, cutY: 0, width: 2, height: 2 };
  const texture = { key: name, firstFrame: "f", frames: { f: frame }, getSourceImage: () => ({}) };
  initGlobalScene({
    textures: { get: () => texture },
    executeWithSeedOffset: (run: () => void) => run(),
  } as unknown as BattleScene);
  Phaser.Math.RND = new Phaser.Math.RandomDataGenerator(["palette"]);
  vi.spyOn(document, "createElement").mockImplementation(createCanvas as typeof document.createElement);
  const sprite = { pipelineData: {} as Record<string, number[][]> };
  const form = { formIndex: 0, getSpriteKey: () => `pkmn__${name}` };
  Pokemon.prototype.updateFusionPalette.call({
    getFusionSpeciesForm: () => form,
    getSpeciesForm: () => form,
    getGender: () => 0,
    getFusionGender: () => 0,
    getSprite: () => sprite,
    getTintSprite: () => null,
    summonData: {},
    shiny: false,
    fusionShiny: false,
  } as unknown as Pokemon);
  return sprite.pipelineData.spriteColors;
}

describe("updateFusionPalette pixel read", () => {
  afterEach(() => {
    vi.restoreAllMocks();
  });

  it("collects the colours of a frame that does not sit at the sheet corner", () => {
    expect(runFusionPalette(fakeCanvas, 40, "offset-frame")).toContainEqual([10, 20, 30, 255]);
  });
});
