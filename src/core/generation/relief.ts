import type { Geography } from "./geography";
import { fractalField } from "./landscape";

// Elevation (ADR 0001: pure and deterministic). The town and every shore stay
// at sea level, so streets, lots and water stay flat; the land rises into hills
// away from them, and in a valley into mountains on both sides. Heights are in
// world pixels: a tile is 32 × 16, so 4 pixels is one step of an OpenTTD-like
// height level. The renderer tilts each ground tile between the heights of its
// four corners and lifts what stands on it.

/** Hill height in world pixels for each archetype. */
const RELIEF: Record<Geography["archetype"], number> = {
  coast: 24,
  cape: 20,
  river: 20,
  lakes: 22,
  forest: 30,
  plains: 10,
  valley: 20,
};

/** Extra height of a valley's highland, in world pixels. */
const MOUNTAINS = 56;

/** A tile is too steep for anything but bare rock past this rise to a neighbour. */
export const CLIFF = 10;

/** Ground this high (world pixels) grows conifers, as on real hills. */
export const HIGH = 22;

export interface Relief {
  /** Height of a tile in world pixels, 0 at sea level. */
  at(x: number, y: number): number;
  /** Largest rise from a tile to one of its four neighbours. */
  steepness(x: number, y: number): number;
}

const smoothstep = (a: number, b: number, t: number) => {
  const x = Math.max(0, Math.min(1, (t - a) / (b - a)));
  return x * x * (3 - 2 * x);
};

export function reliefFor(
  owner: string,
  geo: Geography,
  bounds: { minX: number; minY: number; maxX: number; maxY: number },
  /** Steps to the nearest built tile. */
  distance: (x: number, y: number) => number,
  /** Flatten toward the bounds' edge: for the outermost land, drawn flat beyond. */
  fadeEdge = false,
): Relief {
  // Distances to water are measured in a larger area than the bounds, so the
  // map and the land around it (outskirts.ts) agree on the heights where they meet.
  const FAR = 8;
  const minX = bounds.minX - FAR;
  const minY = bounds.minY - FAR;
  const maxX = bounds.maxX + FAR;
  const maxY = bounds.maxY + FAR;
  const cols = maxX - minX + 1;
  const rows = maxY - minY + 1;
  const index = (x: number, y: number) => (y - minY) * cols + (x - minX);

  // Steps to the nearest water, up to FAR.
  const wet = new Int8Array(cols * rows).fill(FAR);
  const queue = new Int32Array(cols * rows);
  let tail = 0;
  for (let y = minY; y <= maxY; y++)
    for (let x = minX; x <= maxX; x++)
      if (geo.water(x, y)) {
        const i = index(x, y);
        wet[i] = 0;
        queue[tail++] = i;
      }
  for (let head = 0; head < tail; head++) {
    const i = queue[head]!;
    const d = wet[i]! + 1;
    if (d >= FAR) continue;
    const x = i % cols;
    const visit = (j: number) => {
      if (wet[j]! > d) {
        wet[j] = d;
        queue[tail++] = j;
      }
    };
    if (x + 1 < cols) visit(i + 1);
    if (x > 0) visit(i - 1);
    if (i + cols < wet.length) visit(i + cols);
    if (i >= cols) visit(i - cols);
  }
  const hills = fractalField(`${owner}:relief`, 12);
  const amp = RELIEF[geo.archetype];
  const heights = new Int16Array(cols * rows);
  for (let y = bounds.minY; y <= bounds.maxY; y++)
    for (let x = bounds.minX; x <= bounds.maxX; x++) {
      const i = index(x, y);
      if (wet[i] === 0) continue;
      // Flat where people built and along the water, rising away from both.
      const flat = smoothstep(2, 9, distance(x, y)) * smoothstep(3, 7, wet[i]!);
      if (flat === 0) continue;
      // Rolling hills with flat lowlands between them.
      const n = Math.max(0, (hills(x, y) - 0.3) / 0.7);
      let h = (amp * n ** 1.4 * 1.6 + MOUNTAINS * geo.highland(x, y)) * flat;
      if (fadeEdge) {
        const rim = Math.min(x - bounds.minX, bounds.maxX - x, y - bounds.minY, bounds.maxY - y);
        h *= smoothstep(0, 6, rim);
      }
      heights[i] = Math.round(h);
    }

  const at = (x: number, y: number) =>
    x < bounds.minX || x > bounds.maxX || y < bounds.minY || y > bounds.maxY
      ? 0
      : heights[index(x, y)]!;
  return {
    at,
    steepness(x, y) {
      const h = at(x, y);
      return Math.max(
        Math.abs(at(x + 1, y) - h),
        Math.abs(at(x - 1, y) - h),
        Math.abs(at(x, y + 1) - h),
        Math.abs(at(x, y - 1) - h),
      );
    },
  };
}
