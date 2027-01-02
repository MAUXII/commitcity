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
  /** Cars only, longer than everyday: tiles from the centre past the nose with room for a person (06.7). */
  reach?: number;
  /**
   * Cars only, long bodies: how far they cut into the corner in a left bend,
   * at the middle of it, so the outer front corner keeps off the pavement
   * corner where people wait (06.7). Only the drawn path: the time round the
   * bend is unchanged.
   */
  hug?: number;
  /** Cars only: where the loop goes through a fork, so the car follows the drawn carriageway's curve. */
  forks?: ForkPass[];
  /**
   * Walkers (06.4): they keep to the pavements and cross a road only along a
   * junction's zebra crossings, square to it: a left turn walks round the far
   * corner over two crossings, a dead end is crossed straight over.
   */
  foot?: boolean;
  /**
   * Walkers only, when below 1: how fast this one walks, as a share of
   * WALKER_SPEED (08.0), so its walk fills its trip instead of a long stand.
   * Its clock counts walker time: a tile takes its length / pace.
   */
  pace?: number;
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
  /**
   * Tiles from a car's centre to its nose, by its look (06.7: a school bus or a
   * lorry is longer than the everyday car the stops are set for). Longer ones
   * stop further back, so their nose stays off the crossing, and keep people
   * further away. Leave out for cars all of one size.
   */
  carNose?: (look: number) => number;
  /** Half a car's width in tiles, by its look (06.7), for `Route.hug`; everyday 0.12 if left out. */
  carHalfWidth?: (look: number) => number;
  /** Road tiles ("x,y") over water: bridges, where no one walks (08.0). */
  bridges?: ReadonlySet<string>;
}

/** Paved road tiles per car, and pavement tiles per walker (TheoTown-like, never a jam). */
const TILES_PER_CAR = 6;
const TILES_PER_WALKER = 3;
const MAX_CARS = 220;
const MAX_WALKERS = 360;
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
const STOP_BEHIND = 0.05;
const PHASE_TRIES = 64;
/**
 * Loops tried for a car whose best phase still shares tiles with the cars
 * before it for more than CLEAR half steps a period (06.3: the longer pak128
 * cars overlapped more often in busy towns).
 */
const LOOP_TRIES = 4;
const CLEAR = 8;
const divisors = (p: number) =>
  Array.from({ length: p }, (_, i) => i + 1).filter((d) => p % d === 0);
/** Trip lengths a car may take: the divisors of PERIOD. */
const TRIPS: readonly number[] = divisors(PERIOD);

/** Tiles a second: a car a little under one, a walker at a stroll. */
export const CAR_SPEED = 0.9;
export const WALKER_SPEED = 0.3;
/** Distance right of the road's centre line, in tiles: a car's lane, a pavement. */
export const CAR_LANE = 0.16;
export const WALKER_LANE = 0.41;
/**
 * Walkers keep the cars' period too (06.4), counted in tiles walked: the same
 * stretch of time, so where they cross the road repeats with the traffic and a
 * car can be planned to stop for them.
 */
const WALK_PERIOD = Math.round((PERIOD * WALKER_SPEED) / CAR_SPEED);
const WALK_TRIPS: readonly number[] = divisors(WALK_PERIOD);
/** Car-time per unit of walker-time. */
const WALK_RATIO = PERIOD / WALK_PERIOD;
/** Half the width of a street between its pavements, in tiles. */
const CARRIAGEWAY = 0.32;
/** How far onto a tile a walker waits at the kerb before crossing. */
const WALKER_STOP = 0.08;
/** Tiles from a car's centre past its nose, with room for a person. */
const CAR_REACH = 0.33;
/** The nose of the everyday car that STOP_AT and CAR_REACH are set for, in tiles. */
const CAR_NOSE = 0.27;
/**
 * How far from a left bend's corner a body's outer corner may reach (06.7):
 * people wait on the far pavement, about 0.91 tiles from that corner.
 */
const BEND_CLEAR = 0.8;

/**
 * How far into a left bend (radius 0.5 + CAR_LANE round the tile's corner) a
 * body must cut so that its outer front corner stays within BEND_CLEAR.
 */
function bendHug(nose: number, halfWidth: number): number {
  const room = BEND_CLEAR * BEND_CLEAR - nose * nose;
  const radius = room > 0 ? Math.sqrt(room) - halfWidth : 0;
  return Math.max(0, 0.5 + CAR_LANE - radius);
}
/** How deep a junction's zebra crossing is, from the tile's edge, in tiles. */
const ZEBRA = 0.15;
/** Driving time a walker leaves clear before and after a car, either side. */
const WALK_MARGIN = 0.4;
/** Spare time on a walker's trip, for waiting at kerbs: a share of the walk, and per crossing in tiles walked. */
const WALK_SPARE = 0.3;
const WALK_SPARE_STOP = 2;
/**
 * Loops tried for a walker that would stand still longer than WALK_CLEAR, in
 * tiles of walker time (about 30 s), keeping the one with the shortest stand (08.0).
 */
const WALK_TRIES = 8;
const WALK_CLEAR = 9;
/**
 * A walker's longest wait (tiles of walker time, about a minute) past which it takes another loop even
 * if a crossing the cars stop at is then left with no one going over it.
 */
const WALK_STUCK = 18;
/** Kerb wait a walker's pace leaves room for, on average, in tiles of walker time (08.0). */
const KERB_GUESS = 1.5;
/** The slowest a walker walks, as a share of WALKER_SPEED (08.0). */
export const PACE_MIN = 0.72;
/** The longest a walker waits at a kerb, in tiles of walker time (about 12 s); pauses on the pavement take half. */
export const MAX_PAUSE = 3.6;
/**
 * How long a car waits at the line before a crossing for people to cross, in
 * tiles of driving time (06.5: braking and pulling away take SMOOTH of it, so
 * it stands still long enough for someone to cross in front).
 */
const CROSSING_WAIT = 4;
/**
 * A car stops for people at the busiest of the crossings on its loop, at most
 * this many (06.5): stopping at every crossing people use left most stops
 * with no one crossing.
 */
const MAX_STANDS = 2;
/**
 * Cars change speed gradually (06.5): where a car is, is the average of where
 * it would be with sudden stops and starts over this much driving time round
 * the moment. So it brakes over SMOOTH before a stop and pulls away over SMOOTH
 * after, and slows down into a tight bend and picks up again after it.
 */
const SMOOTH = 1.2;
/** How soon after a car has stopped a walker steps out in front of it, in driving time. */
const STEP_OUT = 0.4;
/**
 * The longest a walker waits at the kerb for a car to stop for them, in
 * driving time (06.5: 30 -> 45, as cars now stop only where people cross).
 */
const KERB_PATIENCE = 45;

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
  // People keep off bridges (08.0): a deck has no pavement, only its parapets,
  // so they walked along the parapets and crossed over at its end.
  const bridges = options.bridges ?? new Set<string>();
  const onFoot = (r: RoadTile) =>
    WALK_ROADS.has(r.kind ?? "street") && inside(r) && !bridges.has(key(r.x, r.y));
  // Stable order whatever order the roads came in.
  const sorted = [...roads].sort((a, b) => a.y - b.y || a.x - b.x);
  const roadKeys = new Set(sorted.map((r) => key(r.x, r.y)));
  const walkable = new Set(sorted.filter((r) => onFoot(r)).map((r) => key(r.x, r.y)));
  const ways = (set: ReadonlySet<string>, t: TilePoint) =>
    STEP.filter((d) => set.has(key(t.x + d.x, t.y + d.y))).length;
  /** A junction with pavements, where people cross. */
  const crossable = (t: TilePoint) => walkable.has(key(t.x, t.y)) && ways(roadKeys, t) >= 3;
  // The crossings people's loops go over (06.5): a walker's loop is the same
  // whatever the traffic (only its waits at kerbs change), so it is known
  // before the cars are planned, and cars stop only where people cross.
  const demand = new Map<string, number>();
  /** The crossings of one loop, with how often it goes over each. */
  const crossingsOf = (tiles: readonly TilePoint[]) => {
    const out = new Map<string, number>();
    const n = tiles.length;
    if (n < 2) return out;
    tiles.forEach((t, j) => {
      for (const c of footCrossings(
        tiles[(j - 1 + n) % n]!,
        t,
        tiles[(j + 1) % n]!,
        roadKeys,
        WALKER_LANE,
      ))
        out.set(c.key, (out.get(c.key) ?? 0) + 1);
    });
    return out;
  };
  /** Each walker's first loop's crossings, the ones counted in `demand`. */
  const firstCrossings: Map<string, number>[] = [];
  {
    const net = roadNetwork(sorted, onFoot, false);
    const starts = startsOf(sorted, net, inside);
    const count = agentCount(starts.length, TILES_PER_WALKER, MAX_WALKERS);
    for (let i = 0; i < count; i++) {
      const random = createRandom(`${options.seed}:life:walker:${i}`);
      const start = starts[Math.floor(random.next() * starts.length)]!;
      const own = crossingsOf(loop(start, net, random));
      firstCrossings[i] = own;
      for (const [k, m] of own) demand.set(k, (demand.get(k) ?? 0) + m);
    }
  }
  const plan = (
    kinds: ReadonlySet<RoadKind>,
    perAgent: number,
    max: number,
    looks: number,
    salt: string,
    /** Walkers stay in town, off roads past the map's edge, and ignore one-way rules. */
    walkers: boolean,
    /** Walkers: when cars are on each crossing (`carCrossings`), so people cross in front of stopped cars or in a gap. */
    traffic?: Traffic,
  ): Route[] => {
    const net = roadNetwork(
      sorted,
      (r) => (walkers ? onFoot(r) : kinds.has(r.kind ?? "street") && near(r)),
      !walkers,
    );
    const starts = startsOf(sorted, net, inside);
    const count = agentCount(starts.length, perAgent, max);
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
    // outside the map), heading bits and the headings it may share the tile
    // with at each half step. A phase that is a whole number of half steps
    // just starts this sequence further on. A car going straight or turning
    // right keeps to its lane, beside oncoming cars; one turning left or
    // round crosses the oncoming lane (06.3: it swings through on an arc), so
    // it holds both its headings and shares the tile with no one.
    const trace = (route: Route) => {
      const { tiles, clock } = route;
      const n = tiles.length;
      const half = clock![n]! * 2;
      const at = new Int32Array(half);
      const head = new Uint8Array(half);
      const allow = new Uint8Array(half);
      let i = 0;
      for (let k = 0; k < half; k++) {
        while (clock![i + 1]! <= k / 2) i++;
        // Where it is with gradual braking and pulling away (06.5).
        const p = carProgress(route, k / 2);
        const j = p === null ? i : ((Math.floor(p) % n) + n) % n;
        const t = tiles[j]!;
        at[k] = ids.get(key(t.x, t.y)) ?? -1;
        const hin = sideOf(tiles[(j - 1 + n) % n]!, t);
        const hout = sideOf(t, tiles[(j + 1) % n]!);
        const crosses = hout === (hin + 3) % 4 || hout === (hin + 2) % 4;
        head[k] = crosses ? (1 << hin) | (1 << hout) : 1 << hout;
        allow[k] = crosses ? 0 : 1 << ((hout + 2) % 4);
      }
      return { at, head, allow };
    };
    // One car's loop from a random start, its waits and the phase that meets
    // the cars before it least: the meetings (half steps sharing a tile).
    const attempt = (
      random: ReturnType<typeof createRandom>,
      look: number,
      odd: boolean,
      /** Meetings of the best loop so far: a phase must beat it to count, so a worse loop stops early. */
      bound: number,
    ) => {
      const start = starts[Math.floor(random.next() * starts.length)]!;
      const tiles = loop(start, net, random);
      if (tiles.length < 2) return null;
      const phase = random.next() * tiles.length;
      if (walkers) {
        // The longest this walker stands still on its loop (08.0): one that
        // would wait minutes for a gap in a busy road takes another loop.
        const route = footRoute(tiles, phase, look, roadKeys, traffic, bound);
        if (!route) return null;
        return { route, fewest: Math.max(0, ...(route.waits ?? [0])), trace: null };
      }
      if (tiles.length > PERIOD)
        return { route: { tiles, phase, look } as Route, fewest: 0, trace: null };
      // Waits at junctions to round the trip up to a divisor of the period.
      const n = tiles.length;
      // A car that stops for people at a crossing (06.4) needs the time for it.
      const trip = TRIPS.find((d) => d >= n + (odd ? 0 : CROSSING_WAIT))!;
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
      // Long stops at the line before crossings people use, spread round the
      // loop, so that someone can cross in front of the waiting car (06.4);
      // the rest of the spare time evenly at every junction.
      let spare = trip - n;
      const weight = (j: number) => {
        const c = tiles[(j + 1) % n]!;
        return demand.get(crossingKey(c, (sideOf(tiles[j]!, c) + 2) % 4)) ?? 0;
      };
      // Only crossings people walk over (06.5), so a car seldom stops for no one.
      const zebras = odd
        ? []
        : stops.filter((j) => {
            const c = tiles[(j + 1) % n]!;
            return crossable(c) && weight(j) > 0;
          });
      // The busiest few, in route order.
      const keep = new Set(
        [...zebras].sort((a, b) => weight(b) - weight(a) || a - b).slice(0, MAX_STANDS),
      );
      const busiest = zebras.filter((j) => keep.has(j));
      const long = Math.min(busiest.length, Math.floor(spare / CROSSING_WAIT));
      for (let k = 0; k < long; k++) {
        const j = busiest[Math.floor(((k + 0.5) * busiest.length) / long)]!;
        waits[j] = waits[j]! + CROSSING_WAIT;
        spare -= CROSSING_WAIT;
      }
      for (const j of stops) waits[j] = waits[j]! + spare / stops.length;
      const clock = [0];
      for (let j = 0; j < n; j++) clock.push(clock[j]! + waits[j]! + 1);
      clock[n] = trip;
      // A longer body stops further back, its nose at an everyday car's.
      const longer = options.carNose ? Math.max(0, options.carNose(look) - CAR_NOSE) : 0;
      const stop = odd ? STOP_BEHIND : STOP_AT - longer;
      const route: Route = { tiles, phase: 0, look, waits, clock, stop };
      if (longer > 0) route.reach = CAR_REACH + longer;
      const hug = bendHug(
        options.carNose?.(look) ?? CAR_NOSE,
        options.carHalfWidth?.(look) ?? 0.12,
      );
      if (hug > 0) route.hug = hug;
      const passes = forkPasses(tiles, net);
      if (passes.length) route.forks = passes;
      const traced = trace(route);
      const { at, allow } = traced;
      const half = trip * 2;
      // Half steps from the start of the trip to try, spread round it.
      const first = Math.floor((phase / n) * half);
      let best = first;
      let fewest = bound;
      for (let j = 0; j < PHASE_TRIES && fewest > 0; j++) {
        const off = (first + Math.floor((j * half) / PHASE_TRIES)) % half;
        let meets = 0;
        for (let k = 0, q = off; k < steps && meets < fewest; k++) {
          const id = at[q]!;
          if (id >= 0 && taken[id * steps + k]! & ~allow[q]!) meets++;
          if (++q === half) q = 0;
        }
        if (meets < fewest) {
          fewest = meets;
          best = off;
        }
      }
      route.phase = best / 2;
      return { route, fewest, trace: traced };
    };
    const keepsDemand = (i: number, tiles: readonly TilePoint[]) => {
      const first = firstCrossings[i];
      if (!first) return true;
      const next = crossingsOf(tiles);
      for (const [k, m] of first) if (demand.get(k)! - m + (next.get(k) ?? 0) <= 0) return false;
      return true;
    };
    for (let i = 0; i < count; i++) {
      const look = hash53(`${options.seed}:${salt}-look:${i}`) % looks;
      const odd = routes.length % 2 === 1;
      // A car whose best phase still meets others takes another loop, up to
      // LOOP_TRIES in all, and drives the one meeting them least (06.3).
      type Chosen = NonNullable<ReturnType<typeof attempt>> & { a: number };
      let chosen: Chosen | null = null;
      // Walkers (08.0): the best loop that keeps every crossing the cars stop
      // at for the first one with someone going over it (`demand`), and the
      // best of all, taken only if the first would stand over a minute.
      let any: Chosen | null = null;
      const tries = walkers ? WALK_TRIES : LOOP_TRIES;
      for (let a = 0; a < tries; a++) {
        const seed = a
          ? `${options.seed}:life:${salt}:${i}:${a}`
          : `${options.seed}:life:${salt}:${i}`;
        const bound = Math.min(chosen?.fewest ?? Infinity, any?.fewest ?? Infinity);
        const got = attempt(createRandom(seed), look, odd, walkers ? Infinity : bound);
        if (got && (!chosen || got.fewest < chosen.fewest)) {
          if (!walkers || a === 0 || keepsDemand(i, got.route.tiles)) chosen = { ...got, a };
          else if (!any || got.fewest < any.fewest) any = { ...got, a };
        }
        if (chosen && chosen.fewest <= (walkers ? WALK_CLEAR : CLEAR)) break;
      }
      if (any && (!chosen || (chosen.fewest > WALK_STUCK && any.fewest < chosen.fewest)))
        chosen = any;
      if (!chosen) continue;
      if (walkers && chosen.a > 0) {
        for (const [k, m] of firstCrossings[i] ?? []) demand.set(k, demand.get(k)! - m);
        for (const [k, m] of crossingsOf(chosen.route.tiles))
          demand.set(k, (demand.get(k) ?? 0) + m);
      }
      const { route, trace: traced } = chosen;
      if (traced) {
        const { at, head } = traced;
        const half = route.clock![route.tiles.length]! * 2;
        for (let k = 0, q = route.phase * 2; k < steps; k++) {
          const id = at[q]!;
          if (id >= 0) taken[id * steps + k] = taken[id * steps + k]! | head[q]!;
          if (++q === half) q = 0;
        }
      }
      routes.push(route);
    }
    return routes;
  };
  const cars = plan(CAR_ROADS, TILES_PER_CAR, MAX_CARS, options.carLooks, "car", false);
  // People cross where no car will drive over them: in front of a car waiting
  // at its stop line, or in a gap in the traffic (06.4).
  const traffic = carCrossings(cars, roadKeys, walkable, crossable);
  const walkers = plan(
    WALK_ROADS,
    TILES_PER_WALKER,
    MAX_WALKERS,
    options.walkerLooks,
    "walker",
    true,
    traffic,
  );
  return { cars, walkers };
}

/** The road tiles ("x,y") laid over water: bridges (08.0: no one walks on them). */
export function bridgeTiles(
  ground: readonly { x: number; y: number; kind: string }[],
  roads: readonly RoadTile[],
): Set<string> {
  const water = new Set(ground.filter((g) => g.kind === "water").map((g) => key(g.x, g.y)));
  return new Set(roads.map((r) => key(r.x, r.y)).filter((k) => water.has(k)));
}

/** Road tiles inside the map where an agent can start: in a stable order, once each. */
function startsOf(
  sorted: readonly RoadTile[],
  net: Network,
  inside: (t: TilePoint) => boolean,
): TilePoint[] {
  const seen = new Set<string>();
  const starts: TilePoint[] = [];
  for (const r of sorted) {
    const k = key(r.x, r.y);
    if (seen.has(k) || !inside(r) || !net.has(k)) continue;
    seen.add(k);
    if (net.exits(r, undefined).length) starts.push({ x: r.x, y: r.y });
  }
  return starts;
}

/** How many agents go round a network with `starts` start tiles; a village gets one or two as well. */
function agentCount(starts: number, perAgent: number, max: number): number {
  return Math.min(max, starts < 3 ? 0 : Math.ceil(starts / perAgent));
}

/** A crossing: one arm of a junction tile (side 0–3), or straight over a dead end (4). */
const crossingKey = (t: TilePoint, side: number) => `${t.x},${t.y},${side}`;

/**
 * How long a walker's way through a tile is, in tiles (06.4): one straight on,
 * round the inside corner on a right turn, and on a left turn (or turning round)
 * along the pavement to the corner and over the road, square to it.
 */
function footLength(hin: Side, hout: Side, lane: number): number {
  if (hout === hin) return 1;
  if (hout === (hin + 1) % 4) return (Math.PI / 2) * (0.5 - lane);
  return 1 + 2 * lane;
}

/**
 * Where a walker going from `prev` through `at` to `next` is on the road: the
 * crossings and how far along its way through the tile it steps onto and off
 * each one. Going straight on (or turning left) it crosses the side road on its
 * right; turning left it then crosses the road ahead; at a dead end it crosses
 * the road itself. A side without a road is pavement.
 */
function footCrossings(
  prev: TilePoint,
  at: TilePoint,
  next: TilePoint,
  open: ReadonlySet<string>,
  lane: number,
): { key: string; from: number; to: number }[] {
  const hin = sideOf(prev, at);
  const hout = sideOf(at, next);
  const out: { key: string; from: number; to: number }[] = [];
  const has = (s: number) => open.has(key(at.x + STEP[s]!.x, at.y + STEP[s]!.y));
  const left = hout === (hin + 3) % 4;
  if (hout === hin || left) {
    const r = (hin + 1) % 4;
    if (has(r))
      out.push({ key: crossingKey(at, r), from: 0.5 - CARRIAGEWAY, to: 0.5 + CARRIAGEWAY });
  }
  if (left && has(hin))
    out.push({
      key: crossingKey(at, hin),
      from: 0.5 + 2 * lane - CARRIAGEWAY,
      to: 0.5 + 2 * lane + CARRIAGEWAY,
    });
  if (hout === (hin + 2) % 4)
    out.push({
      key: crossingKey(at, 4),
      from: 0.5 + lane - CARRIAGEWAY,
      to: 0.5 + lane + CARRIAGEWAY,
    });
  return out;
}

/**
 * A walker's loop on the traffic's period (06.4). The trip lasts a divisor of
 * WALK_PERIOD, a little longer than the walk, and the spare time is spent
 * waiting at the kerb: at each crossing the walker waits until no car will
 * drive over the crossing while they are on it (a car waiting at its stop line
 * stays clear of it), so people cross in front of the stopped cars or in a gap.
 * Over a whole period, since the traffic does not repeat with the walk.
 */
function footRoute(
  tiles: TilePoint[],
  start: number,
  look: number,
  open: ReadonlySet<string>,
  traffic: Traffic | undefined,
  /** Give up (null) as soon as the walker would stand still longer than this, in walker time. */
  bound = Infinity,
): Route | null {
  const n = tiles.length;
  if (n < 2) return { tiles, phase: start, look, foot: true };
  const lengths = tiles.map((t, i) =>
    footLength(sideOf(tiles[(i - 1 + n) % n]!, t), sideOf(t, tiles[(i + 1) % n]!), WALKER_LANE),
  );
  const own = tiles.map((t, i) =>
    footCrossings(tiles[(i - 1 + n) % n]!, t, tiles[(i + 1) % n]!, open, WALKER_LANE),
  );
  // Where the walker waits for each crossing, and when it is on the road from
  // there (distances along the way from the start of that tile). Before turning
  // round at a dead end it waits a tile back, clear of a car turning round
  // there, and keeps the end clear for as long as it is on that tile.
  const uturn = (i: number) => own[i]!.length === 1 && own[i]![0]!.key.endsWith(",4");
  // (06.5: also when the tile back has crossings of its own, and across the
  // loop's start: otherwise the walker stood at the dead end's kerb, in the
  // way of a car turning round.)
  const crossing = own.map((list, i) => {
    const next = (i + 1) % n;
    if (uturn(i) && !uturn((i - 1 + n) % n)) return [];
    if (uturn(next) && !uturn(i))
      return [
        ...list,
        { key: own[next]![0]!.key, from: lengths[i]!, to: lengths[i]! + lengths[next]! },
      ];
    return list;
  });
  const total = lengths.reduce((a, b) => a + b, 0);
  const stops = crossing.filter((c) => c.length).length;
  const trip =
    WALK_TRIPS.find((d) => d >= total * (1 + WALK_SPARE) + stops * WALK_SPARE_STOP) ??
    WALK_TRIPS.find((d) => d >= total);
  if (trip === undefined) return { tiles, phase: start, look, foot: true };
  const phase = (start / n) * trip;
  const reps = WALK_PERIOD / trip;
  const all = traffic && stops ? n * reps : n;
  const span = traffic && stops ? WALK_PERIOD : trip;
  const walk = (total * all) / n;
  const kerbs = (stops * all) / n;
  // Waits that keep each crossing clear, walking at `pace` (tiles per tile of
  // walker time) and waiting `idle` at every kerb and `pause` at the pavement
  // tiles picked by `rests`, all in walker time.
  const schedule = (
    pace: number,
    idle: number,
    pause = 0,
    rests?: ReadonlySet<number>,
    limit = Infinity,
  ) => {
    const w = new Array<number>(all).fill(0);
    const spare = span - walk / pace;
    let at = 0;
    let used = 0;
    for (let J = 0; J < all; J++) {
      const i = J % n;
      const list = crossing[i]!.map((c) => ({ key: c.key, from: c.from / pace, to: c.to / pace }));
      const stop = WALKER_STOP / pace;
      if (list.length) {
        const kerb = at + stop;
        /** How long after `go` until each crossing is clear while the walker is on it (0: now). */
        const blocked = (go: number) => {
          let later = 0;
          for (const c of list) {
            const spans = traffic?.moving.get(c.key);
            if (!spans) continue;
            const from = WALK_RATIO * (go + c.from - stop - phase) - WALK_MARGIN;
            const a = ((from % PERIOD) + PERIOD) % PERIOD;
            const b = a + WALK_RATIO * (c.to - c.from) + 2 * WALK_MARGIN;
            const until = busyUntil(spans, a, b);
            if (until >= 0) later = Math.max(later, (until - a) / WALK_RATIO + 1e-6);
          }
          return later;
        };
        let go = kerb + idle;
        // Best of all, in front of a car that has stopped at the line for them.
        const paired =
          traffic && crossInFront(traffic, list[0]!, kerb, phase, (spare - used) / 2, stop);
        if (paired !== null && paired !== undefined && !blocked(paired)) go = paired;
        else
          for (let guard = 0; guard < 64; guard++) {
            const later = blocked(go);
            if (!later) break;
            go += later;
            if (go - kerb > limit) return null;
          }
        w[J] = Math.max(0, Math.min(go - kerb, spare - used));
        used += w[J]!;
      } else if (pause > 0 && rests?.has(J)) {
        w[J] = Math.max(0, Math.min(pause, spare - used));
        used += w[J]!;
      }
      at += w[J]! + lengths[i]! / pace;
    }
    return { w, used, spare };
  };
  // Nobody stands about for minutes (fix 08.0: the time left over, often a
  // fifth of the period, was all spent on one tile). First the pace: each
  // walker walks a little slower, down to PACE_MIN, so that the walk and the
  // kerb waits it needs fill its trip; then any time still left is spread over
  // the kerbs and over short pauses along the pavement, each at most MAX_PAUSE.
  // The pace leaves each kerb about KERB_GUESS of waiting.
  const pace = Math.min(1, Math.max(PACE_MIN, walk / Math.max(walk, span - kerbs * KERB_GUESS)));
  const first = schedule(pace, 0, 0, undefined, bound);
  if (!first) return null;
  let best = first;
  const left = best.spare - best.used;
  if (left > 1e-6) {
    // What the pace could not take: a little longer at the kerbs, and short
    // pauses on pavement tiles (no crossing) spread evenly round the loop.
    const plain: number[] = [];
    for (let J = 0; J < all; J++) if (!crossing[J % n]!.length) plain.push(J);
    const pause = MAX_PAUSE / 2;
    const idle = kerbs ? Math.min(MAX_PAUSE / 2, (0.5 * left) / kerbs) : 0;
    const count = Math.min(plain.length, Math.ceil((left - idle * kerbs) / pause));
    const rests = new Set<number>();
    for (let r = 0; r < count; r++)
      rests.add(plain[Math.floor(((r + 0.5) * plain.length) / count)]!);
    const tried = schedule(
      pace,
      idle,
      Math.min(pause, (left - idle * kerbs) / Math.max(1, count)),
      rests,
    );
    if (tried && tried.used <= tried.spare + 1e-9) best = tried;
  }
  const { w } = best;
  // Whatever is left, standing about on the pavement after the last crossing.
  let rest = best.spare - best.used;
  if (rest > 0) {
    let k = all - 1;
    while (k > 0 && crossing[k % n]!.length) k--;
    w[k] = w[k]! + rest;
    rest = 0;
  }
  const route: Route = {
    tiles: all === n ? tiles : Array.from({ length: all }, (_, J) => tiles[J % n]!),
    phase,
    look,
    waits: w,
    clock: [0],
    stop: WALKER_STOP,
    foot: true,
  };
  if (pace < 1) route.pace = pace;
  for (let J = 0; J < all; J++)
    route.clock!.push(route.clock![J]! + w[J]! + lengths[J % n]! / pace);
  route.clock![all] = span;
  return route;
}

/**
 * When a car is on each crossing a walker may use, over one period of the
 * traffic: sorted, merged spans of driving time from 0 (repeated a period
 * either side, so a span across the period's end is found from both ends).
 * A car is on a junction's crossing while its body is within the zebra's depth
 * of that edge; one waiting at the stop line before a junction is not.
 */
function carCrossings(
  cars: readonly Route[],
  open: ReadonlySet<string>,
  walkable: ReadonlySet<string>,
  junction: (t: TilePoint) => boolean,
): Traffic {
  const ways = (set: ReadonlySet<string>, t: TilePoint) =>
    STEP.filter((d) => set.has(key(t.x + d.x, t.y + d.y))).length;
  const crossable = new Map<string, boolean>();
  const spans = new Map<string, [number, number][]>();
  const stands = new Map<string, [number, number][]>();
  for (const route of cars) {
    const { tiles, clock, waits } = route;
    if (!clock || !waits) continue;
    const n = tiles.length;
    const trip = clock[n]!;
    const stop = route.stop ?? STOP_AT;
    const reps = Math.round(PERIOD / trip);
    /** When the car's centre is `u` tiles into tile I of its route (I may run past either end). */
    const timeAt = (I: number, u: number, late: boolean) => {
      while (u < 0) {
        I--;
        u += 1;
      }
      while (u > 1) {
        I++;
        u -= 1;
      }
      const k = ((I % n) + n) % n;
      const base = Math.floor(I / n) * trip;
      const waited = late ? u >= stop : u > stop;
      // With gradual braking and pulling away (06.5).
      return base + carTimeAt(route, k + u, clock[k]! + u + (waited ? waits[k]! : 0), late);
    };
    tiles.forEach((t, i) => {
      // A long stop at the line before a junction's crossing (CROSSING_WAIT).
      const c = tiles[(i + 1) % n]!;
      if (stop > STOP_BEHIND && waits[i]! >= CROSSING_WAIT && junction(c)) {
        const k = crossingKey(c, (sideOf(t, c) + 2) % 4);
        let list = stands.get(k);
        if (!list) stands.set(k, (list = []));
        // While it stands still, between braking and pulling away (06.5).
        const still = waits[i]! - SMOOTH;
        for (let r = 0; r < reps && still > 0; r++) {
          const a =
            (((clock[i]! + stop + SMOOTH / 2 + r * trip - route.phase) % PERIOD) + PERIOD) % PERIOD;
          list.push([a, a + still]);
        }
      }
      const tk = key(t.x, t.y);
      let use = crossable.get(tk);
      if (use === undefined) {
        // Junctions and ends (and where a pavement ends, so people turn round).
        use = walkable.has(tk) && (ways(open, t) !== 2 || ways(walkable, t) <= 1);
        crossable.set(tk, use);
      }
      if (!use) return;
      const hin = sideOf(tiles[(i - 1 + n) % n]!, t);
      const hout = sideOf(t, tiles[(i + 1) % n]!);
      const reach = route.reach ?? CAR_REACH;
      const bands: [number, number, number][] = [
        [(hin + 2) % 4, -reach, ZEBRA + reach],
        [hout, 1 - ZEBRA - reach, 1 + reach],
        [4, -reach, 1 + reach],
      ];
      // Straight on, the car passes the side roads' crossings a pavement's
      // width away: from above that reads as driving into whoever is on them.
      if (hout === hin)
        for (const side of [(hin + 1) % 4, (hin + 3) % 4])
          bands.push([side, 0.5 - CARRIAGEWAY - reach, 0.5 + CARRIAGEWAY + reach]);
      for (const [side, u0, u1] of bands) {
        const k = crossingKey(t, side);
        let list = spans.get(k);
        if (!list) spans.set(k, (list = []));
        const s0 = timeAt(i, u0, false);
        const s1 = timeAt(i, u1, true);
        for (let r = 0; r < reps; r++) {
          const a = (((s0 + r * trip - route.phase) % PERIOD) + PERIOD) % PERIOD;
          list.push([a, a + s1 - s0]);
        }
      }
    });
  }
  return { moving: mergeSpans(spans), standing: mergeSpans(stands) };
}

/** Where cars are, for walkers to cross safely: see `carCrossings`. */
interface Traffic {
  /** Crossings with a car on them. */
  moving: Map<string, number[]>;
  /** Crossings with a car waiting at the line in front of them. */
  standing: Map<string, number[]>;
}

/** Spans per key as sorted, merged pairs, repeated a period either side. */
function mergeSpans(spans: Map<string, [number, number][]>): Map<string, number[]> {
  const out = new Map<string, number[]>();
  for (const [k, list] of spans) {
    list.sort((p, q) => p[0] - q[0]);
    const merged: number[] = [];
    for (const shift of [-PERIOD, 0, PERIOD])
      for (const [a0, b0] of list) {
        const a = a0 + shift;
        const b = b0 + shift;
        if (merged.length && a <= merged[merged.length - 1]!)
          merged[merged.length - 1] = Math.max(merged[merged.length - 1]!, b);
        else merged.push(a, b);
      }
    out.set(k, merged);
  }
  return out;
}

/**
 * When (in the walker's own time) a walker at the kerb from `kerb` could
 * cross `c` in front of a car standing at its line, stepping out a moment
 * after it has stopped and across before it moves off; null if no car stops
 * there soon enough.
 */
function crossInFront(
  traffic: Traffic,
  c: { key: string; from: number; to: number },
  kerb: number,
  phase: number,
  budget: number,
  stop = WALKER_STOP,
): number | null {
  const stands = traffic.standing.get(c.key);
  if (!stands) return null;
  const onto = c.from - stop;
  const ready = (((WALK_RATIO * (kerb + onto - phase)) % PERIOD) + PERIOD) % PERIOD;
  const across = WALK_RATIO * (c.to - c.from);
  const patience = Math.min(KERB_PATIENCE, WALK_RATIO * budget);
  // The first stand ending after the walker is ready.
  let lo = 0;
  let hi = stands.length / 2;
  while (lo < hi) {
    const mid = (lo + hi) >> 1;
    if (stands[mid * 2 + 1]! <= ready) lo = mid + 1;
    else hi = mid;
  }
  for (let k = lo; k * 2 < stands.length; k++) {
    const a = stands[k * 2]!;
    const b = stands[k * 2 + 1]!;
    const start = Math.max(ready, a + STEP_OUT);
    if (start - ready > patience) return null;
    if (start + across + WALK_MARGIN <= b) return kerb + (start - ready) / WALK_RATIO;
  }
  return null;
}

/** The end of the first span in `spans` (sorted, merged pairs) that meets [a, b], or -1. */
function busyUntil(spans: readonly number[], a: number, b: number): number {
  // The first span ending after a.
  let lo = 0;
  let hi = spans.length / 2;
  while (lo < hi) {
    const mid = (lo + hi) >> 1;
    if (spans[mid * 2 + 1]! <= a) lo = mid + 1;
    else hi = mid;
  }
  if (lo * 2 >= spans.length || spans[lo * 2]! >= b) return -1;
  return spans[lo * 2 + 1]!;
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
  /**
   * Which way it faces to an eighth of a turn, for cars turning a corner (06.3):
   * 0 = +x, 1 = +x+y, 2 = +y, 3 = −x+y, 4 = −x, 5 = −x−y, 6 = −y, 7 = +x−y.
   * Even values are `heading` × 2 except in the middle of a bend.
   */
  facing: number;
  /** The direction it moves in, a unit vector in world tiles. */
  dx: number;
  dy: number;
  /** The tile it is in, the front-most of the two it straddles. */
  tile: TilePoint;
  /** Walkers: standing still at a kerb or pausing (08.0), so the renderer shows them standing, not walking on the spot. */
  still?: boolean;
}

/**
 * Degrees off a road's axis from which a car shows its diagonal drawing. Above
 * the half-way 22.5° so that the gentle swing of a fork's carriageway (at most
 * atan ½ ≈ 26.6°) keeps the straight drawing; a bend sweeps through the
 * diagonal for its middle third.
 */
export const DIAGONAL_FROM = 28;

/** The eighth of a turn (`AgentPose.facing`) nearest a direction, with `DIAGONAL_FROM`. */
export function octantOf(dx: number, dy: number): number {
  const angle = (Math.atan2(dy, dx) * 180) / Math.PI;
  const a = (angle + 360) % 360;
  const axis = Math.round(a / 90) % 4;
  let off = a - axis * 90;
  if (off > 180) off -= 360;
  if (Math.abs(off) < DIAGONAL_FROM) return axis * 2;
  return (axis * 2 + (off > 0 ? 1 : -1) + 8) % 8;
}

const sideOf = (from: TilePoint, to: TilePoint): Side =>
  to.x > from.x ? 0 : to.y > from.y ? 1 : to.x < from.x ? 2 : 3;

/**
 * A car's way round its loop as distance driven against trip time, as it
 * would go with sudden stops and starts (06.5): breakpoints of that piecewise
 * linear function over one trip, with the running integral at each, and the
 * distance to the start of each tile. A right-hand bend's arc is shorter than
 * a tile but takes a tile's time, a left-hand one a little longer.
 */
interface Drive {
  ts: Float64Array;
  xs: Float64Array;
  /** The integral of distance over time from 0 to each breakpoint. */
  gs: Float64Array;
  /** Distance to the start of each tile, and one more for the whole loop. */
  cum: Float64Array;
  trip: number;
}
const driveCache = new WeakMap<Route, Drive>();
function driveOf(route: Route): Drive {
  let d = driveCache.get(route);
  if (d) return d;
  const { tiles, clock, waits } = route;
  const n = tiles.length;
  const stop = route.stop ?? STOP_AT;
  const cum = new Float64Array(n + 1);
  for (let k = 0; k < n; k++) {
    const hin = sideOf(tiles[(k - 1 + n) % n]!, tiles[k]!);
    const hout = sideOf(tiles[k]!, tiles[(k + 1) % n]!);
    const length =
      hout === (hin + 1) % 4
        ? (Math.PI / 2) * (0.5 - CAR_LANE)
        : hout === (hin + 3) % 4
          ? (Math.PI / 2) * (0.5 + CAR_LANE)
          : 1;
    cum[k + 1] = cum[k]! + length;
  }
  const ts: number[] = [];
  const xs: number[] = [];
  for (let k = 0; k < n; k++) {
    const c = clock![k]!;
    const len = cum[k + 1]! - cum[k]!;
    ts.push(c);
    xs.push(cum[k]!);
    if (waits![k]! > 0) {
      ts.push(c + stop, c + stop + waits![k]!);
      xs.push(cum[k]! + stop * len, cum[k]! + stop * len);
    }
  }
  ts.push(clock![n]!);
  xs.push(cum[n]!);
  const gs = new Float64Array(ts.length);
  for (let j = 1; j < ts.length; j++)
    gs[j] = gs[j - 1]! + ((xs[j]! + xs[j - 1]!) / 2) * (ts[j]! - ts[j - 1]!);
  d = { ts: Float64Array.from(ts), xs: Float64Array.from(xs), gs, cum, trip: clock![n]! };
  driveCache.set(route, d);
  return d;
}

/** The integral from 0 to `s` of a car's distance driven with sudden stops and starts. */
function driveIntegral(d: Drive, s: number): number {
  const { ts, xs, gs, cum, trip } = d;
  const L = cum[cum.length - 1]!;
  const m = Math.floor(s / trip);
  const r = s - m * trip;
  let lo = 0;
  let hi = ts.length - 1;
  while (lo < hi) {
    const mid = (lo + hi + 1) >> 1;
    if (ts[mid]! <= r) lo = mid;
    else hi = mid - 1;
  }
  const j = Math.min(lo, ts.length - 2);
  const dt = r - ts[j]!;
  const slope = (xs[j + 1]! - xs[j]!) / (ts[j + 1]! - ts[j]! || 1);
  const g = gs[j]! + xs[j]! * dt + (slope * dt * dt) / 2;
  const G = gs[gs.length - 1]!;
  return m * G + (L * trip * m * (m - 1)) / 2 + g + m * L * r;
}

/** How far a car has driven round its loop at trip time `s`, changing speed gradually. */
function driven(d: Drive, s: number): number {
  return (driveIntegral(d, s + SMOOTH / 2) - driveIntegral(d, s - SMOOTH / 2)) / SMOOTH;
}

/**
 * Where a car is along its route at trip time `s` (tile index plus the way
 * into it, the index maybe off either end of the route): see SMOOTH.
 */
function carProgress(route: Route, s: number): number | null {
  if (route.foot || !route.clock || !route.waits || route.tiles.length < 2) return null;
  const d = driveOf(route);
  const { cum } = d;
  const n = route.tiles.length;
  const L = cum[n]!;
  const x = driven(d, s);
  const lap = Math.floor(x / L);
  const r = x - lap * L;
  let lo = 0;
  let hi = n - 1;
  while (lo < hi) {
    const mid = (lo + hi + 1) >> 1;
    if (cum[mid]! <= r) lo = mid;
    else hi = mid - 1;
  }
  return lap * n + lo + (r - cum[lo]!) / (cum[lo + 1]! - cum[lo]!);
}

/**
 * When a car reaches route progress `p` (the first moment, or the last if it
 * stands there), relative to the start of the trip; `near` is when it would
 * with sudden stops and starts, within SMOOTH of the answer.
 */
function carTimeAt(route: Route, p: number, near: number, late: boolean): number {
  if (route.foot || !route.clock || !route.waits || route.tiles.length < 2) return near;
  const d = driveOf(route);
  const { cum } = d;
  const n = route.tiles.length;
  const lap = Math.floor(p / n);
  const k = Math.floor(p - lap * n);
  const x = lap * cum[n]! + cum[k]! + (p - lap * n - k) * (cum[k + 1]! - cum[k]!);
  let lo = near - SMOOTH;
  let hi = near + SMOOTH;
  for (let j = 0; j < 24; j++) {
    const mid = (lo + hi) / 2;
    const v = driven(d, mid);
    if (late ? v <= x : v < x) lo = mid;
    else hi = mid;
  }
  return late ? lo : hi;
}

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
  let still = false;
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
    // It drives to its stop, waits, then drives on; a walker's way through a
    // tile may be longer or shorter than the tile (footLength).
    const local = s - clock[i]!;
    const w = waits[i]!;
    const pace = route.pace ?? 1;
    const at = (route.stop ?? STOP_AT) / pace;
    const length =
      (route.foot
        ? footLength(
            sideOf(route.tiles[(i - 1 + n) % n]!, route.tiles[i]!),
            sideOf(route.tiles[i]!, route.tiles[(i + 1) % n]!),
            lane,
          )
        : 1) / pace;
    f = (local < at ? local : local < at + w ? at : local - w) / length;
    still = route.foot === true && local >= at && local < at + w;
    if (!route.foot) {
      // Cars brake into their stops and pull away smoothly (06.5).
      const p = carProgress(route, s);
      if (p !== null) {
        const I = Math.floor(p);
        i = ((I % n) + n) % n;
        f = p - I;
      }
    }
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
  // The direction of travel (not yet of unit length).
  let dx: number;
  let dy: number;
  const left = hout === (hin + 3) % 4;
  if (route.foot && (left || hout === (hin + 2) % 4)) {
    // On foot: along the pavement and over the road square to it, never
    // across a junction on the slant (06.4). Turning left, to the far corner
    // and on round it; turning round, to the middle and straight over.
    const d = f * (1 + 2 * lane);
    const fwd = STEP[hin]!;
    const turn = STEP[(hin + 3) % 4]!;
    const first = left ? 0.5 + lane : 0.5;
    const second = left ? Infinity : 0.5 + 2 * lane;
    if (d < first) {
      x = entry.x + fwd.x * d;
      y = entry.y + fwd.y * d;
      heading = hin;
    } else if (d < second) {
      const e = d - first;
      x = entry.x + fwd.x * first + turn.x * e;
      y = entry.y + fwd.y * first + turn.y * e;
      heading = ((hin + 3) % 4) as Side;
    } else {
      const e = d - second;
      const back = STEP[hout]!;
      x = entry.x + fwd.x * 0.5 + turn.x * 2 * lane + back.x * e;
      y = entry.y + fwd.y * 0.5 + turn.y * 2 * lane + back.y * e;
      heading = hout;
    }
    dx = STEP[heading]!.x;
    dy = STEP[heading]!.y;
  } else if (hout === hin) {
    x = entry.x + (exit.x - entry.x) * f;
    y = entry.y + (exit.y - entry.y) * f;
    heading = hin;
    dx = STEP[hin]!.x;
    dy = STEP[hin]!.y;
  } else if (hout === (hin + 2) % 4) {
    // Turning round: a curve across the road to the other lane, side-on in
    // the middle (a cubic Bézier from the entry, pulled toward the tile's
    // middle in both lanes, to the exit).
    const a = { x: entry.x + STEP[hin]!.x * 0.5, y: entry.y + STEP[hin]!.y * 0.5 };
    const b = { x: exit.x - STEP[hout]!.x * 0.5, y: exit.y - STEP[hout]!.y * 0.5 };
    const g = 1 - f;
    x = g * g * g * entry.x + 3 * g * g * f * a.x + 3 * g * f * f * b.x + f * f * f * exit.x;
    y = g * g * g * entry.y + 3 * g * g * f * a.y + 3 * g * f * f * b.y + f * f * f * exit.y;
    dx = g * g * (a.x - entry.x) + 2 * g * f * (b.x - a.x) + f * f * (exit.x - b.x);
    dy = g * g * (a.y - entry.y) + 2 * g * f * (b.y - a.y) + f * f * (exit.y - b.y);
    heading = f < 1 / 3 ? hin : f < 2 / 3 ? (((hin + 3) % 4) as Side) : hout;
  } else {
    // A bend: a quarter circle round the tile's corner on the inside of the
    // turn, so the car swings through the corner instead of pivoting on it,
    // and the two lanes stay their width apart all the way round (06.3).
    const kx = cx + (STEP[hout]!.x - STEP[hin]!.x) * 0.5;
    const ky = cy + (STEP[hout]!.y - STEP[hin]!.y) * 0.5;
    // From the corner to the entry (a) and to the exit (b): equal, at right angles.
    const ax = entry.x - kx;
    const ay = entry.y - ky;
    const bx = exit.x - kx;
    const by = exit.y - ky;
    const phi = (f * Math.PI) / 2;
    const cos = Math.cos(phi);
    const sin = Math.sin(phi);
    // A long body turning left cuts in toward the corner, most at the middle.
    const pull =
      route.hug && hout === (hin + 3) % 4 ? 1 - (route.hug / (0.5 + lane)) * Math.sin(2 * phi) : 1;
    x = kx + (ax * cos + bx * sin) * pull;
    y = ky + (ay * cos + by * sin) * pull;
    dx = -ax * sin + bx * cos;
    dy = -ay * sin + by * cos;
    heading = f < 0.5 ? hin : hout;
  }
  if (route.forks) {
    // Passes are in route order: the last one starting at or before tile i,
    // or the very last (a pass across the route's end).
    const passes = route.forks;
    let lo = -1;
    let hi = passes.length - 1;
    while (lo < hi) {
      const mid = (lo + hi + 1) >> 1;
      if (passes[mid]!.start <= i) lo = mid;
      else hi = mid - 1;
    }
    for (const pass of lo >= 0 ? [passes[lo]!, passes.at(-1)!] : [passes.at(-1)!]) {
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
      // The carriageway's slope: d/ds of the offset, in the direction of travel.
      const t = Math.min(1, Math.max(0, fs / FORK_ROWS));
      const slope = (pass.sign * 6 * t * (1 - t)) / FORK_ROWS;
      const way = pass.out ? 1 : -1;
      dx = (d.x + q.x * slope) * way;
      dy = (d.y + q.y * slope) * way;
      break;
    }
  }
  const length = Math.hypot(dx, dy) || 1;
  dx /= length;
  dy /= length;
  const pose: AgentPose = { x, y, heading, facing: octantOf(dx, dy), dx, dy, tile: at };
  if (still) pose.still = true;
  return pose;
}
