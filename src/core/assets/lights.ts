import type { RgbaImage } from "./validate";

// Night lights (ART_DIRECTION.md §11). A building may come with a lights
// overlay per view, `view-N.lights.png`: its windows painted in, one flat colour
// per window, so the city knows exactly which pixels light together
// (`overlayPanes`). The code-drawn buildings write theirs from the renderer,
// which knows its panes; imported ones have theirs traced with
// `pnpm trace-lights`. A building without one has its windows found in the art:
// small, dark panes (bluish glass, or near-black grey), each a little island
// of glass framed by clearly brighter wall. Roofs in slate are also dark, but
// they come in large pieces, so the size of each island tells them apart.
// Windows also repeat: a pane counts only when panes of the same size recur
// on the sprite and line up with it, floor above floor or along a wall.
// Shade on a lot, a car or a flower bed is a one-off and stays dark; so does a
// building whose windows can't be told apart with confidence.

/** One window pane: the indices (y × width + x) of its pixels. */
export type Pane = number[];

/**
 * The colour that marks window `i` (from 1) in a lights overlay: unique for
 * thousands of windows, and warm, so an overlay reads as lit windows when
 * opened in an editor.
 */
export function overlayColor(i: number): [number, number, number] {
  return [255, 128 + (i & 127), 40 + (i >> 7) * 8];
}

/**
 * The windows of a lights overlay: the pixels of each colour, in order of each
 * colour's first pixel (top to bottom, left to right).
 */
export function overlayPanes(overlay: RgbaImage): Pane[] {
  const { width, height, data } = overlay;
  const byColor = new Map<number, Pane>();
  for (let p = 0; p < width * height; p++) {
    if (data[p * 4 + 3] !== 255) continue;
    const key = (data[p * 4]! << 16) | (data[p * 4 + 1]! << 8) | data[p * 4 + 2]!;
    let pane = byColor.get(key);
    if (!pane) byColor.set(key, (pane = []));
    pane.push(p);
  }
  return [...byColor.values()];
}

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
  if (lum < 120 && b >= r + 6 && b >= g - 4) return true;
  return lum < 85 && Math.max(r, g, b) - Math.min(r, g, b) <= 20;
}

function lumAt(data: RgbaImage["data"], i: number): number {
  return 0.3 * data[i]! + 0.59 * data[i + 1]! + 0.11 * data[i + 2]!;
}

/** How much brighter than the glass beside it the frame of a pane must be. */
const FRAME_CONTRAST = 25;

type Found = { pane: Pane; x: number; y: number; w: number; h: number };

/** The window panes of a building sprite, top to bottom, left to right. */
export function findPanes(image: RgbaImage): Pane[] {
  const { width, height, data } = image;
  const seen = new Uint8Array(width * height);
  const found: Found[] = [];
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
    let bright = 0;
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
        // Leaves, or the pink and purple of a flower bed.
        if ((g > r + 8 && g > b + 8) || (r > g + 25 && b > g + 15)) green++;
        if (lumAt(data, n * 4) > lumAt(data, p * 4) + FRAME_CONTRAST) bright++;
      }
    }
    if (open || green > border * 0.3) continue;
    // A window is framed: most of what touches it is clearly brighter wall.
    if (bright < border * 0.5) continue;
    // A pane is a small upright block (a parallelogram on a slanted wall);
    // scattered shade on the ground of a lot is ragged or lies flat.
    if (h < 2 || h < w - 1 || pane.length < Math.max(3, w * h * 0.5)) continue;
    if (pane.length >= 2 && pane.length <= MAX_PANE && w <= MAX_WIDTH && h >= 2 && h <= MAX_HEIGHT)
      found.push({ pane: pane.sort((a, b) => a - b), x: x0, y: y0, w, h });
  }
  // Windows repeat and line up: keep a pane when at least two others of its
  // size (within a pixel) are on the sprite and one of them shares its column
  // or lies along an isometric wall from it.
  return found
    .filter((a) => {
      const same = found.filter((b) => Math.abs(b.w - a.w) <= 1 && Math.abs(b.h - a.h) <= 1);
      if (same.length < 3) return false;
      return same.some((b) => {
        if (b === a) return false;
        const dx = b.x - a.x;
        const dy = b.y - a.y;
        return Math.abs(dx) <= 1 || Math.abs(dy - dx / 2) <= 1.5 || Math.abs(dy + dx / 2) <= 1.5;
      });
    })
    .map((f) => f.pane);
}
