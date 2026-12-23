import { DECORATION_VARIANT_COUNT, GROUND_VARIANT_COUNT } from "@/core/assets";
import type { Building, Decoration, Facing, GroundKind, GroundTile, RoadTile } from "@/core/model";
import { hash53, hashTile } from "@/core/random";
import type { BlockRect } from "./grid";
import { type Land, fieldsOf, treeAt } from "./landscape";

/** Margin of countryside around the city, in tiles: room for the woods to close in. */
export const GROUND_MARGIN = 4;

type Tile = { x: number; y: number };
const at = (x: number, y: number) => `${x},${y}`;
const roll = (key: string, n: number) => hash53(key) % n;

/** Road tiles along one side of a block, corners included. */
export function roadAlong(rect: BlockRect, side: Facing): Tile[] {
  const { x, y, w, h } = rect;
  const tiles: Tile[] = [];
  for (let i = -1; i <= (side === 0 || side === 2 ? h : w); i++) {
    if (side === 1) tiles.push({ x: x + i, y: y + h });
    else if (side === 3) tiles.push({ x: x + i, y: y - 1 });
    else if (side === 0) tiles.push({ x: x + w, y: y + i });
    else tiles.push({ x: x - 1, y: y + i });
  }
  return tiles;
}

/**
 * Joins road pieces into one network: while there are separate pieces, the
 * cheapest path along `candidates` (the edges of the city's blocks) from the
 * first piece to any other is paved. `cost` prices a step onto a candidate
 * (a climb, a bridge); by default every step costs 1. Deterministic: the
 * search visits neighbours in a fixed order and breaks ties by tile order.
 */
export function connectRoads(
  pieces: readonly Tile[],
  candidates: readonly Tile[],
  cost: (from: Tile, to: Tile) => number = () => 1,
): Tile[] {
  // Tiles as numbers ordered by y, then x, so the smallest is the first in that order.
  const SPAN = 1 << 14;
  const OFFSET = 1 << 13;
  const keyOf = (x: number, y: number) => (y + OFFSET) * SPAN + (x + OFFSET);
  const xOf = (k: number) => (k % SPAN) - OFFSET;
  const yOf = (k: number) => Math.floor(k / SPAN) - OFFSET;
  const road = new Set(pieces.map((t) => keyOf(t.x, t.y)));
  const open = new Set(candidates.map((t) => keyOf(t.x, t.y)));
  // Neighbours in a fixed order: +x, +y, -x, -y.
  const steps = [1, SPAN, -1, -SPAN] as const;

  const component = (start: number) => {
    const seen = new Set([start]);
    const queue = [start];
    for (let i = 0; i < queue.length; i++) {
      const k = queue[i]!;
      for (const step of steps) {
        const n = k + step;
        if (road.has(n) && !seen.has(n)) {
          seen.add(n);
          queue.push(n);
        }
      }
    }
    return seen;
  };

  for (;;) {
    let first = Infinity;
    for (const k of road) if (k < first) first = k;
    if (first === Infinity) break;
    const joined = component(first);
    if (joined.size === road.size) break;
    // Cheapest-first search from the joined network over free candidate tiles.
    const from = new Map<number, number>();
    const dist = new Map<number, number>();
    const heap = new MinHeap();
    for (const k of [...joined].sort((a, b) => a - b)) {
      from.set(k, -1);
      dist.set(k, 0);
      heap.push(0, k);
    }
    let reached = -1;
    while (heap.size && reached < 0) {
      const [g, k] = heap.pop();
      if (g > dist.get(k)!) continue;
      for (const step of steps) {
        const n = k + step;
        if (road.has(n) && !joined.has(n)) {
          from.set(n, k);
          reached = n;
          break;
        }
        if (!open.has(n) || joined.has(n)) continue;
        const ng = g + cost({ x: xOf(k), y: yOf(k) }, { x: xOf(n), y: yOf(n) });
        if (ng >= (dist.get(n) ?? Infinity)) continue;
        dist.set(n, ng);
        from.set(n, k);
        heap.push(ng, n);
      }
    }
    // No path along block edges: leave the rest as it is.
    if (reached < 0) break;
    for (let k = from.get(reached)!; k !== -1 && !joined.has(k); k = from.get(k)!) road.add(k);
  }
  return [...road].map((k) => ({ x: xOf(k), y: yOf(k) }));
}

/** A binary min-heap of [priority, tile]; ties go to the smaller tile. */
class MinHeap {
  private readonly items: [number, number][] = [];
  get size() {
    return this.items.length;
  }
  push(p: number, k: number) {
    const a = this.items;
    a.push([p, k]);
    let i = a.length - 1;
    while (i > 0) {
      const up = (i - 1) >> 1;
      if (!before(a[i]!, a[up]!)) break;
      [a[i], a[up]] = [a[up]!, a[i]!];
      i = up;
    }
  }
  pop(): [number, number] {
    const a = this.items;
    const top = a[0]!;
    const end = a.pop()!;
    if (a.length) {
      a[0] = end;
      let i = 0;
      for (;;) {
        const l = 2 * i + 1;
        const r = l + 1;
        let m = i;
        if (l < a.length && before(a[l]!, a[m]!)) m = l;
        if (r < a.length && before(a[r]!, a[m]!)) m = r;
        if (m === i) break;
        [a[i], a[m]] = [a[m]!, a[i]!];
        i = m;
      }
    }
    return top;
  }
}
const before = (a: [number, number], b: [number, number]) =>
  a[0] < b[0] || (a[0] === b[0] && a[1] < b[1]);

/** Unique road tiles, sorted by y, then x (ARCHITECTURE.md §6.6). */
export function uniqueRoads(tiles: readonly Tile[]): RoadTile[] {
  const map = new Map<string, RoadTile>();
  for (const t of tiles) map.set(at(t.x, t.y), { x: t.x, y: t.y });
  return [...map.values()].sort((a, b) => a.y - b.y || a.x - b.x);
}

/** The seed of an account's ground variants (`groundVariant`). */
export const groundSeedOf = (owner: string) => hash53(`${owner}:ground`) >>> 0;
/** Which drawing of its ground a tile shows: from its position only. */
export const groundVariant = (seed: number, x: number, y: number) =>
  hashTile(seed, x, y) % GROUND_VARIANT_COUNT;

const KEY_SPAN = 1 << 14;
const KEY_OFFSET = 1 << 13;
/** A tile as one small integer, a fast key for maps and sets (|x|, |y| < 8192). */
export const tileKey = (x: number, y: number) => (x + KEY_OFFSET) * KEY_SPAN + (y + KEY_OFFSET);
/** The x and y of a `tileKey`. */
export const tileX = (k: number) => Math.floor(k / KEY_SPAN) - KEY_OFFSET;
export const tileY = (k: number) => (k % KEY_SPAN) - KEY_OFFSET;

/**
 * Ground for every tile in the bounds. The variant comes from a position hash, so
 * ground never depends on repository order.
 */
export function fillGround(
  owner: string,
  bounds: { minX: number; minY: number; maxX: number; maxY: number },
  kinds: ReadonlyMap<number, GroundKind>,
  variants: ReadonlyMap<number, number> = new Map(),
  outside: ReadonlySet<number> = new Set(),
): GroundTile[] {
  const ground: GroundTile[] = [];
  const groundSeed = groundSeedOf(owner);
  for (let y = bounds.minY; y <= bounds.maxY; y++) {
    for (let x = bounds.minX; x <= bounds.maxX; x++) {
      const k = tileKey(x, y);
      if (outside.has(k)) continue;
      ground.push({
        x,
        y,
        kind: kinds.get(k) ?? "grass",
        variant: variants.get(k) ?? groundVariant(groundSeed, x, y),
      });
    }
  }
  return ground;
}

const GROVE_CELL = 6;

/** The grove (or meadow) of one coarse cell, if it has one: its center and radius. */
function groveOf(owner: string, gx: number, gy: number, density: number, what = "grove") {
  const seed = `${owner}:${what}:${gx},${gy}`;
  if (roll(seed, 100) >= density) return null;
  return {
    x: gx * GROVE_CELL + roll(`${seed}:x`, GROVE_CELL),
    y: gy * GROVE_CELL + roll(`${seed}:y`, GROVE_CELL),
    radius: 1 + roll(`${seed}:r`, 2),
  };
}

/**
 * Trees grow in small groves, not on every free tile: a coarse grid of cells, a
 * few of which hold a grove around a hashed center. `density` is the chance that
 * a cell has a grove, out of 100.
 */
export function inGrove(
  owner: string,
  x: number,
  y: number,
  density: number,
  cache = new Map<string, ReturnType<typeof groveOf>>(),
): boolean {
  const cx = Math.floor(x / GROVE_CELL);
  const cy = Math.floor(y / GROVE_CELL);
  for (let gy = cy - 1; gy <= cy + 1; gy++) {
    for (let gx = cx - 1; gx <= cx + 1; gx++) {
      const key = `${gx},${gy},${density}`;
      let grove = cache.get(key);
      if (grove === undefined) {
        grove = groveOf(owner, gx, gy, density);
        cache.set(key, grove);
      }
      if (!grove) continue;
      const dx = x - grove.x;
      const dy = y - grove.y;
      if (dx * dx + dy * dy <= grove.radius * grove.radius + 1) return true;
    }
  }
  return false;
}

/** Lighter meadow patches in open grass, laid out like groves on their own cells. */
export function inMeadow(
  owner: string,
  x: number,
  y: number,
  cache = new Map<string, ReturnType<typeof groveOf>>(),
): boolean {
  const cx = Math.floor(x / GROVE_CELL);
  const cy = Math.floor(y / GROVE_CELL);
  for (let gy = cy - 1; gy <= cy + 1; gy++) {
    for (let gx = cx - 1; gx <= cx + 1; gx++) {
      const key = `${gx},${gy}`;
      let patch = cache.get(key);
      if (patch === undefined) {
        patch = groveOf(owner, gx, gy, 30, "meadow");
        cache.set(key, patch);
      }
      if (!patch) continue;
      const dx = x - patch.x;
      const dy = y - patch.y;
      if (dx * dx + dy * dy <= (patch.radius + 1) ** 2) return true;
    }
  }
  return false;
}

/**
 * How wild a tile is, out of 100: 0 next to anything built, growing with the
 * distance from it, with a ragged edge so the woods do not form a straight line.
 * Above about 50 the tile is forest.
 */
export function wildness(owner: string, x: number, y: number, distance: number): number {
  const jitter = roll(`${owner}:wild:${Math.floor(x / 3)},${Math.floor(y / 3)}`, 41) - 20;
  return Math.max(0, Math.min(92, (distance - 1) * 26 + jitter));
}

/** Distance in steps from each tile in the bounds to the nearest built tile. */
export function distanceFrom(
  built: ReadonlySet<number>,
  bounds: { minX: number; minY: number; maxX: number; maxY: number },
): (x: number, y: number) => number {
  const cols = bounds.maxX - bounds.minX + 1;
  const rows = bounds.maxY - bounds.minY + 1;
  const distance = new Int32Array(cols * rows).fill(-1);
  const queue = new Int32Array(cols * rows);
  let tail = 0;
  for (const k of built) {
    const x = Math.floor(k / KEY_SPAN) - KEY_OFFSET;
    const y = (k % KEY_SPAN) - KEY_OFFSET;
    if (x < bounds.minX || x > bounds.maxX || y < bounds.minY || y > bounds.maxY) continue;
    const i = (y - bounds.minY) * cols + (x - bounds.minX);
    if (distance[i] === 0) continue;
    distance[i] = 0;
    queue[tail++] = i;
  }
  let d = 0;
  const visit = (j: number) => {
    if (distance[j] !== -1) return;
    distance[j] = d;
    queue[tail++] = j;
  };
  for (let head = 0; head < tail; head++) {
    const i = queue[head]!;
    const x = i % cols;
    d = distance[i]! + 1;
    if (x + 1 < cols) visit(i + 1);
    if (x > 0) visit(i - 1);
    if (i + cols < cols * rows) visit(i + cols);
    if (i >= cols) visit(i - cols);
  }
  return (x, y) => {
    if (x < bounds.minX || x > bounds.maxX || y < bounds.minY || y > bounds.maxY) return 0;
    return Math.max(0, distance[(y - bounds.minY) * cols + (x - bounds.minX)]!);
  };
}

/** Chance out of 100 of a tree, then of a bush, then of flowers, on each kind of land. */
const ODDS: Record<Land, readonly [number, number, number]> = {
  highland: [56, 62, 62],
  // Hedgerows between fields: a line of trees and bushes, with gaps.
  hedgerow: [22, 48, 48],
  track: [0, 0, 0],
  // Reeds along river and lake banks (decorateFree), a tree or bush now and then.
  bank: [8, 14, 14],
  beach: [0, 0, 0],
  quay: [0, 0, 0],
  forest: [64, 72, 72],
  // Open land keeps single trees and small groups, as in the references.
  clearing: [8, 16, 22],
  meadow: [6, 10, 16],
  grass: [8, 12, 13],
  sand: [0, 3, 3],
  rocks: [8, 16, 16],
  field: [0, 0, 0],
  lake: [0, 0, 0],
};

/**
 * Nature on the free tiles: woods that thicken away from the city, groves of
 * trees, a bush or flowers here and there, flowers in the gardens between
 * buildings, weeds on dirt and street trees downtown. Everything comes from position hashes, so it
 * never depends on repository order.
 */
export function decorateFree(
  owner: string,
  free: readonly {
    x: number;
    y: number;
    garden: boolean;
    /** A back garden (yards.ts): a lawn with a tree or a bush now and then. */
    yard?: boolean;
    dirt: boolean;
    density: number;
    wild: number;
    downtown?: boolean;
    /** Countryside out of town: what `landAt` grows there. */
    land?: Land;
    /** Near town, where birches mark the edge of the woods. */
    edge?: boolean;
    /** High on a hill, where conifers grow. */
    high?: boolean;
  }[],
): Decoration[] {
  const decorations: Decoration[] = [];
  // Woods have an inside and an edge: trees thin out into scrub where they meet
  // open land, so woods fade into fields and meadows instead of stopping at a line.
  const wooded = new Set<number>();
  for (const t of free)
    if (t.land === "forest" || t.land === "highland") wooded.add(tileKey(t.x, t.y));
  const canopy = fieldsOf(owner).canopy;
  const groves = new Map<string, ReturnType<typeof groveOf>>();
  const seed = hash53(`${owner}:nature`) >>> 0;
  for (const {
    x,
    y,
    garden,
    yard,
    dirt,
    density,
    wild,
    downtown,
    land,
    edge = false,
    high,
  } of free) {
    const variant = hashTile(seed, x, y, 1) % DECORATION_VARIANT_COUNT;
    const pick = hashTile(seed, x, y) % 100;
    let kind: string | null = null;
    if (land) {
      let [t, b, f] = ODDS[land];
      if (land === "forest" || land === "highland") {
        // Dense stands, open woodland and glades, and a scrubby edge.
        let open = 0;
        if (!wooded.has(tileKey(x + 1, y))) open++;
        if (!wooded.has(tileKey(x - 1, y))) open++;
        if (!wooded.has(tileKey(x, y + 1))) open++;
        if (!wooded.has(tileKey(x, y - 1))) open++;
        const dense = canopy(x, y);
        const shift = Math.round((dense - 0.4) * 50) - open * 14;
        t = Math.max(12, Math.min(86, t + shift));
        b = Math.max(t, Math.min(94, b + shift + 8 + open * 6));
        f = Math.max(b, f);
      }
      // Woods are mostly small groups of trees (the last variant), open land single trees.
      if (land === "bank" && hashTile(seed, x, y, 2) % 100 < 45) {
        decorations.push({ x, y, kind: "reeds", variant, repoId: "nature" });
        continue;
      }
      const v =
        (land === "forest" || land === "highland") && hashTile(seed, x, y, 3) % 100 < 25 + t * 0.5
          ? DECORATION_VARIANT_COUNT - 1
          : variant;
      kind =
        pick < t
          ? land === "rocks"
            ? "pine"
            : treeAt(
                owner,
                x,
                y,
                edge,
                land === "highland" || high === true,
                land !== "forest" && land !== "highland",
              )
          : pick < b
            ? "bush"
            : pick < f
              ? "flowers"
              : null;
      if (kind)
        decorations.push({
          x,
          y,
          kind,
          variant: kind === "flowers" ? variant : v,
          repoId: "nature",
        });
      continue;
    }
    // Downtown is paved: a street tree now and then, nothing wild.
    if (downtown) kind = pick < (garden ? 35 : 6) ? "tree" : null;
    else if (dirt) kind = pick < 35 ? "weeds" : pick < 42 ? "dead-tree" : null;
    else if (yard) kind = pick < 9 ? "tree" : pick < 15 ? "bush" : pick < 19 ? "flowers" : null;
    else if (garden) kind = pick < 30 ? "tree" : pick < 60 ? "flowers" : pick < 80 ? "bush" : null;
    else if (pick < wild) kind = pick < wild * 0.88 ? "tree" : "bush";
    else if (inGrove(owner, x, y, density, groves))
      kind = pick < 70 ? "tree" : pick < 85 ? "bush" : null;
    else kind = pick < 2 ? "bush" : pick < 3 ? "flowers" : null;
    // Some street and garden trees are flowering ones.
    if (kind === "tree" && (downtown || garden) && hashTile(seed, x, y, 4) % 3 === 0)
      kind = "blossom";
    if (kind) decorations.push({ x, y, kind, variant, repoId: "nature" });
  }
  return decorations;
}

/**
 * How many rings of blocks (growth steps, growth.ts) around the center are downtown: paved, with street
 * trees instead of backyards. Downtown grows with the city, the way a dense
 * core grows in city builders; a village or a small town has none (-1).
 */
export function downtownRadius(repoCount: number, village: boolean): number {
  if (village || repoCount < 20) return -1;
  if (repoCount < 100) return 0;
  if (repoCount < 250) return 2;
  return 3;
}

/** Ring of a block around the center block: 0 for the center, 1 for the eight around it... */
export function ringOf(block: { x: number; y: number }): number {
  return Math.max(Math.abs(block.x), Math.abs(block.y));
}

/** Free tiles next to an abandoned building turn to dirt. */
export function dirtAround(building: Building): Tile[] {
  if (building.variant !== "abandoned") return [];
  const tiles: Tile[] = [];
  const { x, y } = building.origin;
  const f = building.footprint;
  for (let dy = -1; dy <= f; dy++)
    for (let dx = -1; dx <= f; dx++) tiles.push({ x: x + dx, y: y + dy });
  return tiles;
}
