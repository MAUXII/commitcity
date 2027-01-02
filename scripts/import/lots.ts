// Larger lots built from imported high-detail buildings (density 2): one building
// on a 3 × 3 lot, or four on a 4 × 4 block. The ground between them continues the
// paving or lawn the buildings already stand on: its colour is sampled from the
// front corner of the first building's own lot, with a fine joint pattern for
// paving and speckles for grass, so the seams do not show.
import { hash53 } from "../../src/core/random";
import { type Img, blank } from "./image";

type RGB = [number, number, number];

const noise = (...parts: (string | number)[]) => hash53(parts.join(":")) / 2 ** 53;

/** Median colour of the lot pixels around the bottom vertex of a sprite's footprint. */
export function lotColour(img: Img): RGB {
  const px: RGB[] = [];
  for (let y = img.height - 10; y < img.height - 2; y++)
    for (let x = img.width / 2 - 12; x < img.width / 2 + 12; x++) {
      const i = (y * img.width + x) * 4;
      if (img.data[i + 3]) px.push([img.data[i]!, img.data[i + 1]!, img.data[i + 2]!]);
    }
  if (px.length === 0) return [128, 128, 128];
  const med = (k: 0 | 1 | 2) => px.map((p) => p[k]).sort((a, b) => a - b)[px.length >> 1]!;
  return [med(0), med(1), med(2)];
}

const isGreen = ([r, g, b]: RGB) => g > r + 8 && g > b + 8;

/**
 * A full footprint diamond of `tiles` tiles at density 2, in `colour`: paving
 * with joints along both grid axes, or grass when the colour is green.
 */
export function lotGround(tiles: number, colour: RGB, seed: string): Img {
  const width = tiles * 64;
  const height = tiles * 32;
  const out = blank(width, height);
  const grass = isGreen(colour);
  for (let y = 0; y < height; y++)
    for (let x = 0; x < width; x++) {
      // Inside the diamond: |x − w/2| / (w/2) + |y − h/2| / (h/2) ≤ 1.
      const dx = Math.abs(x + 0.5 - width / 2) / (width / 2);
      const dy = Math.abs(y + 0.5 - height / 2) / (height / 2);
      if (dx + dy > 1) continue;
      // Grid coordinates along the two axes, in sprite pixels of one tile side (32).
      const u = (x - width / 2) / 2 + y;
      const v = -(x - width / 2) / 2 + y;
      let f = 1 + (noise(seed, x, y) - 0.5) * (grass ? 0.22 : 0.1);
      if (!grass && (Math.floor(u) % 8 === 0 || Math.floor(v) % 8 === 0)) f *= 0.88;
      if (grass && noise(seed, "tuft", x, y) < 0.06) f *= 1.18;
      const c = colour.map((k) => Math.max(0, Math.min(255, Math.round(k * f))));
      out.data.set([c[0]!, c[1]!, c[2]!, 255], (y * width + x) * 4);
    }
  return out;
}

/**
 * Draws `sprite` (a footprint of `size` tiles, diamond on its bottom rows) onto
 * `canvas` (a footprint of `tiles`) with its footprint's back corner `a` tiles
 * along the lower-right axis and `b` along the lower-left axis from the canvas's.
 * Both are density 2. Pixels outside the canvas are dropped.
 */
export function place(canvas: Img, tiles: number, sprite: Img, size: number, a: number, b: number) {
  // Back vertices meet, then one tile along u is (+32, +16) and along v (−32, +16).
  const left = tiles * 32 + (a - b) * 32 - size * 32;
  const top = canvas.height - tiles * 32 + (a + b) * 16 - (sprite.height - size * 32);
  for (let y = 0; y < sprite.height; y++)
    for (let x = 0; x < sprite.width; x++) {
      const i = (y * sprite.width + x) * 4;
      if (!sprite.data[i + 3]) continue;
      const tx = left + x;
      const ty = top + y;
      if (tx < 0 || ty < 0 || tx >= canvas.width || ty >= canvas.height) continue;
      canvas.data.set(sprite.data.subarray(i, i + 4), (ty * canvas.width + tx) * 4);
    }
}

/** A blank canvas `tiles` wide at density 2, tall enough for `above` sprite pixels over the diamond. */
export function lotCanvas(tiles: number, above: number): Img {
  return blank(tiles * 64, tiles * 32 + above);
}
