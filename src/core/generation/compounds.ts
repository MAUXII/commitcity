import { hash53 } from "@/core/random";

/**
 * Industrial compounds (04.5). In the industrial estate the open land round the
 * works is not lawn but a yard: concrete hardstanding where goods are stored
 * and lorries load, closed off from the land beyond by a mesh fence. The street
 * side stays open, so lorries can come and go.
 */

export interface Works {
  /** Back (top) corner of the footprint. */
  x: number;
  y: number;
  size: number;
}

export interface Compound {
  /** Tiles paved as yard, in row order. */
  yard: { x: number; y: number }[];
  /** A lorry backed up to a works, its long side along `axis` (0: x, 1: y). */
  lorries: { x: number; y: number; axis: 0 | 1; look: number }[];
  /** Goods stored on the yard. */
  stock: { x: number; y: number; axis: 0 | 1; look: number }[];
  /** Fence pieces: along the tile's +x edge (0) or +y edge (1). */
  fences: { x: number; y: number; edge: 0 | 1; look: number }[];
}

export interface CompoundArea {
  x: number;
  y: number;
  w: number;
  h: number;
}

/** Open ground within this many tiles of a works is its yard. */
export const YARD_REACH = 3;
/** Loads drawn for a yard, and lorries (scripts/art/terrain.ts). */
export const STOCK_LOOKS = 7;
export const LORRY_LOOKS = 2;
/** Fence finishes. */
export const FENCE_LOOKS = 2;
/** Twentieths of the inner yard tiles with goods stored on them, and of those at the street. */
const STOCK_SHARE = 9;
const STREET_STOCK_SHARE = 2;

const STEPS = [
  [1, 0],
  [-1, 0],
  [0, 1],
  [0, -1],
] as const;

/**
 * The compound of the works in one block. `open` says whether a tile of the
 * block is free ground (not built on, not planted, not paved); `road` whether
 * a tile is a road; `fenceable` whether the ground across an edge is land a
 * fence may stand against (not a road, not a building, not water).
 */
export function compoundOf(
  owner: string,
  block: CompoundArea,
  works: readonly Works[],
  open: (x: number, y: number) => boolean,
  road: (x: number, y: number) => boolean,
  fenceable: (x: number, y: number) => boolean,
): Compound {
  const out: Compound = { yard: [], lorries: [], stock: [], fences: [] };
  if (!works.length) return out;
  const yard = new Set<string>();
  const id = (x: number, y: number) => `${x},${y}`;
  const near = (x: number, y: number) =>
    works.some(
      (w) =>
        x >= w.x - YARD_REACH &&
        x < w.x + w.size + YARD_REACH &&
        y >= w.y - YARD_REACH &&
        y < w.y + w.size + YARD_REACH,
    );
  for (let y = block.y; y < block.y + block.h; y++)
    for (let x = block.x; x < block.x + block.w; x++)
      if (open(x, y) && near(x, y)) {
        yard.add(id(x, y));
        out.yard.push({ x, y });
      }
  if (!out.yard.length) return out;
  const isYard = (x: number, y: number) => yard.has(id(x, y));
  const blockRoll = hash53(`${owner}:compound:${block.x},${block.y}`);
  const fenceLook = blockRoll % FENCE_LOOKS;

  // A loading bay for each works: a yard tile beside it with the street just
  // past, the lorry's long side across the street.
  const taken = new Set<string>();
  for (const w of works) {
    // Backed up to the works with the street straight ahead, or failing that
    // beside it with the street to one side.
    const bays: { x: number; y: number; axis: 0 | 1 }[] = [];
    const side: { x: number; y: number; axis: 0 | 1 }[] = [];
    for (let i = 0; i < w.size; i++)
      for (const [x, y, dx, dy] of [
        [w.x + w.size, w.y + i, 1, 0],
        [w.x - 1, w.y + i, -1, 0],
        [w.x + i, w.y + w.size, 0, 1],
        [w.x + i, w.y - 1, 0, -1],
      ] as const) {
        if (!isYard(x, y) || taken.has(id(x, y))) continue;
        for (const [sx, sy] of STEPS) {
          if (sx === -dx && sy === -dy) continue;
          if (!road(x + sx, y + sy)) continue;
          (sx === dx && sy === dy ? bays : side).push({ x, y, axis: sx !== 0 ? 0 : 1 });
        }
      }
    const pick = bays.length ? bays : side;
    if (!pick.length) continue;
    const roll = hash53(`${owner}:lorry:${w.x},${w.y}`);
    const bay = pick[roll % pick.length]!;
    taken.add(id(bay.x, bay.y));
    out.lorries.push({ ...bay, look: Math.floor(roll / 8) % LORRY_LOOKS });
  }

  for (const { x, y } of out.yard) {
    if (taken.has(id(x, y))) continue;
    const street = STEPS.some(([dx, dy]) => road(x + dx, y + dy));
    const roll = hash53(`${owner}:stock:${x},${y}`);
    if (roll % 20 >= (street ? STREET_STOCK_SHARE : STOCK_SHARE)) continue;
    // Long loads lie along the yard's longer run through the tile.
    let runX = 0;
    let runY = 0;
    for (const s of [1, -1]) {
      if (isYard(x + s, y)) runX++;
      if (isYard(x, y + s)) runY++;
    }
    const axis: 0 | 1 =
      runX === runY ? ((Math.floor(roll / 20) % 2) as 0 | 1) : runX > runY ? 0 : 1;
    out.stock.push({ x, y, axis, look: Math.floor(roll / 40) % STOCK_LOOKS });
  }

  // The fence: every edge between the yard and other land.
  for (const { x, y } of out.yard)
    for (const [dx, dy] of STEPS) {
      const nx = x + dx;
      const ny = y + dy;
      if (isYard(nx, ny) || road(nx, ny) || !fenceable(nx, ny)) continue;
      const edge: 0 | 1 = dx !== 0 ? 0 : 1;
      out.fences.push({
        x: dx < 0 ? nx : x,
        y: dy < 0 ? ny : y,
        edge,
        look: fenceLook,
      });
    }
  return out;
}
