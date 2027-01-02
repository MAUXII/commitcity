import { hash53 } from "@/core/random";
import type { Archetype } from "./geography";
import type { BlockRect, StreetGrid } from "./grid";
import { noiseField } from "./landscape";
import type { Levels } from "./levels";
import type { Roads } from "./routes";
import type { BlockPosition } from "./spiral";
import type { Terrain } from "./terrain";

// The order in which a town takes up the blocks of its street grid
// (docs/ARCHITECTURE.md §6.11, Milestone 04.1). Instead of a square spiral, the
// town spreads from its main street like a real settlement: cheapest land
// first, along its roads out of town and its waterfront, around hills and
// lakes, with lobes and natural gaps from a noise field of the owner's own, and
// in a large city from one or two satellite villages on the roads out of town
// that grow until they meet the centre.
//
// The order is a priority flood (Dijkstra) over blocks, from the terrain, the
// street grid and the roads out of town alone, never from the repositories: a
// city of 5 repositories takes the first blocks of the same order as a city of
// 400, so the city only ever grows at its edges (ADR 0002).

/** What a block of the growth order is for. */
export type BlockUse =
  /** A block the town builds on. */
  | "build"
  /** A block left to nature between neighbourhoods: a wood, a meadow. */
  | "green"
  /** A block on or next to water. */
  | "wet"
  /** A block too steep or rugged to terrace. */
  | "steep";

export interface GrowthBlock {
  block: BlockPosition;
  use: BlockUse;
  /** The centre it grew from: 0 for the town, 1 and on for satellite villages. */
  nucleus: number;
  /**
   * Blocks between it and the heart of its centre: 0 for the two blocks of the
   * main street, about one more per block outward. A satellite's heart counts 1.
   */
  ring: number;
  /** Flood cost at which the town reached it: how much effort it took to grow there. */
  cost: number;
}

export interface Growth {
  /** The k-th block the town takes up (k = 0 is the centre block, 1 the block across the main street). */
  at(k: number): GrowthBlock;
  /** Where each satellite village is founded, whether or not the town has grown that far. */
  readonly satellites: readonly BlockPosition[];
}

/** How far the flood reaches, in blocks from the centre: past the largest city. */
const REACH = 44;
/** Blocks this close to the centre (Chebyshev, in blocks) are never left green. */
const GREEN_FREE = 2;
/** Extra cost of growing over a block the town cannot build on. */
const WET_COST = 2;
const STEEP_COST = 3.5;
const GREEN_COST = 2.2;

/** How each kind of land steers growth. */
interface Bias {
  /** Strength of the owner's lobes: 0 grows round, 1 very ragged. */
  lobes: number;
  /** Cost factor of a block on a road out of town. */
  corridor: number;
  /** Cost factor of a block on the waterfront (water 2 to 4 steps away). */
  waterfront: number;
  /** Noise level above which a block is left green. */
  green: number;
  /** How strongly the town avoids high and sloping ground. */
  relief: number;
  /** Satellites a large city grows: [fewest, most]. */
  satellites: [number, number];
}

const BIAS: Record<Archetype, Bias> = {
  coast: {
    lobes: 0.7,
    corridor: 0.7,
    waterfront: 0.4,
    green: 0.74,
    relief: 1.6,
    satellites: [1, 2],
  },
  cape: {
    lobes: 0.7,
    corridor: 0.7,
    waterfront: 0.45,
    green: 0.74,
    relief: 1.6,
    satellites: [1, 1],
  },
  river: {
    lobes: 0.75,
    corridor: 0.65,
    waterfront: 0.5,
    green: 0.72,
    relief: 1.4,
    satellites: [1, 2],
  },
  lakes: {
    lobes: 0.8,
    corridor: 0.7,
    waterfront: 0.5,
    green: 0.7,
    relief: 1.4,
    satellites: [1, 2],
  },
  forest: {
    lobes: 0.85,
    corridor: 0.65,
    waterfront: 0.7,
    green: 0.64,
    relief: 1.4,
    satellites: [1, 2],
  },
  plains: {
    lobes: 0.45,
    corridor: 0.75,
    waterfront: 0.75,
    green: 0.78,
    relief: 1,
    satellites: [2, 3],
  },
  valley: {
    lobes: 0.6,
    corridor: 0.65,
    waterfront: 0.65,
    green: 0.72,
    relief: 1.6,
    satellites: [1, 2],
  },
};

/** How much dearer each further ring of blocks is to grow into. */
const SPRAWL = 0.06;
/** Flood cost at which each satellite is founded: the centre has grown about this far. */
const SATELLITE_COST = [4, 5.5, 7];
/** Satellites stand this many tiles from the centre along a road out of town. */
const SATELLITE_NEAR = 34;
const SATELLITE_FAR = 52;
/** Satellites stand beyond where the town alone would have grown by this much more flood cost. */
const SATELLITE_GAP = 1.5;

interface Info {
  use: BlockUse;
  /** Cost of growing into the block; Infinity where the town never goes (the sea, a lake). */
  cost: number;
}

const GROWTH = new WeakMap<Terrain, Growth>();

/** The growth order of an account's town, made once per terrain. */
export function growthFor(
  terrain: Terrain,
  grid: StreetGrid,
  levels: Levels,
  roads: Roads,
): Growth {
  let g = GROWTH.get(terrain);
  if (!g) {
    g = makeGrowth(terrain, grid, levels, roads);
    GROWTH.set(terrain, g);
  }
  return g;
}

const blockKey = (b: BlockPosition) => (b.x + 512) * 1024 + (b.y + 512);

function makeGrowth(terrain: Terrain, grid: StreetGrid, levels: Levels, roads: Roads): Growth {
  const { owner, centre } = terrain;
  const bias = BIAS[terrain.geography.archetype];
  const lobes = noiseField(`${owner}:growth:lobes`, 22);
  const gaps = noiseField(`${owner}:growth:gaps`, 16);
  // A lean of the owner's own: the town grows faster one way than the other.
  const lean = ((hash53(`${owner}:growth:lean`) % 360) * Math.PI) / 180;

  const infos = new Map<number, Info>();
  const info = (b: BlockPosition): Info => {
    const k = blockKey(b);
    let i = infos.get(k);
    if (!i) {
      i = measure(grid.rect(b));
      infos.set(k, i);
    }
    return i;
  };

  const measure = (r: BlockRect): Info => {
    // Water in the block or on the streets around it.
    let wet = false;
    let deep = false;
    for (let y = r.y - 1; y <= r.y + r.h; y++)
      for (let x = r.x - 1; x <= r.x + r.w; x++) {
        const w = terrain.water(x, y);
        if (!w) continue;
        wet = true;
        const inside = x >= r.x && x < r.x + r.w && y >= r.y && y < r.y + r.h;
        if (inside && (w === "sea" || w === "lake")) deep = true;
      }
    const cx = r.x + r.w / 2;
    const cy = r.y + r.h / 2;
    const size = Math.sqrt((r.w * r.h) / 36);
    if (deep) return { use: "wet", cost: Infinity };
    if (wet) return { use: "wet", cost: size + WET_COST };
    if (!levels.fits(r)) return { use: "steep", cost: size + STEEP_COST };

    // How well the land suits building, sampled over the block.
    let suit = 0;
    let samples = 0;
    let shore = false;
    for (const fy of [0.2, 0.5, 0.8])
      for (const fx of [0.2, 0.5, 0.8]) {
        const x = Math.floor(r.x + fx * r.w);
        const y = Math.floor(r.y + fy * r.h);
        // Measured as for a road: the lots are terraced (levels.ts), so high or
        // sloping ground only costs more, it does not rule a block out.
        suit += terrain.suitability(x, y, "road");
        samples++;
      }
    suit /= samples;
    // On a road out of town, on the waterfront.
    let corridor = false;
    for (let x = r.x - 1; x <= r.x + r.w && !corridor; x++)
      if (roads.has(x, r.y - 1) || roads.has(x, r.y + r.h)) corridor = true;
    for (let y = r.y; y < r.y + r.h && !corridor; y++)
      if (roads.has(r.x - 1, y) || roads.has(r.x + r.w, y)) corridor = true;
    for (let x = r.x - 2; x <= r.x + r.w + 1 && !shore; x += 2)
      for (let y = r.y - 2; y <= r.y + r.h + 1 && !shore; y += 2)
        if (terrain.waterDistance(x, y) <= 4) shore = true;

    const angle = Math.atan2(cy - centre.y, cx - centre.x);
    let cost = size;
    cost *= 1 - bias.lobes * 0.6 + bias.lobes * 1.2 * lobes(cx, cy);
    cost *= 1 + 0.3 * bias.lobes * Math.cos(angle - lean);
    cost *= 1 + bias.relief * (1 - suit);
    if (corridor) cost *= bias.corridor;
    if (shore) cost *= bias.waterfront;

    // Now and then a block away from the centre is left to nature, so
    // neighbourhoods are parted by woods and meadows as they grow.
    const far = Math.max(Math.abs(r.block.x), Math.abs(r.block.y)) > GREEN_FREE;
    if (far && !corridor && gaps(cx, cy) > bias.green)
      return { use: "green", cost: cost + GREEN_COST };
    return { use: "build", cost };
  };

  // The flood: blocks leave the queue cheapest first; ties go to the block
  // pushed first, so the order never depends on how far it was asked for.
  interface Entry {
    cost: number;
    seq: number;
    block: BlockPosition;
    nucleus: number;
    ring: number;
  }
  const heap: Entry[] = [];
  let seq = 0;
  const before = (a: Entry, b: Entry) => a.cost < b.cost || (a.cost === b.cost && a.seq < b.seq);
  const push = (e: Omit<Entry, "seq">) => {
    const item = { ...e, seq: seq++ };
    heap.push(item);
    let i = heap.length - 1;
    while (i > 0) {
      const up = (i - 1) >> 1;
      if (!before(heap[i]!, heap[up]!)) break;
      [heap[i], heap[up]] = [heap[up]!, heap[i]!];
      i = up;
    }
  };
  const pop = (): Entry | undefined => {
    const top = heap[0];
    const end = heap.pop();
    if (heap.length && end) {
      heap[0] = end;
      let i = 0;
      for (;;) {
        const l = 2 * i + 1;
        const r = l + 1;
        let m = i;
        if (l < heap.length && before(heap[l]!, heap[m]!)) m = l;
        if (r < heap.length && before(heap[r]!, heap[m]!)) m = r;
        if (m === i) break;
        [heap[i], heap[m]] = [heap[m]!, heap[i]!];
        i = m;
      }
    }
    return top;
  };

  const order: GrowthBlock[] = [];
  const done = new Set<number>();
  const best = new Map<number, number>();
  const visit = (e: Entry | Omit<Entry, "seq">, use: BlockUse) => {
    done.add(blockKey(e.block));
    order.push({ block: e.block, use, nucleus: e.nucleus, ring: e.ring, cost: e.cost });
    for (const [dx, dy] of [
      [1, 0],
      [0, 1],
      [-1, 0],
      [0, -1],
    ] as const) {
      const n = { x: e.block.x + dx, y: e.block.y + dy };
      if (Math.max(Math.abs(n.x), Math.abs(n.y)) > REACH) continue;
      const k = blockKey(n);
      if (done.has(k)) continue;
      // Each block further out costs a little more, so a town spreads along its
      // roads and shores without running out into endless ribbons.
      const c = e.cost + info(n).cost * (1 + SPRAWL * (e.ring + 1));
      if (c === Infinity || c >= (best.get(k) ?? Infinity)) continue;
      best.set(k, c);
      // A block reached over land the town cannot build on stays one ring out.
      push({ cost: c, block: n, nucleus: e.nucleus, ring: e.ring + 1 });
    }
  };

  // The two blocks of the main street always come first, as the town's heart.
  visit({ cost: 0, block: { x: 0, y: 0 }, nucleus: 0, ring: 0 }, "build");
  visit({ cost: 0, block: { x: 0, y: 1 }, nucleus: 0, ring: 0 }, "build");
  // Satellite villages on the roads out of town.
  // Where the town alone would have grown by the time its last satellite is
  // founded, with a margin: satellites stand beyond it, across open country.
  const town = new Map<number, number>();
  {
    const limit = SATELLITE_COST[SATELLITE_COST.length - 1]! + SATELLITE_GAP;
    const queue: [number, BlockPosition][] = [
      [0, { x: 0, y: 0 }],
      [0, { x: 0, y: 1 }],
    ];
    while (queue.length) {
      // A plain search: the frontier stays small, so a sorted pick is enough.
      let m = 0;
      for (let i = 1; i < queue.length; i++) if (queue[i]![0] < queue[m]![0]) m = i;
      const [c, b] = queue.splice(m, 1)[0]!;
      const k = blockKey(b);
      if (town.has(k)) continue;
      town.set(k, c);
      for (const [dx, dy] of [
        [1, 0],
        [0, 1],
        [-1, 0],
        [0, -1],
      ] as const) {
        const n = { x: b.x + dx, y: b.y + dy };
        if (Math.max(Math.abs(n.x), Math.abs(n.y)) > REACH || town.has(blockKey(n))) continue;
        const nc = c + info(n).cost;
        if (nc <= limit) queue.push([nc, n]);
      }
    }
  }
  const seeds = satellites(terrain, grid, roads, info, bias, (b) => town.has(blockKey(b)));
  for (const [i, s] of seeds.entries())
    push({ cost: SATELLITE_COST[i]!, block: s, nucleus: i + 1, ring: 1 });

  return {
    satellites: seeds,
    at(k) {
      while (order.length <= k) {
        const e = pop();
        if (!e) throw new RangeError(`The growth order has no block ${k}`);
        const key = blockKey(e.block);
        if (done.has(key)) continue;
        visit(e, info(e.block).use);
      }
      return order[k]!;
    },
  };
}

/**
 * Blocks where satellite villages are founded: on each road out of town, the
 * first buildable block past where the town alone would have grown, within
 * `SATELLITE_NEAR` to `SATELLITE_FAR` tiles of the centre. The owner's hash
 * picks which roads get one.
 */
function satellites(
  terrain: Terrain,
  grid: StreetGrid,
  roads: Roads,
  info: (b: BlockPosition) => Info,
  bias: Bias,
  inTown: (b: BlockPosition) => boolean,
): BlockPosition[] {
  const { owner, centre } = terrain;
  const [lo, hi] = bias.satellites;
  const wanted = lo + (hash53(`${owner}:growth:satellites`) % (hi - lo + 1));
  // Column or row holding a tile, walking out from 0.
  const cell = (axis: "x" | "y", v: number) => {
    let i = 0;
    while (grid.start(axis, i) > v) i--;
    while (grid.start(axis, i + 1) <= v) i++;
    return i;
  };
  const byDirection = new Map<number, { block: BlockPosition; score: number }>();
  const seen = new Set<number>();
  for (const t of roads.tiles) {
    const dx = t.x - centre.x;
    const dy = t.y - centre.y;
    const d = Math.abs(dx) + Math.abs(dy);
    if (d < SATELLITE_NEAR || d > SATELLITE_FAR) continue;
    // The blocks on either side of the road.
    for (const [ox, oy] of [
      [1, 0],
      [-1, 0],
      [0, 1],
      [0, -1],
    ] as const) {
      const b = { x: cell("x", t.x + ox), y: cell("y", t.y + oy) };
      const k = blockKey(b);
      if (seen.has(k)) continue;
      seen.add(k);
      if (info(b).use !== "build" || inTown(b)) continue;
      const dir = Math.abs(dx) >= Math.abs(dy) ? (dx > 0 ? 0 : 2) : dy > 0 ? 1 : 3;
      // The nearest such block on each road: just past the open country.
      const score = d * 1024 + (hash53(`${owner}:growth:satellite:${b.x},${b.y}`) % 1024);
      const was = byDirection.get(dir);
      if (!was || score < was.score) byDirection.set(dir, { block: b, score });
    }
  }
  return [...byDirection.entries()]
    .sort(
      (a, b) =>
        hash53(`${owner}:growth:dir:${a[0]}`) - hash53(`${owner}:growth:dir:${b[0]}`) ||
        a[0] - b[0],
    )
    .slice(0, wanted)
    .map(([, s]) => s.block);
}
