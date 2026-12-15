import { hash53 } from "@/core/random";

// The countryside around a city: woods with ragged edges and clearings, lakes, a
// river, fields and rocky ground, all from position hashes so it never depends
// on repository order (ADR 0001).

type Bounds = { minX: number; minY: number; maxX: number; maxY: number };

/** Smooth value noise in [0, 1): hashed lattice values every `cell` tiles, blended. */
export function valueNoise(seed: string, x: number, y: number, cell: number): number {
  const fx = x / cell;
  const fy = y / cell;
  const x0 = Math.floor(fx);
  const y0 = Math.floor(fy);
  const sx = smooth(fx - x0);
  const sy = smooth(fy - y0);
  const h = seedHash(seed);
  const v = (ix: number, iy: number) => lattice(h, ix, iy);
  const top = v(x0, y0) * (1 - sx) + v(x0 + 1, y0) * sx;
  const bottom = v(x0, y0 + 1) * (1 - sx) + v(x0 + 1, y0 + 1) * sx;
  return top * (1 - sy) + bottom * sy;
}

const smooth = (t: number) => t * t * (3 - 2 * t);

// Lattice values come from an integer hash of the seed's hash and the lattice
// point: the string hash runs once per seed, not once per point, which keeps a
// large city's landscape within the generation budget.
const SEEDS = new Map<string, number>();
function seedHash(seed: string): number {
  let h = SEEDS.get(seed);
  if (h === undefined) {
    if (SEEDS.size > 1000) SEEDS.clear();
    h = hash53(seed) | 0;
    SEEDS.set(seed, h);
  }
  return h;
}

function lattice(seed: number, ix: number, iy: number): number {
  let h = seed ^ Math.imul(ix, 0x27d4eb2d) ^ Math.imul(iy, 0x165667b1);
  h = Math.imul(h ^ (h >>> 15), 0x2c1b3c6d);
  h = Math.imul(h ^ (h >>> 12), 0x297a2d39);
  h ^= h >>> 15;
  return ((h >>> 0) % 1024) / 1024;
}

/** Two octaves of value noise, still in [0, 1). */
export function fractal(seed: string, x: number, y: number, cell: number): number {
  return (
    0.65 * valueNoise(`${seed}:a`, x, y, cell) + 0.35 * valueNoise(`${seed}:b`, x, y, cell / 2.5)
  );
}

/**
 * Margin of countryside around the built area: a village or a town gets a
 * belt of land a few tiles deep, a large city a wider one, so the woods,
 * lakes and fields have room.
 */
export function landscapeMargin(span: number): number {
  return 6 + Math.min(6, Math.max(2, Math.round(span / 6)));
}

/**
 * The land does not end in a straight line: near the bounds a tile is left out
 * where a noise value says so, giving the map a ragged, wooded outline.
 */
export function outsideOutline(owner: string, x: number, y: number, bounds: Bounds): boolean {
  const edge = Math.min(x - bounds.minX, bounds.maxX - x, y - bounds.minY, bounds.maxY - y);
  if (edge >= 4) return false;
  return edge < Math.floor(valueNoise(`${owner}:outline`, x, y, 4) * 5);
}

/**
 * A river three tiles wide that runs the whole length of the map on one side of
 * the city, meandering, never closer than `clearance` tiles to anything built.
 * `built` holds the extents of the built area.
 */
export function riverTiles(
  owner: string,
  bounds: Bounds,
  built: Bounds,
  isClear: (x: number, y: number) => boolean,
): Set<string> {
  const tiles = new Set<string>();
  const side = hash53(`${owner}:river:side`) % 4;
  // Along x (sides 0 and 2: above or below the city) or along y.
  const alongX = side % 2 === 0;
  const room = alongX
    ? side === 0
      ? [bounds.minY, built.minY]
      : [built.maxY, bounds.maxY]
    : side === 1
      ? [bounds.minX, built.minX]
      : [built.maxX, bounds.maxX];
  const depth = room[1]! - room[0]!;
  if (depth < 7) return tiles;
  // Close enough to town to be seen, far enough from the edge of the map.
  const near = side < 2 ? room[1]! - 6 : room[0]! + 6;
  const middle = Math.max(room[0]! + 5, Math.min(room[1]! - 5, near));
  const swing = Math.min(3, Math.max(1, depth / 2 - 4));
  const [from, to] = alongX ? [bounds.minX, bounds.maxX] : [bounds.minY, bounds.maxY];
  let prev: number | null = null;
  for (let t = from; t <= to; t++) {
    const n = fractal(`${owner}:river`, t, 0, 9) * 2 - 1;
    const centre = Math.round(middle + n * swing);
    // Fill the gap from the previous centre so the river stays connected.
    const lo = prev === null ? centre : Math.min(prev, centre);
    const hi = prev === null ? centre : Math.max(prev, centre);
    for (let c = lo - 1; c <= hi + 1; c++) {
      const [x, y] = alongX ? [t, c] : [c, t];
      if (isClear(x, y)) tiles.add(`${x},${y}`);
    }
    prev = centre;
  }
  return tiles;
}

export type Land = "forest" | "clearing" | "meadow" | "lake" | "sand" | "rocks" | "field" | "grass";

/**
 * What grows on an open tile `distance` steps from anything built. Woods follow
 * a noise field that thickens with distance, so their edges wander and they
 * open into clearings; lakes and rocky patches sit in the countryside; fields
 * lie near town, in patches of one crop.
 */
export function landAt(owner: string, x: number, y: number, distance: number): Land {
  if (distance >= 4 && fractal(`${owner}:lake`, x, y, 11) > 0.69) return "lake";
  const wood = fractal(`${owner}:wood`, x, y, 8) + Math.min(0.35, (distance - 2) * 0.06);
  const rocky = fractal(`${owner}:rocks`, x, y, 6);
  if (distance >= 3 && rocky > 0.78) return "rocks";
  if (wood > 0.72) return "forest";
  if (wood > 0.66) return "clearing";
  if (distance >= 2 && distance <= 10 && fractal(`${owner}:farm`, x, y, 8) > 0.52) return "field";
  // Large light and dark patches of grass, like sunlit and shaded slopes.
  return fractal(`${owner}:meadow`, x, y, 12) > 0.55 ? "meadow" : "grass";
}

/** One crop per field: fields are rectangles of 4 × 3 tiles, each with its own variant. */
export function fieldVariant(owner: string, x: number, y: number, count: number): number {
  return hash53(`${owner}:field:${Math.floor(x / 4)},${Math.floor(y / 3)}`) % count;
}

/** The tree that grows on a tile: pines and broadleaf woods in large stands, birches at the edges. */
export function treeAt(owner: string, x: number, y: number, edge: boolean): string {
  const roll = hash53(`${owner}:species:${x},${y}`) % 100;
  if (roll < 7) return "autumn";
  if (edge && roll < 35) return "birch";
  return valueNoise(`${owner}:stand`, x, y, 7) > 0.55 ? "pine" : roll < 20 ? "birch" : "tree";
}
