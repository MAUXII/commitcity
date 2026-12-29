import type { RgbaImage } from "./validate";

// Night lights (ART_DIRECTION.md §11 proposes a lights overlay drawn by the
// artist). Until buildings come with one, their windows are found in the art:
// small, dark, bluish panes, each a little island of glass between brighter
// walls. Roofs in slate are also dark and bluish, but they come in large
// pieces, so the size of each island tells them apart.

/** One window pane: the indices (y × width + x) of its pixels. */
export type Pane = number[];

/** The largest pane, in sprite pixels and in its box's width and height. */
const MAX_PANE = 40;
const MAX_WIDTH = 6;
const MAX_HEIGHT = 10;

function isGlass(data: RgbaImage["data"], i: number): boolean {
  const r = data[i]!;
  const g = data[i + 1]!;
  const b = data[i + 2]!;
  if (data[i + 3]! < 255) return false;
  const lum = 0.3 * r + 0.59 * g + 0.11 * b;
  return lum < 120 && b >= r + 6 && b >= g - 4;
}

/** The window panes of a building sprite, top to bottom, left to right. */
export function findPanes(image: RgbaImage): Pane[] {
  const { width, height, data } = image;
  const seen = new Uint8Array(width * height);
  const panes: Pane[] = [];
  for (let start = 0; start < width * height; start++) {
    if (seen[start] || !isGlass(data, start * 4)) continue;
    const pane: Pane = [];
    const queue = [start];
    seen[start] = 1;
    let x0 = width;
    let x1 = 0;
    let y0 = height;
    let y1 = 0;
    while (queue.length) {
      const p = queue.pop()!;
      pane.push(p);
      const x = p % width;
      const y = (p - x) / width;
      x0 = Math.min(x0, x);
      x1 = Math.max(x1, x);
      y0 = Math.min(y0, y);
      y1 = Math.max(y1, y);
      for (const [nx, ny] of [
        [x + 1, y],
        [x - 1, y],
        [x, y + 1],
        [x, y - 1],
      ] as const) {
        if (nx < 0 || ny < 0 || nx >= width || ny >= height) continue;
        const n = ny * width + nx;
        if (seen[n] || !isGlass(data, n * 4)) continue;
        seen[n] = 1;
        queue.push(n);
      }
    }
    const w = x1 - x0 + 1;
    const h = y1 - y0 + 1;
    // A window sits in a wall: nothing see-through beside it (the edge of the
    // sprite, a gap between leaves), and not among greenery, whose shade can
    // be as dark and blue as glass.
    const inPane = new Set(pane);
    let border = 0;
    let green = 0;
    let open = false;
    for (const p of pane) {
      const x = p % width;
      const y = (p - x) / width;
      for (const [nx, ny] of [
        [x + 1, y],
        [x - 1, y],
        [x, y + 1],
        [x, y - 1],
      ] as const) {
        const n = ny * width + nx;
        if (nx < 0 || ny < 0 || nx >= width || ny >= height || data[n * 4 + 3]! < 255) {
          open = true;
          continue;
        }
        if (inPane.has(n)) continue;
        border++;
        const r = data[n * 4]!;
        const g = data[n * 4 + 1]!;
        const b = data[n * 4 + 2]!;
        if (g > r + 8 && g > b + 8) green++;
      }
    }
    if (open || green > border * 0.3) continue;
    // A pane is a small upright block (a parallelogram on a slanted wall);
    // scattered shade on the ground of a lot is ragged or lies flat.
    if (h < 3 || h < w - 1 || pane.length < Math.max(4, w * h * 0.5)) continue;
    if (pane.length >= 2 && pane.length <= MAX_PANE && w <= MAX_WIDTH && h >= 2 && h <= MAX_HEIGHT)
      panes.push(pane.sort((a, b) => a - b));
  }
  return panes;
}
