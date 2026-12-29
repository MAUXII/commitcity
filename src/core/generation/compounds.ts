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
  /**
   * Loading bays, one per works that has any: the places a lorry may stand,
   * best first, each with the side of its tile the street is on (the cab faces
   * it), and the lorry's look.
   */
  bays: { candidates: Bay[]; look: number }[];
  /** Goods stored on the yard. */
  stock: { x: number; y: number; axis: 0 | 1; look: number }[];
  /** Fence pieces: along the tile's +x edge (0) or +y edge (1). */
  fences: { x: number; y: number; edge: 0 | 1; look: number }[];
}

/** A yard tile at the street where a lorry can load, cab toward `side`. */
export interface Bay {
  x: number;
  y: number;
  side: 0 | 1 | 2 | 3;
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
/** Twentieths of the yard tiles against a wall or fence with goods stored on them. */
const STOCK_SHARE = 11;

const STEPS = [
  [1, 0],
  [-1, 0],
  [0, 1],
  [0, -1],
] as const;
/** The side (as a building's facing) each step goes toward. */
const FACING_OF_STEP = [0, 2, 1, 3] as const;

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
  const out: Compound = { yard: [], bays: [], stock: [], fences: [] };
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
  const fenceLook = hash53(`${owner}:compound:${block.x},${block.y}`) % FENCE_LOOKS;

  // Loading bays: for each works, the yard tiles beside it with the street just
  // past, best first: backed up to the works with the street straight ahead,
  // then beside it with the street to one side. The city keeps the first one a
  // lorry can drive onto (the street level with it) once heights are known.
  for (const w of works) {
    const ahead: Bay[] = [];
    const beside: Bay[] = [];
    for (let i = 0; i < w.size; i++)
      for (const [x, y, dx, dy] of [
        [w.x + w.size, w.y + i, 1, 0],
        [w.x - 1, w.y + i, -1, 0],
        [w.x + i, w.y + w.size, 0, 1],
        [w.x + i, w.y - 1, 0, -1],
      ] as const) {
        if (!isYard(x, y)) continue;
        STEPS.forEach(([sx, sy], k) => {
          if (sx === -dx && sy === -dy) return;
          if (!road(x + sx, y + sy)) return;
          (sx === dx && sy === dy ? ahead : beside).push({ x, y, side: FACING_OF_STEP[k]! });
        });
      }
    const roll = hash53(`${owner}:lorry:${w.x},${w.y}`);
    // A different start in each list, so works of a row do not all pick alike.
    const turn = <T>(list: T[]) => list.map((_, i) => list[(i + roll) % list.length]!);
    const candidates = [...turn(ahead), ...turn(beside)];
    if (candidates.length) out.bays.push({ candidates, look: Math.floor(roll / 8) % LORRY_LOOKS });
  }

  // Stored goods stand in small groups against walls and fences, never on a
  // tile at the street (the way in and out, and where the lorries stand), so the
  // middle of the yard and its frontage stay open for vehicles. Neighbouring
  // tiles of a group share the same kind of load.
  for (const { x, y } of out.yard) {
    if (STEPS.some(([dx, dy]) => road(x + dx, y + dy))) continue;
    const against = STEPS.some(([dx, dy]) => !isYard(x + dx, y + dy));
    if (!against) continue;
    const roll = hash53(`${owner}:stock:${x},${y}`);
    if (roll % 20 >= STOCK_SHARE) continue;
    const group = hash53(`${owner}:stock-group:${Math.floor(x / 2)},${Math.floor(y / 2)}`);
    // Long loads lie along the wall or fence they stand against.
    const wallX = !isYard(x + 1, y) || !isYard(x - 1, y);
    const wallY = !isYard(x, y + 1) || !isYard(x, y - 1);
    const axis: 0 | 1 = wallX === wallY ? ((group % 2) as 0 | 1) : wallX ? 1 : 0;
    out.stock.push({ x, y, axis, look: Math.floor(group / 2) % STOCK_LOOKS });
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
