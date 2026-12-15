// Image operations for importing third-party sprites (scripts/import/README.md).
// Deterministic: the same source PNG always gives the same output.
import { PNG } from "pngjs";
import { diamondTop } from "../../src/core/assets";

export interface Img {
  width: number;
  height: number;
  data: Uint8Array;
}

export function readPng(buffer: Buffer): Img {
  const png = PNG.sync.read(buffer);
  return { width: png.width, height: png.height, data: new Uint8Array(png.data) };
}

export function writePng(img: Img): Buffer {
  const png = new PNG({ width: img.width, height: img.height });
  png.data = Buffer.from(img.data);
  return PNG.sync.write(png);
}

export function blank(width: number, height: number): Img {
  return { width, height, data: new Uint8Array(width * height * 4) };
}

export function crop(img: Img, x0: number, y0: number, width: number, height: number): Img {
  const out = blank(width, height);
  for (let y = 0; y < height; y++)
    for (let x = 0; x < width; x++) {
      const sx = x + x0;
      const sy = y + y0;
      if (sx < 0 || sy < 0 || sx >= img.width || sy >= img.height) continue;
      out.data.set(
        img.data.subarray((sy * img.width + sx) * 4, (sy * img.width + sx) * 4 + 4),
        (y * width + x) * 4,
      );
    }
  return out;
}

/** Bounding box of opaque pixels, or null when the image is empty. */
export function bbox(img: Img) {
  let x0 = img.width;
  let y0 = img.height;
  let x1 = -1;
  let y1 = -1;
  for (let y = 0; y < img.height; y++)
    for (let x = 0; x < img.width; x++)
      if (img.data[(y * img.width + x) * 4 + 3]! > 0) {
        x0 = Math.min(x0, x);
        y0 = Math.min(y0, y);
        x1 = Math.max(x1, x);
        y1 = Math.max(y1, y);
      }
  return x1 < 0 ? null : { x0, y0, x1: x1 + 1, y1: y1 + 1 };
}

export function trim(img: Img): Img {
  const b = bbox(img);
  return b ? crop(img, b.x0, b.y0, b.x1 - b.x0, b.y1 - b.y0) : img;
}

/** Makes `key` transparent where it touches the image border (sheet background). */
export function floodKey(img: Img, key: [number, number, number]): Img {
  const out = { ...img, data: img.data.slice() };
  const { width, height, data } = out;
  const isKey = (i: number) =>
    data[i * 4 + 3] === 0 ||
    (data[i * 4] === key[0] && data[i * 4 + 1] === key[1] && data[i * 4 + 2] === key[2]);
  const seen = new Uint8Array(width * height);
  const stack: number[] = [];
  for (let x = 0; x < width; x++) stack.push(x, (height - 1) * width + x);
  for (let y = 0; y < height; y++) stack.push(y * width, y * width + width - 1);
  while (stack.length) {
    const i = stack.pop()!;
    if (seen[i] || !isKey(i)) continue;
    seen[i] = 1;
    data[i * 4 + 3] = 0;
    const x = i % width;
    const y = (i - x) / width;
    if (x > 0) stack.push(i - 1);
    if (x < width - 1) stack.push(i + 1);
    if (y > 0) stack.push(i - width);
    if (y < height - 1) stack.push(i + width);
  }
  return out;
}

/** Makes every pixel of `key` transparent (a keyed background colour). */
export function clearKey(img: Img, key: [number, number, number]): Img {
  const data = img.data.slice();
  for (let i = 0; i < data.length; i += 4)
    if (data[i] === key[0] && data[i + 1] === key[1] && data[i + 2] === key[2]) data[i + 3] = 0;
  return { ...img, data };
}

/** Keeps only the 8-connected opaque region that is largest; drops stray bits of neighbours. */
export function largestRegion(img: Img, minShare = 0.02): Img {
  const { width, height, data } = img;
  const label = new Int32Array(width * height).fill(-1);
  const sizes: number[] = [];
  for (let start = 0; start < width * height; start++) {
    if (label[start] !== -1 || data[start * 4 + 3] === 0) continue;
    const id = sizes.length;
    let size = 0;
    const stack = [start];
    label[start] = id;
    while (stack.length) {
      const i = stack.pop()!;
      size++;
      const x = i % width;
      const y = (i - x) / width;
      for (let dy = -1; dy <= 1; dy++)
        for (let dx = -1; dx <= 1; dx++) {
          const nx = x + dx;
          const ny = y + dy;
          if (nx < 0 || ny < 0 || nx >= width || ny >= height) continue;
          const j = ny * width + nx;
          if (label[j] === -1 && data[j * 4 + 3] !== 0) {
            label[j] = id;
            stack.push(j);
          }
        }
    }
    sizes.push(size);
  }
  if (sizes.length <= 1) return img;
  const total = sizes.reduce((a, b) => a + b, 0);
  const keep = new Set(sizes.flatMap((s, id) => (s >= total * minShare ? [id] : [])));
  const out = data.slice();
  for (let i = 0; i < width * height; i++) if (!keep.has(label[i]!)) out[i * 4 + 3] = 0;
  return { ...img, data: out };
}

export function flipX(img: Img): Img {
  const out = blank(img.width, img.height);
  for (let y = 0; y < img.height; y++)
    for (let x = 0; x < img.width; x++)
      out.data.set(
        img.data.subarray((y * img.width + x) * 4, (y * img.width + x) * 4 + 4),
        (y * img.width + (img.width - 1 - x)) * 4,
      );
  return out;
}

// ---------- colour ----------

type Lab = [number, number, number];

function srgbToLinear(c: number) {
  const v = c / 255;
  return v <= 0.04045 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4;
}

/** OKLab, so "nearest palette colour" matches what the eye sees. */
export function oklab(r: number, g: number, b: number): Lab {
  const lr = srgbToLinear(r);
  const lg = srgbToLinear(g);
  const lb = srgbToLinear(b);
  const l = Math.cbrt(0.4122214708 * lr + 0.5363325363 * lg + 0.0514459929 * lb);
  const m = Math.cbrt(0.2119034982 * lr + 0.6806995451 * lg + 0.1073969566 * lb);
  const s = Math.cbrt(0.0883024619 * lr + 0.2817188376 * lg + 0.6299787005 * lb);
  return [
    0.2104542553 * l + 0.793617785 * m - 0.0040720468 * s,
    1.9779984951 * l - 2.428592205 * m + 0.4505937099 * s,
    0.0259040371 * l + 0.7827717662 * m - 0.808675766 * s,
  ];
}

export class Palette {
  private readonly labs: Lab[];
  private readonly cache = new Map<number, number>();

  constructor(readonly colors: readonly number[]) {
    this.labs = colors.map((c) => oklab((c >> 16) & 255, (c >> 8) & 255, c & 255));
  }

  /** Nearest palette colour in OKLab; hue errors cost more, so greys stay grey. */
  nearest(r: number, g: number, b: number): number {
    const key = (r << 16) | (g << 8) | b;
    const hit = this.cache.get(key);
    if (hit !== undefined) return hit;
    const [L, A, B] = oklab(r, g, b);
    let best = 0;
    let bestD = Infinity;
    this.labs.forEach(([l, a, bb], i) => {
      const d = (L - l) ** 2 + 3 * ((A - a) ** 2 + (B - bb) ** 2);
      if (d < bestD) {
        bestD = d;
        best = i;
      }
    });
    const color = this.colors[best]!;
    this.cache.set(key, color);
    return color;
  }
}

export interface Adjust {
  /** Multiplies saturation (1 = unchanged). */
  saturation?: number;
  /** Multiplies brightness (1 = unchanged). */
  brightness?: number;
}

function adjust(r: number, g: number, b: number, { saturation = 1, brightness = 1 }: Adjust) {
  const grey = 0.299 * r + 0.587 * g + 0.114 * b;
  const f = (c: number) =>
    Math.max(0, Math.min(255, Math.round((grey + (c - grey) * saturation) * brightness)));
  return [f(r), f(g), f(b)] as const;
}

/** Hard alpha (threshold 128) and every opaque pixel mapped to the palette. */
export function toPalette(img: Img, palette: Palette, tweak: Adjust = {}): Img {
  const data = img.data.slice();
  for (let i = 0; i < data.length; i += 4) {
    if (data[i + 3]! < 128) {
      data.set([0, 0, 0, 0], i);
      continue;
    }
    const [r, g, b] = adjust(data[i]!, data[i + 1]!, data[i + 2]!, tweak);
    const c = palette.nearest(r, g, b);
    data.set([(c >> 16) & 255, (c >> 8) & 255, c & 255, 255], i);
  }
  return { ...img, data };
}

// ---------- fitting to the CommitCity grid ----------

/**
 * Places a trimmed building sprite on a CommitCity canvas (ART_DIRECTION §4.2):
 * width `footprint × 32`, centred, lowest pixel on the bottom row, height
 * `footprint × 16 + a multiple of 4`. Wider sources (outlines drawn outside the
 * diamond) lose the same number of columns on both sides; pixels that would
 * fall below the footprint's lower edges (beyond the 2 px overhang) are cut.
 */
export function fitToFootprint(sprite: Img, footprint: number, { flat = false } = {}): Img {
  const width = footprint * 32;
  const diamond = footprint * 16;
  const minHeight = flat ? diamond : diamond + 4;
  const height = diamond + Math.ceil((Math.max(sprite.height, minHeight) - diamond) / 4) * 4;
  const out = blank(width, height);
  const dx = Math.floor((width - sprite.width) / 2);
  const dy = height - sprite.height;
  for (let y = 0; y < sprite.height; y++)
    for (let x = 0; x < sprite.width; x++) {
      const tx = x + dx;
      const ty = y + dy;
      if (tx < 0 || tx >= width || ty < 0) continue;
      if (ty > height - 1 - diamondTop(tx, width) + 2) continue;
      const i = (y * sprite.width + x) * 4;
      if (sprite.data[i + 3] === 0) continue;
      out.data.set(sprite.data.subarray(i, i + 4), (ty * width + tx) * 4);
    }
  return out;
}

/** Copies the 32 × 16 top face of an isometric block tile, filled to the full diamond. */
export function topFace(block: Img, top = 0): Img {
  const out = blank(32, 16);
  for (let y = 0; y < 16; y++)
    for (let x = 0; x < 32; x++) {
      const d = diamondTop(x, 32);
      if (y < d || y >= 16 - d) continue;
      const sx = Math.min(block.width - 1, x);
      // Clamp into the source's own top face so its outline rows are not copied.
      const sy = Math.max(top + d + 1, Math.min(top + 15 - d - 1, top + y));
      out.data.set(
        block.data.subarray((sy * block.width + sx) * 4, (sy * block.width + sx) * 4 + 4),
        (y * 32 + x) * 4,
      );
      out.data[(y * 32 + x) * 4 + 3] = 255;
    }
  return out;
}

/**
 * Recolours the light base slab some sheets draw under each building, so it reads
 * as CommitCity sidewalk instead of a white tray: within `rows` of each column's
 * lowest pixel, `from[i]` becomes `to[i]`.
 */
export function repaintBase(img: Img, from: number[], to: number[], rows = 4): Img {
  const data = img.data.slice();
  for (let x = 0; x < img.width; x++) {
    let bottom = -1;
    for (let y = img.height - 1; y >= 0; y--)
      if (img.data[(y * img.width + x) * 4 + 3]) {
        bottom = y;
        break;
      }
    for (let y = Math.max(0, bottom - rows); y <= bottom && bottom >= 0; y++) {
      const i = (y * img.width + x) * 4;
      const rgb = (data[i]! << 16) | (data[i + 1]! << 8) | data[i + 2]!;
      const k = from.indexOf(rgb);
      if (data[i + 3] && k >= 0)
        data.set([(to[k]! >> 16) & 255, (to[k]! >> 8) & 255, to[k]! & 255], i);
    }
  }
  return { ...img, data };
}

/**
 * Halves a sprite drawn at twice our scale: each 2 × 2 block becomes the
 * alpha-weighted average of its opaque pixels, kept only if at least two of the
 * four are opaque (hard alpha, no fringe from the transparent background).
 */
export function half(img: Img): Img {
  const out = blank(Math.floor(img.width / 2), Math.floor(img.height / 2));
  for (let y = 0; y < out.height; y++)
    for (let x = 0; x < out.width; x++) {
      let r = 0;
      let g = 0;
      let b = 0;
      let n = 0;
      for (let dy = 0; dy < 2; dy++)
        for (let dx = 0; dx < 2; dx++) {
          const i = ((y * 2 + dy) * img.width + x * 2 + dx) * 4;
          if (img.data[i + 3]! < 128) continue;
          r += img.data[i]!;
          g += img.data[i + 1]!;
          b += img.data[i + 2]!;
          n++;
        }
      if (n < 2) continue;
      out.data.set(
        [Math.round(r / n), Math.round(g / n), Math.round(b / n), 255],
        (y * out.width + x) * 4,
      );
    }
  return out;
}

/**
 * A full 32 × 16 ground diamond from a tile whose edge pixels were lost to
 * scaling: every diamond pixel takes the nearest opaque pixel of `tile`.
 */
export function fillDiamond(tile: Img): Img {
  const out = blank(32, 16);
  for (let y = 0; y < 16; y++)
    for (let x = 0; x < 32; x++) {
      const d = diamondTop(x, 32);
      if (y < d || y >= 16 - d) continue;
      let best = -1;
      let bestD = Infinity;
      for (let sy = Math.max(0, y - 4); sy <= Math.min(tile.height - 1, y + 4); sy++)
        for (let sx = Math.max(0, x - 8); sx <= Math.min(tile.width - 1, x + 8); sx++) {
          const i = (sy * tile.width + sx) * 4;
          if (!tile.data[i + 3]) continue;
          const dist = (sx - x) ** 2 + 4 * (sy - y) ** 2;
          if (dist < bestD) {
            bestD = dist;
            best = i;
          }
        }
      if (best < 0) continue;
      out.data.set(tile.data.subarray(best, best + 3), (y * 32 + x) * 4);
      out.data[(y * 32 + x) * 4 + 3] = 255;
    }
  return out;
}

/** Adds `rows` transparent rows under a sprite. */
export function padBottom(img: Img, rows: number): Img {
  const out = blank(img.width, img.height + rows);
  out.data.set(img.data);
  return out;
}

/** Colour adjustment without palette mapping, for high-detail sprites (hard alpha kept). */
export function grade(img: Img, tweak: Adjust): Img {
  const data = img.data.slice();
  for (let i = 0; i < data.length; i += 4) {
    if (data[i + 3]! < 128) {
      data.set([0, 0, 0, 0], i);
      continue;
    }
    const [r, g, b] = adjust(data[i]!, data[i + 1]!, data[i + 2]!, tweak);
    data.set([r, g, b, 255], i);
  }
  return { ...img, data };
}

/**
 * Fits a sprite that is already `footprint × 32 × density` wide with its
 * footprint diamond on the bottom rows: crops empty rows above to the height step
 * (§4.2, scaled by density) and clears pixels below the footprint's lower edges
 * beyond the overhang.
 */
export function fitDense(img: Img, footprint: number, density: number): Img {
  const width = footprint * 32 * density;
  if (img.width !== width) throw new Error(`fitDense: ${img.width} px wide, expected ${width}`);
  const diamond = footprint * 16 * density;
  const step = 4 * density;
  const box = bbox(img);
  if (!box) throw new Error("fitDense: empty sprite");
  const content = img.height - box.y0;
  const height = diamond + Math.ceil(Math.max(content - diamond, step) / step) * step;
  const out = crop(img, 0, img.height - height, width, height);
  for (let y = 0; y < height; y++)
    for (let x = 0; x < width; x++)
      if (y > height - 1 - diamondTop(x, width) + 2 * density)
        out.data.fill(0, (y * width + x) * 4, (y * width + x) * 4 + 4);
  return out;
}
