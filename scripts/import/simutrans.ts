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
 * Softens pak128's drop shadows (04.4): a checkerboard of pure black pixels,
 * which over CommitCity's ground reads as a black grid. Pure black in small
 * clusters (up to SHADOW_CLUSTER pixels) is shadow: on the drawing's own lot it
 * becomes a darker tone of the pixels round it; over open ground it is cleared.
 * Black drawn as part of a building comes in larger runs and stays.
 */
const SHADOW_CLUSTER = 12;
export function clearDitherShadow(img: Img): Img {
  const { width, height } = img;
  const src = img.data;
  const data = src.slice();
  const at = (x: number, y: number) => (y * width + x) * 4;
  const inside = (x: number, y: number) => x >= 0 && y >= 0 && x < width && y < height;
  const black = (x: number, y: number) => {
    if (!inside(x, y)) return false;
    const i = at(x, y);
    return src[i + 3]! > 0 && src[i] === 0 && src[i + 1] === 0 && src[i + 2] === 0;
  };
  const seen = new Uint8Array(width * height);
  for (let y = 0; y < height; y++)
    for (let x = 0; x < width; x++) {
      if (!black(x, y) || seen[y * width + x]) continue;
      const cluster: [number, number][] = [[x, y]];
      seen[y * width + x] = 1;
      for (let i = 0; i < cluster.length; i++) {
        const [cx, cy] = cluster[i]!;
        for (const [nx, ny] of [
          [cx + 1, cy],
          [cx - 1, cy],
          [cx, cy + 1],
          [cx, cy - 1],
        ] as const)
          if (black(nx, ny) && !seen[ny * width + nx]) {
            seen[ny * width + nx] = 1;
            cluster.push([nx, ny]);
          }
      }
      if (cluster.length > SHADOW_CLUSTER) continue;
      for (const [cx, cy] of cluster) {
        const sum = [0, 0, 0];
        let n = 0;
        for (let dy = -1; dy <= 1; dy++)
          for (let dx = -1; dx <= 1; dx++) {
            if ((!dx && !dy) || !inside(cx + dx, cy + dy) || black(cx + dx, cy + dy)) continue;
            const j = at(cx + dx, cy + dy);
            if (!src[j + 3]) continue;
            for (let k = 0; k < 3; k++) sum[k]! += src[j + k]!;
            n++;
          }
        const i = at(cx, cy);
        if (n >= 4) {
          for (let k = 0; k < 3; k++) data[i + k] = Math.floor((sum[k]! / n) * 0.78);
          data[i + 3] = 255;
        } else data.fill(0, i, i + 4);
      }
    }
  return { ...img, data };
}
