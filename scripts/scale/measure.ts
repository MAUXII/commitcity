// Measures a drawn sprite in metres: how wide its footprint is and how tall it
// stands, read from its opaque pixels with the shadows it lays on the ground
// left out (they are not part of the thing, and they push its box out to the
// lower right).
import { readFileSync } from "node:fs";
import { PNG } from "pngjs";
import { PX_PER_METRE_ALONG, PX_PER_METRE_UP } from "./world";

export type Rgb = readonly [number, number, number];

/**
 * The ground colours a shadow can be cast on: the grass, lawn and meadow of
 * scripts/art/terrain.ts (LAND), sand, the playground sand, the yard concrete
 * and the plaza stone. A shadow is one of these, darkened.
 */
const GROUNDS: readonly Rgb[] = [
  [104, 148, 50],
  [112, 160, 54],
  [108, 150, 52],
  [212, 196, 148],
  [214, 196, 140],
  [154, 152, 146],
  [196, 190, 176],
];

/**
 * True for a colour that is one of the grounds above darkened by 20 to 60 %,
 * channel by channel, within a couple of levels: what the art scripts paint as
 * a shadow (`mul(ground, 0.62)`, YARD_SHADOW, the tree shades in
 * scripts/import/nature.ts). Dark paint of another hue is not caught.
 */
export function isShadow(c: Rgb): boolean {
  for (const g of GROUNDS) {
    const k = (c[0] * g[0] + c[1] * g[1] + c[2] * g[2]) / (g[0] ** 2 + g[1] ** 2 + g[2] ** 2);
    if (k < 0.4 || k > 0.8) continue;
    if (Math.max(...c.map((v, i) => Math.abs(v - g[i]! * k))) <= 3) return true;
  }
  return false;
}

export type Box = { x0: number; y0: number; x1: number; y1: number };

export type Sprite = { width: number; height: number; data: Uint8Array | Buffer };

export function readSprite(path: string): Sprite {
  const png = PNG.sync.read(readFileSync(path));
  return { width: png.width, height: png.height, data: png.data };
}

/** The box round the sprite's opaque pixels that are not shadow, or null if there are none. */
export function solidBox(s: Sprite): Box | null {
  let x0 = Infinity;
  let y0 = Infinity;
  let x1 = -1;
  let y1 = -1;
  for (let y = 0; y < s.height; y++)
    for (let x = 0; x < s.width; x++) {
      const i = (y * s.width + x) * 4;
      if (!s.data[i + 3]) continue;
      if (isShadow([s.data[i]!, s.data[i + 1]!, s.data[i + 2]!])) continue;
      x0 = Math.min(x0, x);
      x1 = Math.max(x1, x);
      y0 = Math.min(y0, y);
      y1 = Math.max(y1, y);
    }
  return x1 < 0 ? null : { x0, y0, x1: x1 + 1, y1: y1 + 1 };
}

/**
 * A thing's size in metres, read as a box standing square to the map grid:
 * `span` is its length plus its width (which the view cannot tell apart: the
 * box is that wide on screen whichever way it is turned), `height` how tall it
 * stands above its ground diamond. `density` is sprite pixels per world pixel.
 */
export type Measure = { span: number; height: number; px: { w: number; h: number } };

export function measure(s: Sprite, density: number): Measure | null {
  const box = solidBox(s);
  if (!box) return null;
  const w = box.x1 - box.x0;
  const h = box.y1 - box.y0;
  const along = (PX_PER_METRE_ALONG * density) / 2;
  const up = (PX_PER_METRE_UP * density) / 2;
  return { span: w / along, height: Math.max(0, h - w / 2) / up, px: { w, h } };
}

/**
 * A thing seen along a map diagonal (a car turning a corner): on screen it is
 * as wide as its side across the view × √2 and its ground as tall as its side
 * along the view × √2 / 2.
 */
export function measureDiagonal(s: Sprite, density: number): Measure | null {
  const box = solidBox(s);
  if (!box) return null;
  const w = box.x1 - box.x0;
  const h = box.y1 - box.y0;
  const along = (PX_PER_METRE_ALONG * density) / 2;
  return { span: w / along / Math.SQRT2, height: 0, px: { w, h } };
}
