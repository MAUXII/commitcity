import { hash53 } from "@/core/random";
import type { RoadKind } from "@/core/model";
import { StreetGrid } from "./grid";
import { GRADE, ROAD_SLOPE, type Terrain } from "./terrain";

// Roads out of town (ADR 0005: part of the terrain, not of the city). Two or
// three roads leave the town's centre and run out into the country the way real
// roads do: along the street grid near town, then along valley floors and around
// hills, crossing rivers straight on a bridge, never climbing more than a road
// can. Like the rest of the terrain they depend on the owner alone, so a city of
// 5 repositories and one of 400 lie on the same roads, and the city's streets
// grow along them.

/** How far from the centre a road runs, in steps: past the largest city's land. */
const REACH = 96;
/** How far a road may wander sideways from its axis, in steps. */
const WANDER = 56;
/** Steepest climb along a road, world pixels per step: it cuts into hills. */
export const ROAD_GRADE = 4;
/** Extra cost of a turn, so roads run straight and turn seldom. */
const TURN = 4;
/** Extra cost of a step on water: a bridge is dear. */
const BRIDGE = 5;
/** Searches give up past this many steps explored. */
const BUDGET = 60_000;

export interface Roads {
  /** Whether a road out of town crosses the tile. */
  has(x: number, y: number): boolean;
  /** Height of the road at a tile (world pixels), or undefined off the roads. */
  heightAt(x: number, y: number): number | undefined;
  /**
   * The natural ground with the roads cut into it: on a road its height, beside
   * it level with it, then rising to the natural height by `GRADE` a step.
   */
  ground(x: number, y: number): number;
  /** Whether a road out of town is within `d` steps (a square) of the tile. */
  near(x: number, y: number, d?: number): boolean;
  /** What the road at a tile is: the first route out of town is an avenue, then country roads. */
  kindAt(x: number, y: number): RoadKind | undefined;
  /** Every road tile, each once, in route order. */
  readonly tiles: readonly { x: number; y: number; h: number }[];
}

/** The look of each route out of town, in order: a main road, a country road, a dirt track. */
const ROUTE_KINDS: readonly RoadKind[] = ["avenue", "rural", "track"];

const ROADS = new WeakMap<Terrain, Roads>();

/** The roads out of an account's town, made once per terrain. */
export function roadsFor(terrain: Terrain): Roads {
  let r = ROADS.get(terrain);
  if (!r) {
    r = makeRoads(terrain);
    ROADS.set(terrain, r);
  }
  return r;
}

const SPAN = 1 << 12;
const OFFSET = 1 << 11;
const keyOf = (x: number, y: number) => (y + OFFSET) * SPAN + (x + OFFSET);
const xOf = (k: number) => (k % SPAN) - OFFSET;
const yOf = (k: number) => Math.floor(k / SPAN) - OFFSET;

/** The four directions, in a fixed order: +x, +y, -x, -y. */
const DIRS = [
  [1, 0],
  [0, 1],
  [-1, 0],
  [0, -1],
] as const;

function makeRoads(terrain: Terrain): Roads {
  const { owner, centre } = terrain;
  const grid = new StreetGrid(owner);
  // The street grid's lines, where the town's streets are or will be: roads
  // prefer them, so the town grows along its roads and not across them.
  const streetX = new Set<number>();
  const streetY = new Set<number>();
  for (let i = -40; i <= 40; i++) {
    const x = grid.start("x", i) - 1;
    const y = grid.start("y", i) - 1;
    if (Math.abs(x - centre.x) <= REACH + 2) streetX.add(x);
    if (Math.abs(y - centre.y) <= REACH + 2) streetY.add(y);
  }

  // Cost of a step onto a tile, cached; Infinity where no road goes.
  const costs = new Map<number, number>();
  const costAt = (x: number, y: number) => {
    const k = keyOf(x, y);
    let c = costs.get(k);
    if (c === undefined) {
      // Construction cost: earthworks grow with the slope and the height a
      // road must climb; a lake or the sea cannot be crossed, a river can.
      const w = terrain.water(x, y);
      if (w && w !== "river" && w !== "canal") c = Infinity;
      else if (w) c = 1 + BRIDGE;
      else {
        const s = terrain.slope(x, y);
        if (s > ROAD_SLOPE) c = Infinity;
        else c = 1 + (s / ROAD_SLOPE) ** 2 * 4 + terrain.height(x, y) / 40;
      }
      if (c !== Infinity && (streetX.has(x) || streetY.has(y))) c *= 0.7;
      costs.set(k, c);
    }
    return c;
  };

  // The roads start on the crossing of street lines next to the centre (the
  // main street and the street east of the centre block), so a road leaving in
  // any direction runs along a street of the town and never jogs where the
  // town's blocks take it over (04.3).
  const start = { x: grid.start("x", 1) - 1, y: centre.y };
  // Directions out of town in an order of the owner's own; two or three roads.
  const order = [0, 1, 2, 3].sort(
    (a, b) => hash53(`${owner}:road:${a}`) - hash53(`${owner}:road:${b}`) || a - b,
  );
  const wanted = 2 + (hash53(`${owner}:roads`) % 2);
  const routes: number[][] = [];
  for (const d of order) {
    if (routes.length >= wanted) break;
    const path = route(start, d, costAt, terrain);
    if (path) routes.push(path);
  }

  // Heights along each road: never above the natural ground (the road cuts in)
  // and climbing at most ROAD_GRADE a step. Where roads share a tile, the lower wins.
  const heights = new Map<number, number>();
  const kinds = new Map<number, RoadKind>();
  const tiles: { x: number; y: number; h: number }[] = [];
  for (const [r, path] of routes.entries()) {
    for (const k of path) if (!kinds.has(k)) kinds.set(k, ROUTE_KINDS[r] ?? "rural");
    const h = path.map((k) => (terrain.water(xOf(k), yOf(k)) ? 0 : terrain.height(xOf(k), yOf(k))));
    for (let i = 1; i < h.length; i++) h[i] = Math.min(h[i]!, h[i - 1]! + ROAD_GRADE);
    for (let i = h.length - 2; i >= 0; i--) h[i] = Math.min(h[i]!, h[i + 1]! + ROAD_GRADE);
    path.forEach((k, i) => {
      const was = heights.get(k);
      if (was === undefined) tiles.push({ x: xOf(k), y: yOf(k), h: h[i]! });
      heights.set(k, Math.min(was ?? Infinity, h[i]!));
    });
  }
  for (const t of tiles) t.h = heights.get(keyOf(t.x, t.y))!;

  // The ground cut down to the roads: level beside a road, then rising by GRADE
  // a step. Spread from the roads, lowest first, until it is above any hill.
  const ceiling = new Map<number, number>();
  {
    const top = 160;
    const buckets: number[][] = [];
    const push = (k: number, v: number) => {
      if (v > top) return;
      const was = ceiling.get(k);
      if (was !== undefined && was <= v) return;
      ceiling.set(k, v);
      (buckets[v] ??= []).push(k);
    };
    for (const [k, h] of heights) {
      ceiling.set(k, h);
      const x = xOf(k);
      const y = yOf(k);
      for (const [dx, dy] of DIRS)
        if (!heights.has(keyOf(x + dx, y + dy))) push(keyOf(x + dx, y + dy), h);
    }
    for (let v = 0; v < buckets.length; v++) {
      const bucket = buckets[v];
      if (!bucket) continue;
      for (const k of bucket) {
        if (ceiling.get(k) !== v) continue;
        const x = xOf(k);
        const y = yOf(k);
        for (const [dx, dy] of DIRS) {
          const n = keyOf(x + dx, y + dy);
          if (!heights.has(n)) push(n, v + GRADE);
        }
      }
    }
  }

  return {
    tiles,
    has: (x, y) => heights.has(keyOf(x, y)),
    near(x, y, d = 1) {
      for (let dy = -d; dy <= d; dy++)
        for (let dx = -d; dx <= d; dx++) if (heights.has(keyOf(x + dx, y + dy))) return true;
      return false;
    },
    heightAt: (x, y) => heights.get(keyOf(x, y)),
    kindAt: (x, y) => kinds.get(keyOf(x, y)),
    ground(x, y) {
      const natural = terrain.height(x, y);
      const c = ceiling.get(keyOf(x, y));
      return c === undefined ? natural : Math.min(natural, c);
    },
  };
}

/**
 * The cheapest road from the centre to the line REACH steps out along direction
 * `d`, as tile keys from the centre out, or null when there is none (the sea).
 * A* over tiles and headings: turns cost extra, and on water a road only goes
 * straight, so bridges cross square to the river.
 */
function route(
  centre: { x: number; y: number },
  d: number,
  costAt: (x: number, y: number) => number,
  terrain: Terrain,
): number[] | null {
  const [ax, ay] = DIRS[d]!;
  const along = (x: number, y: number) => (x - centre.x) * ax + (y - centre.y) * ay;
  const side = (x: number, y: number) => Math.abs((x - centre.x) * ay - (y - centre.y) * ax);
  // Weighted: a step costs at least 0.7, but guessing more finds a good road
  // far sooner; the road found is still the same for the same terrain.
  const guess = (x: number, y: number) => Math.max(0, REACH - along(x, y)) * 1.4;
  const state = (k: number, h: number) => k * 4 + h;
  const best = new Map<number, number>();
  const from = new Map<number, number>();
  // A binary heap of [f, order, state], so ties break by insertion order.
  const heap: [number, number, number][] = [];
  let order = 0;
  const push = (f: number, s: number) => {
    heap.push([f, order++, s]);
    let i = heap.length - 1;
    while (i > 0) {
      const p = (i - 1) >> 1;
      if (less(heap[i]!, heap[p]!)) {
        [heap[i], heap[p]] = [heap[p]!, heap[i]!];
        i = p;
      } else break;
    }
  };
  const pop = () => {
    const top = heap[0]!;
    const end = heap.pop()!;
    if (heap.length) {
      heap[0] = end;
      let i = 0;
      for (;;) {
        const l = 2 * i + 1;
        const r = l + 1;
        let m = i;
        if (l < heap.length && less(heap[l]!, heap[m]!)) m = l;
        if (r < heap.length && less(heap[r]!, heap[m]!)) m = r;
        if (m === i) break;
        [heap[i], heap[m]] = [heap[m]!, heap[i]!];
        i = m;
      }
    }
    return top;
  };
  const start = state(keyOf(centre.x, centre.y), d);
  best.set(start, 0);
  push(guess(centre.x, centre.y), start);
  let explored = 0;
  while (heap.length) {
    const [, , s] = pop();
    const k = Math.floor(s / 4);
    const heading = s % 4;
    const x = xOf(k);
    const y = yOf(k);
    const g = best.get(s)!;
    if (along(x, y) >= REACH) {
      const path: number[] = [];
      for (let c: number | undefined = s; c !== undefined; c = from.get(c))
        path.push(Math.floor(c / 4));
      return path.reverse();
    }
    if (++explored > BUDGET) return null;
    const wet = terrain.water(x, y) !== null;
    for (let nh = 0; nh < 4; nh++) {
      if ((nh + 2) % 4 === heading) continue;
      const turn = nh !== heading;
      const [dx, dy] = DIRS[nh]!;
      const nx = x + dx;
      const ny = y + dy;
      if (along(nx, ny) < -4 || side(nx, ny) > WANDER) continue;
      const c = costAt(nx, ny);
      if (c === Infinity) continue;
      // On a bridge, straight on.
      if (turn && (wet || terrain.water(nx, ny) !== null)) continue;
      const ng = g + c + (turn ? TURN : 0);
      const ns = state(keyOf(nx, ny), nh);
      if (ng >= (best.get(ns) ?? Infinity)) continue;
      best.set(ns, ng);
      from.set(ns, s);
      push(ng + guess(nx, ny), ns);
    }
  }
  return null;
}

function less(a: [number, number, number], b: [number, number, number]) {
  return a[0] < b[0] || (a[0] === b[0] && a[1] < b[1]);
}
