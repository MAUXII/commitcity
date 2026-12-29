import type { RoadKind, RoadTile } from "@/core/model";
import { createRandom, hash53 } from "@/core/random";
import type { Side, TilePoint } from "@/core/view";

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
}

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
const TILES_PER_CAR = 9;
const TILES_PER_WALKER = 7;
const MAX_CARS = 220;
const MAX_WALKERS = 260;
/** Longest route walked before it closes, in tiles. */
const MAX_ROUTE = 160;

const key = (x: number, y: number) => `${x},${y}`;

/**
 * Plans every car's and walker's loop. A route is a random drive that prefers
 * going straight on, never turns back except at a dead end, and closes when it
 * comes back to its start going the same way; if it does not, the agent drives
 * back along it (on the other side of the road). Roads past the map's edge are
 * part of the network, so cars leave town and come back.
 */
export function planLife(roads: readonly RoadTile[], options: PlanOptions): LifePlan {
  const { bounds } = options;
  const inside = (t: TilePoint) =>
    t.x >= bounds.minX && t.x <= bounds.maxX && t.y >= bounds.minY && t.y <= bounds.maxY;
  const network = (kinds: ReadonlySet<RoadKind>) => {
    const set = new Set<string>();
    const tiles: TilePoint[] = [];
    for (const r of roads) {
      if (!kinds.has(r.kind ?? "street")) continue;
      const k = key(r.x, r.y);
      if (set.has(k)) continue;
      set.add(k);
      tiles.push({ x: r.x, y: r.y });
    }
    // Stable order whatever order the roads came in.
    tiles.sort((a, b) => a.y - b.y || a.x - b.x);
    return { set, tiles };
  };
  const plan = (
    kinds: ReadonlySet<RoadKind>,
    perAgent: number,
    max: number,
    looks: number,
    salt: string,
    /** Walkers stay in town: they keep off roads past the map's edge. */
    townOnly: boolean,
  ): Route[] => {
    const { set, tiles: all } = network(kinds);
    const tiles = townOnly ? all.filter(inside) : all;
    const usable = new Set(tiles.map((t) => key(t.x, t.y)));
    const starts = all.filter(inside).filter((t) => usable.has(key(t.x, t.y)));
    // Only tiles with a neighbour can carry anyone.
    const linked = starts.filter((t) =>
      STEP.some((d) => usable.has(key(t.x + d.x, t.y + d.y)) && set.has(key(t.x + d.x, t.y + d.y))),
    );
    const count = Math.min(max, Math.floor(linked.length / perAgent));
    const routes: Route[] = [];
    for (let i = 0; i < count; i++) {
      const random = createRandom(`${options.seed}:life:${salt}:${i}`);
      const start = linked[Math.floor(random.next() * linked.length)]!;
      const tilesOfRoute = walk(start, usable, random);
      if (tilesOfRoute.length < 2) continue;
      routes.push({
        tiles: tilesOfRoute,
        phase: random.next() * tilesOfRoute.length,
        look: hash53(`${options.seed}:${salt}-look:${i}`) % looks,
      });
    }
    return routes;
  };
  return {
    cars: plan(CAR_ROADS, TILES_PER_CAR, MAX_CARS, options.carLooks, "car", false),
    walkers: plan(WALK_ROADS, TILES_PER_WALKER, MAX_WALKERS, options.walkerLooks, "walker", true),
  };
}

/** A random drive from `start`; returns a closed loop of tiles. */
function walk(
  start: TilePoint,
  roads: ReadonlySet<string>,
  random: ReturnType<typeof createRandom>,
) {
  const exits = (t: TilePoint) =>
    ([0, 1, 2, 3] as Side[]).filter((s) => roads.has(key(t.x + STEP[s]!.x, t.y + STEP[s]!.y)));
  const first = exits(start);
  if (first.length === 0) return [start];
  const heading0 = first[Math.floor(random.next() * first.length)]!;
  const path: TilePoint[] = [start];
  let at = start;
  let heading = heading0;
  for (let n = 0; n < MAX_ROUTE; n++) {
    at = { x: at.x + STEP[heading]!.x, y: at.y + STEP[heading]!.y };
    const options = exits(at);
    const back = ((heading + 2) % 4) as Side;
    const ahead = options.filter((s) => s !== back);
    // Back where it started, heading the way it set off: a closed loop.
    if (at.x === start.x && at.y === start.y && n >= 4) {
      if (ahead.includes(heading0) || options.includes(heading0)) return path;
    }
    path.push(at);
    if (ahead.length === 0) {
      // A dead end: turn round here.
      heading = back;
      continue;
    }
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
  // Not closed: drive back the way it came (the reverse runs on the other side
  // of the road), turning at both ends.
  const back = path.slice(1, -1).reverse();
  return [...path, ...back];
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
  const s = (((route.phase + t * speed) % n) + n) % n;
  const i = Math.floor(s);
  const f = s - i;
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
  return { x, y, heading, tile: at };
}
