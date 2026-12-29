import type { RoadKind, RoadTile } from "@/core/model";
import { createRandom, hash53 } from "@/core/random";
import { FORK_ROWS } from "@/core/assets";
import { type Side, type TilePoint, forkPiece } from "@/core/view";

// City life without a backend (richness plan, phase B): cars on the paved roads
// and people on the pavements. Everything here is a pure function of the city
// and a time in seconds, so a frozen time always shows the same street scene,
// whoever looks at it (screenshots and visual reviews depend on that). Routes
// are planned in world space, so turning the view keeps every car where it is.

/** World offsets of the four sides (0 = +x, 1 = +y, 2 = -x, 3 = -y). */
const STEP: readonly TilePoint[] = [
  { x: 1, y: 0 },
  { x: 0, y: 1 },
  { x: -1, y: 0 },
  { x: 0, y: -1 },
];

/** Roads that carry cars: everything paved. */
export const CAR_ROADS: ReadonlySet<RoadKind> = new Set([
  "street",
  "residential",
  "avenue",
  "rural",
]);
/** Roads with pavements, where people walk. */
export const WALK_ROADS: ReadonlySet<RoadKind> = new Set(["street", "residential"]);

/** A loop that one car or walker follows forever, through tile centres. */
export interface Route {
  /** World tiles in order; the agent goes from the last back to the first. */
  tiles: TilePoint[];
  /** Where on the loop the agent is at time 0, in tiles. */
  phase: number;
  /** Which drawing (a car's model and colour, a walker's clothes). */
  look: number;
  /**
   * Cars only: how long the car waits on entering each tile, in tiles of
   * driving time (it stops at the edge, as at a junction's stop line), so that
   * one trip round the loop lasts a whole fraction of the traffic's period.
   */
  waits?: number[];
  /** Cars only: when the car enters each tile, from the start of a trip; one more entry for the trip's length. */
  clock?: number[];
  /** Cars only: how far into a tile the car stops to wait (near the junction, or a car's length back). */
  stop?: number;
  /** Cars only: where the loop goes through a fork, so the car follows the drawn carriageway's curve. */
  forks?: ForkPass[];
}

/**
 * Four tiles of a route through a fork: up the road's line over its three rows
 * and across onto a carriageway on the last one (`out`), or the same backwards.
 * Over them the car follows the carriageway's centre line as the fork's drawings
 * have it (scripts/import/road-forks.ts), never the tiles' own centres.
 */
export interface ForkPass {
  /** Index of the pass's first tile in the route. */
  start: number;
  /** World point on the road's line where the fork starts. */
  x: number;
  y: number;
  /** The side the fork opens toward. */
  side: Side;
  /** Which carriageway: +1 a quarter turn on from `side`, -1 the other. */
  sign: 1 | -1;
  /** Away from the single road (true) or toward it. */
  out: boolean;
}

/** How far a carriageway's centre line is from the road's line, s tiles into a fork (road-forks.ts). */
const forkOffset = (s: number) => {
  const t = Math.min(1, Math.max(0, s / FORK_ROWS));
  return t * t * (3 - 2 * t);
};

export interface LifePlan {
  cars: Route[];
  walkers: Route[];
}

export interface PlanOptions {
  /** Owner login or another stable string: the same city always gets the same traffic. */
  seed: string;
  /** Inclusive tile bounds of the map: agents start inside them. */
  bounds: { minX: number; minY: number; maxX: number; maxY: number };
  carLooks: number;
  walkerLooks: number;
}

/** Paved road tiles per car, and pavement tiles per walker (TheoTown-like, never a jam). */
const TILES_PER_CAR = 6;
const TILES_PER_WALKER = 4;
const MAX_CARS = 220;
const MAX_WALKERS = 260;
/** Tiles driven at random before heading back to the start, at most. */
const WANDER = 80;
/** How far past the map's edge cars drive before turning round, in tiles. */
const OUT_OF_TOWN = 4;
/** Longest way back searched, in tiles. */
const MAX_RETURN = 400;
/**
 * Cars all drive at one speed, and each car waits at its junctions just long
 * enough that one trip round its loop lasts a divisor of PERIOD (in tiles of
 * driving time). So the whole traffic repeats every PERIOD, and where two cars
 * meet depends only on their phases. Each car's phase is picked among
 * PHASE_TRIES, spread round its trip, as the one that shares the fewest tiles
 * inside the map with the cars before it over a whole period (checked every
 * half tile). What holds for one period then holds forever.
 */
const PERIOD = 2520;
/** The traffic repeats after this many tiles of driving time. */
export const TRAFFIC_PERIOD = PERIOD;
/** How far into the tile before a junction a waiting car stops. */
const STOP_AT = 0.65;
/** Where every other car waits instead: a car's length further back, so two waiting cars queue. */
const STOP_BEHIND = 0.15;
const PHASE_TRIES = 32;
/** Trip lengths a car may take: the divisors of PERIOD. */
const TRIPS: readonly number[] = Array.from({ length: PERIOD }, (_, i) => i + 1).filter(
  (d) => PERIOD % d === 0,
);

const key = (x: number, y: number) => `${x},${y}`;
const DIRT: ReadonlySet<RoadKind> = new Set(["track", "lane"]);

/**
 * Which ways one may leave a tile. A divided road (avenues.ts) is one-way on
 * each carriageway, keeping to the right; where it splits round its median
 * (a fork, three rows of three tiles), cars keep to the road's line and move
 * over to their carriageway on the last row, never onto the corners of the
 * widening, which are mostly verge.
 */
interface Network {
  has(k: string): boolean;
  /** Sides one may leave `t` toward, having come in heading `heading` (undefined at a start). */
  exits(t: TilePoint, heading: Side | undefined): Side[];
  /** The fork piece a tile is, if any. */
  fork(k: string): { side: Side; row: number; lane: number } | undefined;
}

/** The first tile on the road's line of the fork a piece belongs to. */
function forkId(k: string, f: { side: Side; row: number; lane: number }): string {
  const [x, y] = k.split(",").map(Number) as [number, number];
  const d = STEP[f.side]!;
  const q = STEP[(f.side + 1) % 4]!;
  return key(x - f.row * d.x - (f.lane - 1) * q.x, y - f.row * d.y - (f.lane - 1) * q.y);
}

function roadNetwork(
  roads: readonly RoadTile[],
  usable: (r: RoadTile) => boolean,
  rules: boolean,
): Network {
  const tiles = new Set<string>();
  for (const r of roads) if (usable(r)) tiles.add(key(r.x, r.y));
  /** One-way tiles: the only side along their road one may drive toward. */
  const oneWay = new Map<string, Side>();
  const forks = new Map<string, { side: Side; row: number; lane: number }>();
  /** Forks whose carriageways stay two-way: only their corners are closed. */
  const plain = new Set<string>();
  if (rules) {
    const kindAt = new Map<string, RoadKind | undefined>(roads.map((r) => [key(r.x, r.y), r.kind]));
    const paved = new Set(
      roads.filter((r) => !DIRT.has(r.kind ?? "street")).map((r) => key(r.x, r.y)),
    );
    for (const k of tiles) {
      const [x, y] = k.split(",").map(Number) as [number, number];
      const piece = forkPiece({ x, y }, paved, kindAt);
      if (piece) forks.set(k, { ...piece, side: piece.side as Side });
    }
    // Each carriageway past a fork, one-way: the right one away from the fork,
    // the left one toward it. A divided road that ends with nowhere to go (no
    // fork to join, no side road) stays two-way, and so does its fork, or the
    // cars on it could never turn round.
    const twoWay = new Set<string>();
    const chains: { id: string; chain: string[]; dir: Side }[] = [];
    for (const [k, f] of forks) {
      if (f.row !== FORK_ROWS - 1 || f.lane === 1) continue;
      const d = STEP[f.side]!;
      const dir = (f.lane === 2 ? f.side : (f.side + 2) % 4) as Side;
      let [x, y] = k.split(",").map(Number) as [number, number];
      const chain: string[] = [];
      let open = true;
      for (let n = 0; n < 4096; n++) {
        const nx = x + d.x;
        const ny = y + d.y;
        const kk = key(nx, ny);
        if (forks.has(kk)) break;
        if (!tiles.has(kk)) {
          // The end of the carriageway: a dead end unless a side road leaves it.
          const sides = STEP.filter(
            (o) => !(o.x === -d.x && o.y === -d.y) && tiles.has(key(x + o.x, y + o.y)),
          );
          open = chain.length > 0 && sides.length > 0;
          break;
        }
        chain.push(kk);
        x = nx;
        y = ny;
      }
      if (!open) twoWay.add(forkId(k, f));
      chains.push({ id: forkId(k, f), chain, dir });
    }
    for (const { id, chain, dir } of chains)
      if (!twoWay.has(id)) for (const kk of chain) oneWay.set(kk, dir);
    for (const id of twoWay) plain.add(id);
  }
  const at = (t: TilePoint, s: Side) => key(t.x + STEP[s]!.x, t.y + STEP[s]!.y);
  /** A tile one may not drive on at all: the corners of a fork. */
  const closed = (k: string) => {
    const f = forks.get(k);
    return f !== undefined && f.lane !== 1 && f.row < FORK_ROWS - 1;
  };
  const canMove = (t: TilePoint, s: Side) => {
    const from = key(t.x, t.y);
    const to = at(t, s);
    if (!tiles.has(to) || closed(to)) return false;
    const back = ((s + 2) % 4) as Side;
    return oneWay.get(from) !== back && oneWay.get(to) !== back;
  };
  // Loops ask the same questions again and again (the way back searches the
  // whole neighbourhood): remember the answers.
  const memo = new Map<number, Side[]>();
  return {
    has: (k) => tiles.has(k) && !closed(k),
    fork: (k) => forks.get(k),
    exits(t, heading) {
      const m = state(t, heading ?? 4);
      const known = memo.get(m);
      if (known) return known;
      const result = exitsOf(t, heading);
      memo.set(m, result);
      return result;
    },
  };
  function exitsOf(t: TilePoint, heading: Side | undefined): Side[] {
    const k = key(t.x, t.y);
    const f = forks.get(k);
    let sides = ([0, 1, 2, 3] as Side[]).filter((s) => canMove(t, s));
    if (f && !plain.has(forkId(k, f))) {
      const d = f.side;
      const q = ((f.side + 1) % 4) as Side;
      const minusD = ((d + 2) % 4) as Side;
      const minusQ = ((d + 3) % 4) as Side;
      const last = f.row === FORK_ROWS - 1;
      if (f.lane === 1 && !last) sides = sides.filter((s) => s === d || s === minusD);
      else if (f.lane === 1 && last)
        // Out to the right-hand carriageway, or in from the left-hand one and back down the road.
        sides = sides.filter((s) => (heading === q ? s === minusD : s === q || s === minusD));
      else if (f.lane === 2) sides = sides.filter((s) => s === d);
      else if (f.lane === 0) sides = sides.filter((s) => s === q && heading !== minusQ);
    } else if (f && f.lane === 1 && f.row === FORK_ROWS - 1) {
      // A two-way fork: in from either carriageway and on down the road, never
      // straight across to the other one (a U-turn through the median's nose).
      const q = ((f.side + 1) % 4) as Side;
      const minusQ = ((f.side + 3) % 4) as Side;
      if (heading === q || heading === minusQ) sides = sides.filter((s) => s === (f.side + 2) % 4);
    }
    if (heading === undefined) return sides;
    const back = ((heading + 2) % 4) as Side;
    const ahead = sides.filter((s) => s !== back);
    // Turning round only where the road ends.
    return ahead.length ? ahead : sides.filter((s) => s === back);
  }
}

/** A number for a tile and a heading (4 for none), for maps keyed by both. */
const state = (t: TilePoint, h: number) => ((t.x + 4096) * 8192 + (t.y + 4096)) * 5 + h;
const stateTile = (k: number): TilePoint => {
  const xy = Math.floor(k / 5);
  return { x: Math.floor(xy / 8192) - 4096, y: (xy % 8192) - 4096 };
};

/**
 * Plans every car's and walker's loop. A route is a random drive that prefers
 * going straight on and never turns back except at a dead end; after a while
 * it takes the shortest way back to where it started, so the loop closes
 * without breaking any rule of the road. Roads past the map's edge are part of
 * the network, so cars leave town and come back.
 */
export function planLife(roads: readonly RoadTile[], options: PlanOptions): LifePlan {
  const { bounds } = options;
  const inside = (t: TilePoint) =>
    t.x >= bounds.minX && t.x <= bounds.maxX && t.y >= bounds.minY && t.y <= bounds.maxY;
  // Cars drive a little way out of town, out of sight, and turn round there.
  const near = (t: TilePoint) =>
    t.x >= bounds.minX - OUT_OF_TOWN &&
    t.x <= bounds.maxX + OUT_OF_TOWN &&
    t.y >= bounds.minY - OUT_OF_TOWN &&
    t.y <= bounds.maxY + OUT_OF_TOWN;
  // Stable order whatever order the roads came in.
  const sorted = [...roads].sort((a, b) => a.y - b.y || a.x - b.x);
  const plan = (
    kinds: ReadonlySet<RoadKind>,
    perAgent: number,
    max: number,
    looks: number,
    salt: string,
    /** Walkers stay in town, off roads past the map's edge, and ignore one-way rules. */
    walkers: boolean,
  ): Route[] => {
    const net = roadNetwork(
      sorted,
      (r) => kinds.has(r.kind ?? "street") && (walkers ? inside(r) : near(r)),
      !walkers,
    );
    const seen = new Set<string>();
    const starts: TilePoint[] = [];
    for (const r of sorted) {
      const k = key(r.x, r.y);
      if (seen.has(k) || !inside(r) || !net.has(k)) continue;
      seen.add(k);
      if (net.exits(r, undefined).length) starts.push({ x: r.x, y: r.y });
    }
    // A village gets a car or a walker or two as well.
    const count = Math.min(max, starts.length < 3 ? 0 : Math.ceil(starts.length / perAgent));
    const routes: Route[] = [];
    // Who is on which tile inside the map, half a tile of driving at a time
    // over a whole period: the bitmask of the headings there. Cars meeting
    // head-on keep to their own lanes; any other pair on one tile would overlap.
    const ids = new Map<string, number>();
    if (!walkers)
      for (const r of sorted)
        if (inside(r) && net.has(key(r.x, r.y))) ids.set(key(r.x, r.y), ids.size);
    const steps = PERIOD * 2;
    const size = ids.size;
    const taken = walkers ? new Uint8Array(0) : new Uint8Array(steps * size);
    // One trip at half-step resolution, from phase 0: the tile id (or -1
    // outside the map) and heading bit at each half step. A phase that is a
    // whole number of half steps just starts this sequence further on.
    const trace = (route: Route) => {
      const { tiles, clock } = route;
      const n = tiles.length;
      const half = clock![n]! * 2;
      const at = new Int32Array(half);
      const head = new Uint8Array(half);
      let i = 0;
      for (let k = 0; k < half; k++) {
        while (clock![i + 1]! <= k / 2) i++;
        const t = tiles[i]!;
        at[k] = ids.get(key(t.x, t.y)) ?? -1;
        head[k] = 1 << sideOf(t, tiles[(i + 1) % n]!);
      }
      return { at, head };
    };
    for (let i = 0; i < count; i++) {
      const random = createRandom(`${options.seed}:life:${salt}:${i}`);
      const start = starts[Math.floor(random.next() * starts.length)]!;
      const tiles = loop(start, net, random);
      if (tiles.length < 2) continue;
      const phase = random.next() * tiles.length;
      const look = hash53(`${options.seed}:${salt}-look:${i}`) % looks;
      if (walkers || tiles.length > PERIOD) {
        routes.push({ tiles, phase, look });
        continue;
      }
      // Waits at junctions to round the trip up to a divisor of the period.
      const n = tiles.length;
      const trip = TRIPS.find((d) => d >= n)!;
      const junctions: number[] = [];
      tiles.forEach((t, j) => {
        let ways = 0;
        for (const d of STEP) if (net.has(key(t.x + d.x, t.y + d.y))) ways++;
        if (ways >= 3) junctions.push(j);
      });
      // A car waits on the tile before a junction, short of its edge, so it
      // stays clear of the cars crossing.
      const waits = new Array<number>(n).fill(0);
      const stops = junctions.length ? junctions.map((j) => (j - 1 + n) % n) : [0];
      for (const j of stops) waits[j] = (trip - n) / stops.length;
      const clock = [0];
      for (let j = 0; j < n; j++) clock.push(clock[j]! + waits[j]! + 1);
      clock[n] = trip;
      const stop = routes.length % 2 ? STOP_BEHIND : STOP_AT;
      const route: Route = { tiles, phase: 0, look, waits, clock, stop };
      const passes = forkPasses(tiles, net);
      if (passes.length) route.forks = passes;
      const { at, head } = trace(route);
      const half = trip * 2;
      // Half steps from the start of the trip to try, spread round it.
      const first = Math.floor((phase / n) * half);
      let best = first;
      let fewest = Infinity;
      for (let j = 0; j < PHASE_TRIES && fewest > 0; j++) {
        const off = (first + Math.floor((j * half) / PHASE_TRIES)) % half;
        let meets = 0;
        for (let k = 0, q = off; k < steps && meets < fewest; k++) {
          const id = at[q]!;
          if (id >= 0) {
            const h = head[q]!;
            // Opposite headings are bits h and h rotated by two.
            if (taken[k * size + id]! & ~(((h << 2) | (h >> 2)) & 15)) meets++;
          }
          if (++q === half) q = 0;
        }
        if (meets < fewest) {
          fewest = meets;
          best = off;
        }
      }
      route.phase = best / 2;
      for (let k = 0, q = best; k < steps; k++) {
        const id = at[q]!;
        if (id >= 0) taken[k * size + id] = taken[k * size + id]! | head[q]!;
        if (++q === half) q = 0;
      }
      routes.push(route);
    }
    return routes;
  };
  return {
    cars: plan(CAR_ROADS, TILES_PER_CAR, MAX_CARS, options.carLooks, "car", false),
    walkers: plan(WALK_ROADS, TILES_PER_WALKER, MAX_WALKERS, options.walkerLooks, "walker", true),
  };
}

/** A closed loop from `start`: a random drive, then the shortest way back. */
/** Where a loop goes through a fork's widening (see ForkPass). */
function forkPasses(tiles: readonly TilePoint[], net: Network): ForkPass[] {
  const n = tiles.length;
  const piece = (i: number) => {
    const t = tiles[((i % n) + n) % n]!;
    return net.fork(key(t.x, t.y));
  };
  const passes: ForkPass[] = [];
  if (n < 4) return passes;
  for (let i = 0; i < n; i++) {
    const a = [0, 1, 2, 3].map((j) => piece(i + j));
    if (a.some((p) => !p)) continue;
    const [p0, p1, p2, p3] = a as { side: Side; row: number; lane: number }[];
    if (![p1!, p2!, p3!].every((p) => p.side === p0!.side)) continue;
    const line = (p: { row: number; lane: number }, row: number) => p.lane === 1 && p.row === row;
    const last = FORK_ROWS - 1;
    let out: boolean;
    let road: TilePoint;
    let lane: number;
    if (line(p0!, 0) && line(p1!, 1) && line(p2!, last) && p3!.row === last && p3!.lane !== 1) {
      out = true;
      road = tiles[i]!;
      lane = p3!.lane;
    } else if (
      p0!.row === last &&
      p0!.lane !== 1 &&
      line(p1!, last) &&
      line(p2!, 1) &&
      line(p3!, 0)
    ) {
      out = false;
      road = tiles[(i + 3) % n]!;
      lane = p0!.lane;
    } else continue;
    const side = p0!.side;
    const d = STEP[side]!;
    passes.push({
      start: i,
      x: road.x + 0.5 - d.x * 0.5,
      y: road.y + 0.5 - d.y * 0.5,
      side,
      sign: lane === 2 ? 1 : -1,
      out,
    });
  }
  return passes;
}

function loop(start: TilePoint, net: Network, random: ReturnType<typeof createRandom>) {
  const first = net.exits(start, undefined);
  if (first.length === 0) return [start];
  const heading0 = first[Math.floor(random.next() * first.length)]!;
  const path: TilePoint[] = [start];
  let at = start;
  let heading = heading0;
  const wander = WANDER / 2 + Math.floor(random.next() * (WANDER / 2));
  for (let n = 0; n < wander; n++) {
    at = { x: at.x + STEP[heading]!.x, y: at.y + STEP[heading]!.y };
    path.push(at);
    const ahead = net.exits(at, heading);
    if (ahead.length === 0) return [start];
    // Straight on twice as often as any turn.
    const weights = ahead.map((s) => (s === heading ? 2 : 1));
    let roll = random.next() * weights.reduce((a, b) => a + b, 0);
    let next = ahead[0]!;
    for (let k = 0; k < ahead.length; k++) {
      roll -= weights[k]!;
      if (roll < 0) {
        next = ahead[k]!;
        break;
      }
    }
    heading = next;
  }
  // Back to the start, arriving so that it may set off the way it first did.
  const back = wayBack(at, heading, start, heading0, net);
  if (!back) return [start];
  return [...path, ...back];
}

/**
 * The tiles after `from` (left toward `heading`) up to, not including,
 * `goal`, entered so that `leave` is a way out of it. Breadth first over
 * (tile, heading), so the way is the shortest; null if there is none.
 */
function wayBack(
  from: TilePoint,
  heading: Side,
  goal: TilePoint,
  leave: Side,
  net: Network,
): TilePoint[] | null {
  const prev = new Map<number, number | null>();
  const queue: { t: TilePoint; h: Side; d: number }[] = [];
  const first = { x: from.x + STEP[heading]!.x, y: from.y + STEP[heading]!.y };
  prev.set(state(first, heading), null);
  queue.push({ t: first, h: heading, d: 0 });
  for (let q = 0; q < queue.length; q++) {
    const { t, h, d } = queue[q]!;
    if (t.x === goal.x && t.y === goal.y && net.exits(t, h).includes(leave)) {
      const out: TilePoint[] = [];
      for (let k: number | null = state(t, h); k !== null; k = prev.get(k) ?? null)
        out.push(stateTile(k));
      out.reverse();
      // The goal itself is the route's first tile.
      return out.slice(0, -1);
    }
    if (d >= MAX_RETURN) continue;
    for (const s of net.exits(t, h)) {
      const n = { x: t.x + STEP[s]!.x, y: t.y + STEP[s]!.y };
      const k = state(n, s);
      if (prev.has(k)) continue;
      prev.set(k, state(t, h));
      queue.push({ t: n, h: s, d: d + 1 });
    }
  }
  return null;
}

/** Where an agent is: a world point (fractional tiles) and which way it faces. */
export interface AgentPose {
  x: number;
  y: number;
  /** World side it moves toward (0 = +x, 1 = +y, 2 = -x, 3 = -y). */
  heading: Side;
  /** The tile it is in, the front-most of the two it straddles. */
  tile: TilePoint;
}

const sideOf = (from: TilePoint, to: TilePoint): Side =>
  to.x > from.x ? 0 : to.y > from.y ? 1 : to.x < from.x ? 2 : 3;

/**
 * The pose of the agent on `route` after `t` seconds at `speed` tiles a second.
 * It keeps `lane` tiles to the right of the line through the tile centres
 * (right-hand traffic; walkers use a pavement's distance). It enters a tile at
 * the middle of an edge, turns at the centre and leaves at the middle of the next
 * edge, so on a bend it cuts the corner like a car keeping its lane.
 */
export function poseAt(route: Route, t: number, speed: number, lane: number): AgentPose {
  const n = route.tiles.length;
  const { clock, waits } = route;
  const trip = clock ? clock[n]! : n;
  const s = (((route.phase + t * speed) % trip) + trip) % trip;
  let i: number;
  let f: number;
  if (clock && waits) {
    // The tile entered last, then how far into it after the wait at its edge.
    let lo = 0;
    let hi = n - 1;
    while (lo < hi) {
      const mid = (lo + hi + 1) >> 1;
      if (clock[mid]! <= s) lo = mid;
      else hi = mid - 1;
    }
    i = lo;
    // It drives to its stop, waits, then drives on.
    const local = s - clock[i]!;
    const w = waits[i]!;
    const at = route.stop ?? STOP_AT;
    f = local < at ? local : local < at + w ? at : local - w;
    f = Math.min(0.999999, Math.max(0.000001, f));
  } else {
    i = Math.floor(s);
    f = s - i;
  }
  const at = route.tiles[i]!;
  const prev = route.tiles[(i - 1 + n) % n]!;
  const next = route.tiles[(i + 1) % n]!;
  const hin = sideOf(prev, at);
  const hout = sideOf(at, next);
  const right = (h: Side) => STEP[(h + 1) % 4]!;
  const cx = at.x + 0.5;
  const cy = at.y + 0.5;
  // Entry and exit points on the tile's edges, in the lane.
  const ri = right(hin);
  const ro = right(hout);
  const entry = {
    x: cx - STEP[hin]!.x * 0.5 + ri.x * lane,
    y: cy - STEP[hin]!.y * 0.5 + ri.y * lane,
  };
  const exit = {
    x: cx + STEP[hout]!.x * 0.5 + ro.x * lane,
    y: cy + STEP[hout]!.y * 0.5 + ro.y * lane,
  };
  let x: number;
  let y: number;
  let heading: Side;
  if (hout === hin) {
    x = entry.x + (exit.x - entry.x) * f;
    y = entry.y + (exit.y - entry.y) * f;
    heading = hin;
  } else if (hout === (hin + 2) % 4) {
    // Turning round: across the road to the other lane, side-on in the middle.
    if (f < 1 / 3) {
      const g = f * 3;
      x = entry.x + STEP[hin]!.x * 0.5 * g;
      y = entry.y + STEP[hin]!.y * 0.5 * g;
      heading = hin;
    } else if (f < 2 / 3) {
      const g = (f - 1 / 3) * 3;
      const a = { x: entry.x + STEP[hin]!.x * 0.5, y: entry.y + STEP[hin]!.y * 0.5 };
      const b = { x: exit.x - STEP[hout]!.x * 0.5, y: exit.y - STEP[hout]!.y * 0.5 };
      x = a.x + (b.x - a.x) * g;
      y = a.y + (b.y - a.y) * g;
      heading = ((hin + 3) % 4) as Side;
    } else {
      const g = (f - 2 / 3) * 3;
      const b = { x: exit.x - STEP[hout]!.x * 0.5, y: exit.y - STEP[hout]!.y * 0.5 };
      x = b.x + (exit.x - b.x) * g;
      y = b.y + (exit.y - b.y) * g;
      heading = hout;
    }
  } else {
    // A bend: to the crossing of the two lanes, then out.
    const corner = { x: cx + (ri.x + ro.x) * lane, y: cy + (ri.y + ro.y) * lane };
    if (f < 0.5) {
      x = entry.x + (corner.x - entry.x) * f * 2;
      y = entry.y + (corner.y - entry.y) * f * 2;
      heading = hin;
    } else {
      x = corner.x + (exit.x - corner.x) * (f - 0.5) * 2;
      y = corner.y + (exit.y - corner.y) * (f - 0.5) * 2;
      heading = hout;
    }
  }
  if (route.forks)
    for (const pass of route.forks) {
      const into = (i - pass.start + n) % n;
      if (into > 3) continue;
      // Along the pass (four tiles of route) onto the fork's three rows.
      const along = ((into + f) * FORK_ROWS) / 4;
      const fs = pass.out ? along : FORK_ROWS - along;
      const d = STEP[pass.side]!;
      const q = STEP[(pass.side + 1) % 4]!;
      const c = pass.sign * forkOffset(fs);
      heading = (pass.out ? pass.side : (pass.side + 2) % 4) as Side;
      const r = right(heading);
      x = pass.x + d.x * fs + q.x * c + r.x * lane;
      y = pass.y + d.y * fs + q.y * c + r.y * lane;
      break;
    }
  return { x, y, heading, tile: at };
}
