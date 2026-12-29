// Composes a Simutrans building (one object of a .dat file) into one sprite of its
// first view, at the pak's native resolution: every tile and height layer the
// object lists is placed on the isometric grid, the front tile's lowest vertex at
// the bottom centre of the canvas.
import { type Img, blank } from "./image";

/** Simutrans' transparency key. */
const KEY = [231, 255, 255];

export interface SimutransObject {
  /** Tiles per side (only square buildings are imported). */
  dims: number;
  /** Image references by tile and layer: file (without .png), row and column. */
  images: { x: number; y: number; h: number; file: string; row: number; col: number }[];
}

/**
 * Reads the object called `name` from a .dat file: phase 0, season 0, the given
 * rotation (0 by default). Throws when the object has no images for it.
 */
export function parseDat(text: string, name: string, rotation = 0): SimutransObject {
  for (const block of text.split(/^-{2,}.*$/m)) {
    const field = (key: string) => new RegExp(`^${key}\\s*=\\s*(.+?)\\s*$`, "im").exec(block)?.[1];
    if (field("name") !== name) continue;
    const dims = (field("dims") ?? "1,1").split(",").map(Number);
    if (dims[0] !== dims[1]) throw new Error(`${name}: not square (${dims.join(",")})`);
    const images: SimutransObject["images"] = [];
    const re = new RegExp(
      `^backimage\\[${rotation}\\]\\[(\\d+)\\]\\[(\\d+)\\]\\[(\\d+)\\]\\[0\\](?:\\[0\\])?\\s*=\\s*([^\\s.]+)\\.(\\d+)\\.(\\d+)`,
      "gim",
    );
    for (const m of block.matchAll(re))
      images.push({
        x: +m[1]!,
        y: +m[2]!,
        h: +m[3]!,
        file: m[4]!,
        row: +m[5]!,
        col: +m[6]!,
      });
    if (images.length === 0) throw new Error(`${name}: no images for rotation ${rotation}`);
    return { dims: dims[0]!, images };
  }
  throw new Error(`no object named ${name}`);
}

/**
 * Draws the object's images on a canvas `dims × raster` wide whose bottom rows
 * hold the footprint diamond. `load` returns an image file with its key cleared.
 */
export function composeObject(
  object: SimutransObject,
  load: (file: string) => Img,
  raster = 128,
): Img {
  const n = object.dims;
  const layers = Math.max(...object.images.map((i) => i.h)) + 1;
  const width = n * raster;
  const height = n * (raster / 2) + raster / 2 + layers * raster;
  const out = blank(width, height);
  // Back tiles first, lower layers first, so nearer pixels overwrite farther ones.
  const order = [...object.images].sort((a, b) => a.x + a.y - (b.x + b.y) || a.h - b.h);
  for (const { x, y, h, file, row, col } of order) {
    const sheet = load(file);
    const left = (n - 1) * (raster / 2) + (x - y) * (raster / 2);
    const bottom = height - (2 * n - 2 - x - y) * (raster / 4);
    const top = bottom - raster - h * raster;
    for (let sy = 0; sy < raster; sy++)
      for (let sx = 0; sx < raster; sx++) {
        const px = col * raster + sx;
        const py = row * raster + sy;
        if (px >= sheet.width || py >= sheet.height) continue;
        const i = (py * sheet.width + px) * 4;
        if (sheet.data[i + 3] === 0) continue;
        const tx = left + sx;
        const ty = top + sy;
        if (tx < 0 || ty < 0 || tx >= width || ty >= height) continue;
        out.data.set(sheet.data.subarray(i, i + 4), (ty * width + tx) * 4);
      }
  }
  return out;
}

/** Clears the transparency key, and the white rule some sheets draw along their first row. */
export function clearSimutransKey(img: Img): Img {
  const data = img.data.slice();
  for (let i = 0; i < data.length; i += 4) {
    const key = data[i] === KEY[0] && data[i + 1] === KEY[1] && data[i + 2] === KEY[2];
    const rule = i < img.width * 4 && data[i] === 255 && data[i + 1] === 255 && data[i + 2] === 255;
    if (key || rule) data.fill(0, i, i + 4);
  }
  return clearDitherShadow({ ...img, data });
}

/**
 * Clears pak128's drop shadows (04.4): a checkerboard of pure black pixels on
 * the ground beside a building, which over CommitCity's ground reads as a black
 * grid. A pure black pixel with no pure black pixel beside it is shadow; black
 * drawn as part of a building comes in runs.
 */
export function clearDitherShadow(img: Img): Img {
  const { width, height } = img;
  const src = img.data;
  const data = src.slice();
  const black = (x: number, y: number) => {
    if (x < 0 || y < 0 || x >= width || y >= height) return false;
    const i = (y * width + x) * 4;
    return src[i + 3]! > 0 && src[i] === 0 && src[i + 1] === 0 && src[i + 2] === 0;
  };
  for (let y = 0; y < height; y++)
    for (let x = 0; x < width; x++)
      if (
        black(x, y) &&
        !black(x - 1, y) &&
        !black(x + 1, y) &&
        !black(x, y - 1) &&
        !black(x, y + 1)
      )
        data.fill(0, (y * width + x) * 4, (y * width + x) * 4 + 4);
  return { ...img, data };
}
