// =============================================================================
// Elite Redux — chroma-key opaque backgrounds out of ER-custom sprite atlases.
//
// A handful of ER-custom sprites (e.g. Noibat Redux) shipped without an alpha
// channel: the source PNG has a flat opaque background baked in, so the mon
// renders inside a coloured box on the field. The proper fix is re-exporting the
// art with transparency, but those assets live outside this repo, so we key the
// background out at load time instead.
//
// Approach (deliberately conservative — it must NEVER mangle a correctly-authored
// sprite or crash the loader):
//   1. Only runs for ER-custom atlas keys (those containing `er__`).
//   2. Samples each frame's four corners; if any is transparent the sprite has
//      proper alpha and only the leftover key-colour pockets are cleared (not on
//      the hue-shifted shiny tiers, see HUE_SHIFTED_TIER_KEY).
//   3. If the sampled corners agree on a single opaque colour, that colour is
//      treated as the background and every opaque pixel of exactly that colour
//      is made transparent. Corners further apart than a small tolerance → no-op
//      (we can't be confident there's a flat background, so we leave it alone).
//   4. The keyed pixels replace the image behind the SAME texture, so frames,
//      trim, customData and sprites already bound to it are unaffected.
// Everything is wrapped so any failure degrades to "sprite unchanged".
// =============================================================================

/** Per-channel tolerance for the sampled corners to count as one background colour. */
const BG_MATCH_TOLERANCE = 16;

/**
 * The ROM-export key colour. Sprites that already have alpha still carry opaque
 * pixels of exactly this colour in enclosed pockets (between legs, inside wings),
 * which show up as a pale green/pink patch on the field.
 */
const ER_KEY_RGB: readonly [number, number, number] = [152, 208, 160];

/**
 * Shiny tiers 2 and 3 are hue shifts of the art, which can turn a body colour into exactly the key colour
 * (Rattata Alolan, Zacian), so a pixel of that colour is not evidence of a pocket there.
 */
const HUE_SHIFTED_TIER_KEY = /_shiny[23]$/;

/** Make every opaque pixel of exactly the ER key colour transparent. Returns whether any changed. */
export function clearErKeyPixels(data: Uint8ClampedArray): boolean {
  let changed = false;
  for (let i = 0; i < data.length; i += 4) {
    if (data[i + 3] === 255 && data[i] === ER_KEY_RGB[0] && data[i + 1] === ER_KEY_RGB[1] && data[i + 2] === ER_KEY_RGB[2]) {
      data[i + 3] = 0;
      changed = true;
    }
  }
  return changed;
}

interface FrameRect {
  readonly x: number;
  readonly y: number;
  readonly w: number;
  readonly h: number;
}

/**
 * Chroma-key the flat opaque background out of an ER-custom sprite atlas, in
 * place (the texture object stays; only the pixels behind it change).
 * Safe to call on any key — it returns early for non-ER keys, already-transparent
 * sprites, ambiguous backgrounds, and any error.
 */
export function chromaKeyErSpriteTexture(scene: Phaser.Scene, key: string): void {
  try {
    if (!key.includes("er__") || !scene.textures.exists(key)) {
      return;
    }
    const tex = scene.textures.get(key);
    const src = tex.getSourceImage() as CanvasImageSource & { width?: number; height?: number };
    const width = typeof src.width === "number" ? src.width : 0;
    const height = typeof src.height === "number" ? src.height : 0;
    if (width <= 0 || height <= 0 || tex.source.length !== 1) {
      return;
    }

    const frames: FrameRect[] = tex
      .getFrameNames()
      .map(name => {
        const f = tex.frames[name];
        return { x: f.cutX, y: f.cutY, w: f.cutWidth, h: f.cutHeight };
      })
      .filter(f => f.w > 0 && f.h > 0);
    if (frames.length === 0) {
      return;
    }

    const canvas = document.createElement("canvas");
    canvas.width = width;
    canvas.height = height;
    const ctx = canvas.getContext("2d", { willReadFrequently: true });
    if (!ctx) {
      return;
    }
    ctx.drawImage(src, 0, 0);
    const imageData = ctx.getImageData(0, 0, width, height);
    const data = imageData.data;

    const pixelAt = (x: number, y: number): [number, number, number, number] => {
      const i = (y * width + x) * 4;
      return [data[i], data[i + 1], data[i + 2], data[i + 3]];
    };

    // Sample all four corners of each frame: art often touches one of them. Require unanimous, opaque agreement.
    let bg: [number, number, number] | null = null;
    let hasAlpha = false;
    const corners = frames.flatMap(f =>
      [f.x, f.x + f.w - 1].flatMap(x => [f.y, f.y + f.h - 1].map(y => pixelAt(x, y))),
    );
    for (const [r, g, b, a] of corners) {
      if (a < 255) {
        hasAlpha = true; // a transparent corner → proper alpha; only sweep the leftover key pockets.
        break;
      }
      if (bg === null) {
        bg = [r, g, b];
      } else if (Math.abs(bg[0] - r) > BG_MATCH_TOLERANCE || Math.abs(bg[1] - g) > BG_MATCH_TOLERANCE || Math.abs(bg[2] - b) > BG_MATCH_TOLERANCE) {
        return; // corners disagree → not a confident flat background.
      }
    }
    if (!hasAlpha && bg === null) {
      return;
    }

    let changed = hasAlpha && !HUE_SHIFTED_TIER_KEY.test(key) ? clearErKeyPixels(data) : false;
    for (let i = 0; !hasAlpha && bg !== null && i < data.length; i += 4) {
      if (data[i + 3] === 0) {
        continue;
      }
      if (data[i] === bg[0] && data[i + 1] === bg[1] && data[i + 2] === bg[2]) {
        data[i + 3] = 0;
        changed = true;
      }
    }
    if (!changed) {
      return;
    }
    ctx.putImageData(imageData, 0, 0);

    const source = tex.source[0];
    source.source = canvas;
    source.image = canvas;
    source.isCanvas = true;
    // Re-upload to the GPU; a headless or torn-down game has no renderer to upload to.
    if (source.renderer) {
      source.update();
    }
  } catch (err) {
    console.warn(`[er-chroma-key] skipped ${key}:`, err);
  }
}
