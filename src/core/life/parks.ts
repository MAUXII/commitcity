import type { Decoration, RoadTile } from "@/core/model";
import { createRandom } from "@/core/random";
import type { Side } from "@/core/view";

// People in the parks (Milestone 07.1): strollers on the footpaths of parks and
// squares. Like the street traffic, everything here is a pure function of the
// city and a time in seconds, planned in world space, so a frozen time always
// shows the same scene and turning the view moves nobody.
//
// A stroller walks the park's paths at random on a loop that ends where it
// started. It keeps a little to the right of the path's middle line and follows
// the drawn curve round a bend (scripts/art/parks.ts: a bend is a quarter ring
// round the tile's corner). Where a path ends at what the park is for (the
// water's edge, the sand of a playground, a square's paving) the stroller stops
// there a while, looking at it; where it ends at the street, the stroller goes
// out of the park for a while and comes back.

/** World offsets of the four sides (0 = +x, 1 = +y, 2 = -x, 3 = -y). */
const STEP = [
  { x: 1, y: 0 },
  { x: 0, y: 1 },
  { x: -1, y: 0 },
  { x: 0, y: -1 },
] as const;

/** Tiles a second: an easy stroll, slower than the pavement's 0.3. */
export const STROLL_SPEED = 0.22;
/** Path tiles per stroller, and at most so many in one park. */
const TILES_PER_STROLLER = 2;
const MAX_PER_PARK = 8;
const MAX_STROLLERS = 160;
/** How far right of the path's middle a stroller keeps, in tiles, at most (the path is 0.375 wide). */
const MAX_LANE = 0.1;
/** Tiles walked at random before heading back to the start. */
const WANDER = 24;
/** Seconds stopped at a view (water, sand, a square), and away in the street, at least and at most. */
const LOOK: readonly [number, number] = [6, 16];
const AWAY: readonly [number, number] = [12, 40];
/** Chance of a short stop on any path tile, to look round, and how long, in seconds. */
const PAUSE_CHANCE = 0.12;
const PAUSE: readonly [number, number] = [2, 5];
/** How far short of a path's end a stroller stops to look, in tiles from the tile's middle. */
const LOOK_AT = 0.38;

/** One piece of a stroller's loop. */
type Leg =
  /** A straight walk between two world points. */
  | {
      kind: "line";
      x0: number;
      y0: number;
      x1: number;
      y1: number;
      length: number;
      /** Whether it turns round or stands at its start or end: it eases onto the middle line there. */
      ease0: boolean;
      ease1: boolean;
    }
  /** A quarter circle round (cx, cy) from angle a0 to a1 (radians, world axes). */
  | {
      kind: "arc";
      cx: number;
      cy: number;
      r: number;
      a0: number;
      a1: number;
      length: number;
      ease0: boolean;
      ease1: boolean;
    }
  /** Standing still, facing a side. */
  | { kind: "stand"; x: number; y: number; side: Side; seconds: number }
  /** Out of the park, in the street: not drawn. */
  | { kind: "away"; x: number; y: number; side: Side; seconds: number };

export interface Stroll {
  legs: Leg[];
  /** When each leg starts, in seconds from the loop's start; one more entry for its length. */
  clock: number[];
  /** Where on the loop the stroller is at time 0, in seconds. */
  phase: number;
  /** Which drawing (a walker's clothes). */
  look: number;
  /** Tiles right of the path's middle line. */
  lane: number;
}

export interface StrollPose {
  x: number;
  y: number;
  /** World side it moves toward or looks at. */
  heading: Side;
  /** Whether it is walking (false: standing still). */
  moving: boolean;
  /** Out in the street: not drawn. */
  away: boolean;
}

export interface StrollOptions {
  seed: string;
  walkerLooks: number;
}

const key = (x: number, y: number) => `${x},${y}`;

/**
 * Plans the strollers of every park: footpath decorations (`links` set) that
 * join each other make one walk; a link to a road is a gate, a link to anything
 * else a place worth stopping at.
 */
export function planStrolls(
  decorations: readonly Decoration[],
  roads: readonly RoadTile[],
  options: StrollOptions,
  /** Tiles of open paving where people walk freely: a town square's stone (07.1). */
  squares: readonly { x: number; y: number }[] = [],
): Stroll[] {
  // A path under a centrepiece (a fountain or pavilion on its landing, 07.2)
  // is not walked: the paths into it end there, and people stop to look.
  const standing = new Set(
    decorations.filter((d) => d.links === undefined && d.kind !== "lamp").map((d) => key(d.x, d.y)),
  );
  const paths = new Map<string, Decoration>();
  for (const d of decorations)
    if (d.links !== undefined && !standing.has(key(d.x, d.y))) paths.set(key(d.x, d.y), d);
  const roadSet = new Set(roads.map((r) => key(r.x, r.y)));
  // A square's free paving walks like a path that joins every free neighbour;
  // some of its tiles by the street open onto it.
  const taken = new Set(decorations.map((d) => key(d.x, d.y)));
  const paving = new Set(squares.map((t) => key(t.x, t.y)).filter((k) => !taken.has(k)));
  for (const t of squares) {
    if (!paving.has(key(t.x, t.y))) continue;
    let links = 0;
    STEP.forEach((d, s) => {
      const k = key(t.x + d.x, t.y + d.y);
      if (paving.has(k) || (roadSet.has(k) && (t.x + t.y) % 3 === 0)) links |= 1 << s;
    });
    paths.set(key(t.x, t.y), { x: t.x, y: t.y, kind: SQUARE, variant: 0, repoId: "", links });
  }
  const linked = (d: Decoration, s: number) => ((d.links ?? 0) & (1 << s)) !== 0;
  /** Sides of a path tile that lead on to another path tile. */
  const onward = (d: Decoration) =>
    [0, 1, 2, 3].filter((s) => {
      if (!linked(d, s)) return false;
      const n = paths.get(key(d.x + STEP[s]!.x, d.y + STEP[s]!.y));
      return n !== undefined && linked(n, (s + 2) % 4);
    });
  /** Sides of a path tile where the path ends at something else: a gate or a view. */
  const ends = (d: Decoration) =>
    [0, 1, 2, 3].filter((s) => linked(d, s) && !onward(d).includes(s));

  // Parks as groups of joined path tiles, in a stable order.
  const seen = new Set<string>();
  const parks: Decoration[][] = [];
  const ordered = [...paths.values()].sort((a, b) => a.y - b.y || a.x - b.x);
  for (const start of ordered) {
    if (seen.has(key(start.x, start.y))) continue;
    const group: Decoration[] = [];
    const queue = [start];
    seen.add(key(start.x, start.y));
    while (queue.length) {
      const d = queue.shift()!;
      group.push(d);
      for (const s of onward(d)) {
        const k = key(d.x + STEP[s]!.x, d.y + STEP[s]!.y);
        if (seen.has(k)) continue;
        seen.add(k);
        queue.push(paths.get(k)!);
      }
    }
    parks.push(group);
  }

  const strolls: Stroll[] = [];
  parks.forEach((group, p) => {
    const endCount = group.reduce((n, d) => n + ends(d).length, 0);
    // A path with nowhere to go and nothing to see is a decoration, not a walk.
    if (group.length < 2 && endCount === 0) return;
    const count = Math.min(
      MAX_PER_PARK,
      Math.max(1, Math.round(group.length / TILES_PER_STROLLER)),
    );
    const here: Stroll[] = [];
    for (let i = 0; i < count && strolls.length < MAX_STROLLERS; i++) {
      const random = createRandom(`${options.seed}:park:${p}:${i}`);
      const start = group[random.int(0, group.length - 1)]!;
      const walk = stroll(start, random, options.walkerLooks, {
        paths,
        onward,
        ends,
        gate: (d, s) => roadSet.has(key(d.x + STEP[s]!.x, d.y + STEP[s]!.y)),
      });
      spread(walk, here);
      here.push(walk);
      strolls.push(walk);
    }
  });
  return strolls;
}

/** Phases tried for each stroller, and how close two may come without counting as overlapping, in tiles. */
const PHASE_TRIES = 8;
const APART = 0.14;
/** Seconds sampled, every SAMPLE seconds, when spreading strollers apart. */
const SPAN = 240;
const SAMPLE = 1;

/**
 * Picks the stroller's phase among a few spread round its loop as the one that
 * brings it within APART of the park's earlier strollers least often (07.1
 * review, P2-03: two people could walk merged into one wide figure).
 */
function spread(walk: Stroll, others: readonly Stroll[]) {
  if (!others.length) return;
  const trip = walk.clock[walk.clock.length - 1]!;
  let best = walk.phase;
  let fewest = Infinity;
  for (let k = 0; k < PHASE_TRIES; k++) {
    const phase = (walk.phase + (k * trip) / PHASE_TRIES) % trip;
    const at = { ...walk, phase };
    let hits = 0;
    for (let t = 0; t < SPAN && hits < fewest; t += SAMPLE) {
      const p = strollAt(at, t);
      if (p.away) continue;
      for (const o of others) {
        const q = strollAt(o, t);
        if (!q.away && Math.hypot(p.x - q.x, p.y - q.y) < APART) hits++;
      }
    }
    if (hits < fewest) {
      fewest = hits;
      best = phase;
    }
  }
  walk.phase = best;
}

interface Network {
  paths: ReadonlyMap<string, Decoration>;
  onward: (d: Decoration) => number[];
  ends: (d: Decoration) => number[];
  gate: (d: Decoration, side: number) => boolean;
}

/** A step of the walk: into a path tile, or out to an end of the path on a side. */
type Stop = { tile: Decoration; end?: number };

function stroll(
  start: Decoration,
  random: ReturnType<typeof createRandom>,
  looks: number,
  net: Network,
): Stroll {
  // The walk as a cycle of stops: tiles in order, with ends visited in between.
  const stops: Stop[] = [{ tile: start }];
  let at = start;
  let from = -1;
  /** Just back from an end: walk on before the next. */
  let looked = false;
  for (let n = 0; n < WANDER; n++) {
    const ways = net.onward(at).filter((s) => s !== from);
    const ends = net.ends(at);
    // Ends are worth a detour when reached; otherwise carry on, turning back
    // only at a dead end.
    if (!looked && ends.length && (!ways.length || random.chance(0.5))) {
      stops.push({ tile: at, end: random.pick(ends) });
      stops.push({ tile: at });
      looked = true;
      continue;
    }
    looked = false;
    const options = ways.length ? ways : net.onward(at);
    if (!options.length) {
      if (ends.length) {
        stops.push({ tile: at, end: random.pick(ends) });
        stops.push({ tile: at });
      }
      break;
    }
    // Mostly straight on.
    const straight = options.find((s) => s === (from + 2) % 4);
    const s = straight !== undefined && random.chance(0.6) ? straight : random.pick(options);
    const next = net.paths.get(key(at.x + STEP[s]!.x, at.y + STEP[s]!.y))!;
    stops.push({ tile: next });
    from = (s + 2) % 4;
    at = next;
  }
  // Back to the start the shortest way.
  if (at !== start) {
    const prev = new Map<string, Decoration>();
    const queue = [at];
    prev.set(key(at.x, at.y), at);
    while (queue.length) {
      const d = queue.shift()!;
      if (d === start) break;
      for (const s of net.onward(d)) {
        const k = key(d.x + STEP[s]!.x, d.y + STEP[s]!.y);
        if (prev.has(k)) continue;
        prev.set(k, d);
        queue.push(net.paths.get(k)!);
      }
    }
    const way: Decoration[] = [];
    for (let d = start; d !== at; d = prev.get(key(d.x, d.y))!) way.push(d);
    for (const d of way.reverse()) stops.push({ tile: d });
    // The start is the loop's first stop: it is not repeated at the end.
    stops.pop();
  }
  // The loop comes back into its first tile: no second stop there.
  if (stops.length > 1) {
    const last = stops[stops.length - 1]!;
    if (last.tile === start && last.end === undefined) stops.pop();
  }
  // A walk on a single tile: out to an end and back.
  if (stops.length === 1) {
    const ends = net.ends(start);
    if (ends.length) stops.push({ tile: start, end: random.pick(ends) });
  }

  const lane = MAX_LANE * (0.75 + 0.25 * random.next());
  const legs: Leg[] = [];
  const n = stops.length;
  /** The side from tile a toward tile b, or the end's side. */
  const sideTo = (a: Stop, b: Stop): number | null => {
    if (b.end !== undefined && b.tile === a.tile) return b.end;
    if (a.end !== undefined && a.tile === b.tile) return null;
    for (let s = 0; s < 4; s++)
      if (a.tile.x + STEP[s]!.x === b.tile.x && a.tile.y + STEP[s]!.y === b.tile.y) return s;
    return null;
  };
  for (let i = 0; i < n; i++) {
    const stop = stops[i]!;
    const prev = stops[(i - 1 + n) % n]!;
    const next = stops[(i + 1) % n]!;
    const cx = stop.tile.x + 0.5;
    const cy = stop.tile.y + 0.5;
    if (stop.end !== undefined) {
      const s = stop.end as Side;
      const reach = endReach(stop.tile);
      const x = cx + STEP[s]!.x * reach;
      const y = cy + STEP[s]!.y * reach;
      if (net.gate(stop.tile, s)) {
        const [lo, hi] = AWAY;
        legs.push({ kind: "away", x, y, side: s, seconds: lo + random.next() * (hi - lo) });
      } else {
        const [lo, hi] = LOOK;
        legs.push({ kind: "stand", x, y, side: s, seconds: lo + random.next() * (hi - lo) });
      }
      continue;
    }
    // Where it comes in and goes out: a side of the tile, or (from or to an
    // end on this tile) the point it looked from.
    const inSide = prev.tile === stop.tile ? (prev.end ?? null) : sideTo(stop, prev);
    const outSide = next.tile === stop.tile ? (next.end ?? null) : sideTo(stop, next);
    const edge = (s: number, reach: number) => ({
      x: cx + STEP[s]!.x * reach,
      y: cy + STEP[s]!.y * reach,
    });
    const reach = endReach(stop.tile);
    const inAt =
      inSide === null ? { x: cx, y: cy } : edge(inSide, prev.tile === stop.tile ? reach : 0.5);
    const outAt =
      outSide === null ? { x: cx, y: cy } : edge(outSide, next.tile === stop.tile ? reach : 0.5);
    // A bend is drawn as a quarter ring, also where one of its arms is an end.
    const bend =
      inSide !== null &&
      outSide !== null &&
      (inSide - outSide + 4) % 2 === 1 &&
      bendTile(stop.tile);
    if (
      inSide !== null &&
      inSide === outSide &&
      prev.tile !== stop.tile &&
      next.tile !== stop.tile &&
      bendTile(stop.tile)
    ) {
      // Turning back in a bend: along the ring to its middle and back.
      const other = [0, 1, 2, 3].find((q) => q !== inSide && (stop.tile.links! >> q) & 1)!;
      const kx = cx + (STEP[inSide]!.x + STEP[other]!.x) * 0.5;
      const ky = cy + (STEP[inSide]!.y + STEP[other]!.y) * 0.5;
      const a0 = Math.atan2(inAt.y - ky, inAt.x - kx);
      const far = edge(other, 0.5);
      let a1 = Math.atan2(far.y - ky, far.x - kx);
      while (a1 - a0 > Math.PI) a1 -= 2 * Math.PI;
      while (a1 - a0 < -Math.PI) a1 += 2 * Math.PI;
      const mid = (a0 + a1) / 2;
      const arc = { kind: "arc" as const, cx: kx, cy: ky, r: 0.5, length: Math.PI / 8 };
      legs.push({ ...arc, a0, a1: mid, ease0: false, ease1: true });
      legs.push({ ...arc, a0: mid, a1: a0, ease0: true, ease1: false });
    } else if (bend) {
      // The quarter ring round the corner between the two sides.
      const kx = cx + (STEP[inSide]!.x + STEP[outSide]!.x) * 0.5;
      const ky = cy + (STEP[inSide]!.y + STEP[outSide]!.y) * 0.5;
      const a0 = Math.atan2(inAt.y - ky, inAt.x - kx);
      let a1 = Math.atan2(outAt.y - ky, outAt.x - kx);
      while (a1 - a0 > Math.PI) a1 -= 2 * Math.PI;
      while (a1 - a0 < -Math.PI) a1 += 2 * Math.PI;
      legs.push({
        kind: "arc",
        cx: kx,
        cy: ky,
        r: 0.5,
        a0,
        a1,
        length: Math.PI / 4,
        ease0: prev.tile === stop.tile,
        ease1: next.tile === stop.tile,
      });
    } else {
      const pause = inSide !== null && random.chance(PAUSE_CHANCE);
      const turnsHere =
        pause || inSide === null || outSide === null || (inSide + 2) % 4 !== outSide;
      line(legs, inAt.x, inAt.y, cx, cy, prev.tile === stop.tile || inSide === null, turnsHere);
      if (pause) {
        // A short stop to look round, toward the grass beside the path.
        const [lo, hi] = PAUSE;
        const look = ((inSide + (random.chance(0.5) ? 1 : 3)) % 4) as Side;
        legs.push({
          kind: "stand",
          x: cx,
          y: cy,
          side: look,
          seconds: lo + random.next() * (hi - lo),
        });
      }
      line(legs, cx, cy, outAt.x, outAt.y, turnsHere, next.tile === stop.tile || outSide === null);
    }
  }
  const clock = [0];
  for (const leg of legs) clock.push(clock[clock.length - 1]! + legSeconds(leg));
  const trip = clock[clock.length - 1]!;
  return {
    legs,
    clock,
    phase: random.next() * trip,
    look: random.int(0, looks - 1),
    lane,
  };
}

/** How far from a tile's middle a stroller stops at an end of the path: at the edge on a bend's ring. */
function endReach(d: Decoration) {
  return bendTile(d) ? 0.47 : LOOK_AT;
}

/** Kind of the stand-in path tiles on a square's paving, which are walked straight. */
const SQUARE = "square";

/** Whether a path tile is drawn as a bend: exactly two links, round a corner. */
function bendTile(d: Decoration) {
  if (d.kind === SQUARE) return false;
  const m = d.links ?? 0;
  return m === 3 || m === 6 || m === 12 || m === 9;
}

function line(
  legs: Leg[],
  x0: number,
  y0: number,
  x1: number,
  y1: number,
  ease0: boolean,
  ease1: boolean,
) {
  const length = Math.hypot(x1 - x0, y1 - y0);
  if (length > 1e-9) legs.push({ kind: "line", x0, y0, x1, y1, length, ease0, ease1 });
}

/** Tiles over which a stroller eases from its side of the path onto the middle, where it turns or stops. */
const EASE = 0.15;

function legSeconds(leg: Leg) {
  return leg.kind === "line" || leg.kind === "arc" ? leg.length / STROLL_SPEED : leg.seconds;
}

/** The side a direction in world tiles points toward most. */
function sideOf(dx: number, dy: number): Side {
  if (Math.abs(dx) >= Math.abs(dy)) return dx >= 0 ? 0 : 2;
  return dy >= 0 ? 1 : 3;
}

/** Where a stroller is `t` seconds into the day. */
export function strollAt(stroll: Stroll, t: number): StrollPose {
  const { legs, clock, lane } = stroll;
  const trip = clock[clock.length - 1]!;
  const s = trip > 0 ? (((stroll.phase + t) % trip) + trip) % trip : 0;
  let lo = 0;
  let hi = legs.length - 1;
  while (lo < hi) {
    const mid = (lo + hi + 1) >> 1;
    if (clock[mid]! <= s) lo = mid;
    else hi = mid - 1;
  }
  const leg = legs[lo]!;
  const f = Math.min(
    1,
    Math.max(0, (s - clock[lo]!) / Math.max(1e-9, clock[lo + 1]! - clock[lo]!)),
  );
  if (leg.kind === "stand" || leg.kind === "away")
    return { x: leg.x, y: leg.y, heading: leg.side, moving: false, away: leg.kind === "away" };
  let x: number;
  let y: number;
  let dx: number;
  let dy: number;
  const a = leg.ease0 ? (f * leg.length) / EASE : 1;
  const b = leg.ease1 ? ((1 - f) * leg.length) / EASE : 1;
  const side = lane * Math.min(1, a, b);
  if (leg.kind === "line") {
    dx = (leg.x1 - leg.x0) / leg.length;
    dy = (leg.y1 - leg.y0) / leg.length;
    x = leg.x0 + (leg.x1 - leg.x0) * f;
    y = leg.y0 + (leg.y1 - leg.y0) * f;
  } else {
    const a = leg.a0 + (leg.a1 - leg.a0) * f;
    const turn = Math.sign(leg.a1 - leg.a0);
    x = leg.cx + Math.cos(a) * leg.r;
    y = leg.cy + Math.sin(a) * leg.r;
    dx = -Math.sin(a) * turn;
    dy = Math.cos(a) * turn;
  }
  // Keep right of the middle line: right of (dx, dy) is (−dy, dx).
  return { x: x - dy * side, y: y + dx * side, heading: sideOf(dx, dy), moving: true, away: false };
}
