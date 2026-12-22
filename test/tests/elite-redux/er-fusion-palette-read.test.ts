// The fusion palette copies each sprite frame to the corner of its own canvas, so the colours must be read back
// from (0, 0) - reading at the frame's sheet position gave wrong colours for any frame not at the sheet corner.
import { readFramePixels } from "#field/pokemon";
import { describe, expect, it } from "vitest";

describe("readFramePixels", () => {
  it("returns the pixels of a frame that does not sit at the sheet corner", () => {
    // A canvas that only holds pixels where drawImage wrote: its top-left `w` x `h`.
    let drawn = { w: 0, h: 0 };
    const context = {
      drawImage: (...args: number[]) => {
        drawn = { w: args[7], h: args[8] };
      },
      getImageData: (x: number, y: number) => ({
        data: new Uint8ClampedArray(x < drawn.w && y < drawn.h ? [10, 20, 30, 255] : [0, 0, 0, 0]),
      }),
    } as unknown as CanvasRenderingContext2D;

    const pixels = readFramePixels(context, {} as HTMLCanvasElement, { cutX: 40, cutY: 0, width: 1, height: 1 });

    expect([...pixels]).toEqual([10, 20, 30, 255]);
  });
});
