import { DECORATION_VARIANT_COUNT, FORK_ROWS } from "@/core/assets";
import type { Decoration, RoadTile } from "@/core/model";
import { hash53 } from "@/core/random";
import { tileKey as key } from "./surroundings";

// Divided avenues (04.3). Out of a large town the avenue is a dual carriageway:
// the avenue's own line becomes a planted median strip, with a carriageway on
// each side of it. Each carriageway is the avenue's own one-tile drawing, so
// the sprite is never stretched (ART_DIRECTION.md §10). Only straight stretches
// are divided, clear of buildings, blocks, water and other roads. At each end
// the avenue forks evenly round the median's nose: the last tile of the line
// stays road and both carriageways turn into it, mirror images of each other.
// A side street that meets the avenue crosses the median. At the map's edge
// the carriageways run on: the land beyond the map (outskirts.ts) continues
// them from the carriageways it finds there.

/** Fewest tiles of a divided stretch, its ends included: two forks and a median between. */
export const DIVIDED_RUN = 2 * FORK_ROWS + 6;
/** Tiles a divided stretch keeps clear of a bend in the avenue. */
const BEND_CLEARANCE = 3;

export interface DividedAvenue {
  /** The carriageways beside the avenue's line: new avenue tiles. */
  roads: { x: number; y: number; main: { x: number; y: number } }[];
  /**
   * The median strip: tiles of the avenue's own line, which stop being road.
   * `main` is the line's tile the strip lies on (the tile itself).
   */
  medians: {
    x: number;
    y: number;
    main: { x: number; y: number };
    /** Tiles from the nearest fork's nose (0 next to it); Infinity where the strip runs on past the map. */
    nose: number;
  }[];
  /** Tiles of the line where a fork's median begins as a nose: road, on mown grass. */
  noses: { x: number; y: number; main: { x: number; y: number } }[];
}

interface Options {
  /** Whether nothing stands on a tile: no building, block, park or water, and level enough. */
  open: (x: number, y: number, main: { x: number; y: number }) => boolean;
  /** Whether the avenue's own tile may be divided (no bridge). */
  dividable: (x: number, y: number) => boolean;
  /** Whether a tile is a bridge's deck (road over water). */
  bridge?: (x: number, y: number) => boolean;
  bounds: { minX: number; minY: number; maxX: number; maxY: number };
}

type Point = { x: number; y: number };

/** The carriageways and median of every long straight stretch of avenue. */
export function divideAvenues(roads: readonly RoadTile[], options: Options): DividedAvenue {
  const { open, dividable, bounds } = options;
  const bridge = options.bridge ?? (() => false);
  const roadAt = new Map(roads.map((r) => [key(r.x, r.y), r]));
  const isRoad = (x: number, y: number) => roadAt.has(key(x, y));
  const isAvenue = (x: number, y: number) => roadAt.get(key(x, y))?.kind === "avenue";
  const out: DividedAvenue = { roads: [], medians: [], noses: [] };
  const claimed = new Set<number>();
  const added = new Set<number>();
  const inside = (x: number, y: number) =>
    x >= bounds.minX && x <= bounds.maxX && y >= bounds.minY && y <= bounds.maxY;
  const carriageway = (c: Point, main: Point) => {
    claimed.add(key(c.x, c.y));
    if (isRoad(c.x, c.y) || added.has(key(c.x, c.y))) return;
    added.add(key(c.x, c.y));
    out.roads.push({ x: c.x, y: c.y, main });
  };

  // Straight runs of the avenue's line along each axis, in a fixed order.
  const line = roads.filter((r) => r.kind === "avenue" && dividable(r.x, r.y));
  const onLine = new Set(line.map((r) => key(r.x, r.y)));
  for (const axis of [0, 1] as const) {
    const [ax, ay] = axis === 0 ? [1, 0] : [0, 1];
    const [px, py] = axis === 0 ? [0, 1] : [1, 0];
    const side = (t: Point, d: number) => ({ x: t.x + d * px, y: t.y + d * py });
    const along = (t: Point, d: number) => ({ x: t.x + d * ax, y: t.y + d * ay });
    /** Carriageways already beside the line where it comes from (a map's edge). */
    const runsOnFrom = (t: Point) => {
      if (isRoad(t.x, t.y)) return false;
      const [a, b] = [side(t, 1), side(t, -1)];
      return isAvenue(a.x, a.y) && isAvenue(b.x, b.y);
    };
    const starts = line
      .filter((r) => !onLine.has(key(r.x - ax, r.y - ay)) && onLine.has(key(r.x + ax, r.y + ay)))
      .sort((a, b) => a.x - b.x || a.y - b.y);
    for (const s of starts) {
      const run: Point[] = [];
      for (let t: Point = s; onLine.has(key(t.x, t.y)); t = along(t, 1)) run.push(t);
      // A bend: the avenue leaves the run sideways near its end.
      const bends = (t: Point) => {
        const [a, b] = [side(t, 1), side(t, -1)];
        return isAvenue(a.x, a.y) || isAvenue(b.x, b.y);
      };
      const first = run[0]!;
      const last = run[run.length - 1]!;
      const fromEdge = runsOnFrom(along(first, -1));
      const toEdge = runsOnFrom(along(last, 1));
      let from = 0;
      let to = run.length;
      if (!fromEdge && bends(first)) from += BEND_CLEARANCE;
      if (!toEdge && bends(last)) to -= BEND_CLEARANCE;
      // A fork is approached along the avenue itself, not straight off another kind of road.
      const before = along(first, -1);
      const after = along(last, 1);
      if (from === 0 && !fromEdge && isRoad(before.x, before.y) && !isAvenue(before.x, before.y))
        from = 1;
      if (to === run.length && !toEdge && isRoad(after.x, after.y) && !isAvenue(after.x, after.y))
        to = run.length - 1;
      // Nor straight off a bridge: the tile on the bank stays a plain avenue,
      // the straight that ramps up to the deck (forks are drawn level).
      if (from === 0 && !fromEdge && bridge(before.x, before.y)) from = 1;
      if (to === run.length && !toEdge && bridge(after.x, after.y)) to = run.length - 1;
      if (to <= from) continue;
      const tiles = run.slice(from, to);
      const state = tiles.map((t): State => {
        const [a, b, a2, b2] = [side(t, 1), side(t, -1), side(t, 2), side(t, -2)];
        if (![a, b].every((q) => inside(q.x, q.y))) return null;
        if ([t, a, b].some((q) => claimed.has(key(q.x, q.y)))) return null;
        const road = [a, b].map((q) => isRoad(q.x, q.y));
        if (!road[0] && !road[1]) {
          if (isRoad(a2.x, a2.y) || isRoad(b2.x, b2.y)) return null;
          return open(a.x, a.y, t) && open(b.x, b.y, t) ? "free" : null;
        }
        // A side street meeting the line: it crosses the median.
        const fits = (q: Point, isRoadHere: boolean, beyond: Point) =>
          isRoadHere ? !isAvenue(q.x, q.y) : open(q.x, q.y, t) && !isRoad(beyond.x, beyond.y);
        return fits(a, road[0]!, a2) && fits(b, road[1]!, b2) ? "cross" : null;
      });
      // A crossing street must not run beside another road.
      state.forEach((st, i) => {
        if (st === "cross" && (state[i - 1] !== "free" || state[i + 1] !== "free")) state[i] = null;
      });
      // Coming in divided from beyond the map's edge, the carriageways go on at
      // least as far as a fork: where the first tile cannot be divided, it is one.
      if (fromEdge && from === 0 && state[0] === null) {
        carriageway(side(first, 1), first);
        carriageway(side(first, -1), first);
        claimed.add(key(first.x, first.y));
      }
      let i = 0;
      while (i < tiles.length) {
        if (state[i] !== "free") {
          i++;
          continue;
        }
        let j = i;
        while (j + 1 < tiles.length && state[j + 1] !== null) j++;
        while (j > i && state[j] !== "free") j--;
        const length = j - i + 1;
        // The ends: a fork, or carriageways that run on past the map's edge.
        const t0 = tiles[i]!;
        const t1 = tiles[j]!;
        const before = along(t0, -1);
        const after = along(t1, 1);
        const joinsStart = from + i === 0 && fromEdge;
        const joinsEnd = from + j === run.length - 1 && toEdge;
        const openStart = joinsStart || !inside(before.x, before.y);
        const openEnd = joinsEnd || !inside(after.x, after.y);
        if (length >= DIVIDED_RUN || joinsStart || joinsEnd) {
          tiles.slice(i, j + 1).forEach((t, k) => {
            // A fork's rows stay road: the pavement widens over them and the
            // median's nose begins on them (FORK_ROWS, the fork's own drawings).
            // They lie level with the fork's first tile, so its drawings are flat.
            const back = openStart ? Infinity : k;
            const ahead = openEnd ? Infinity : length - 1 - k;
            const fork = Math.min(back, ahead) < FORK_ROWS;
            const main = !fork ? t : back <= ahead ? t0 : t1;
            carriageway(side(t, 1), main);
            carriageway(side(t, -1), main);
            claimed.add(key(t.x, t.y));
            if (state[i + k] === "cross") return;
            if (fork) {
              if (Math.min(back, ahead) > 0) out.noses.push({ x: t.x, y: t.y, main });
              return;
            }
            out.medians.push({ x: t.x, y: t.y, main: t, nose: Math.min(back, ahead) - FORK_ROWS });
          });
        }
        i = j + 1;
      }
    }
  }
  return out;
}

type State = "free" | "cross" | null;

/**
 * What grows on a tile of a median: mown grass at the nose of a fork, then low
 * shrubs, then a tree every fourth tile with shrubs here and there between and
 * open grass elsewhere.
 */
export function medianPlanting(
  owner: string,
  t: { x: number; y: number; nose: number },
): Decoration | null {
  if (t.nose < 2) return null;
  const roll = hash53(`${owner}:median:${t.x},${t.y}`);
  // Along the strip x + y counts tiles, whichever axis it runs on.
  const tree = t.nose >= 4 && (t.x + t.y) % 4 === 0;
  if (!tree && roll % 5 >= 2) return null;
  return {
    x: t.x,
    y: t.y,
    kind: tree ? "tree" : "bush",
    variant: Math.floor(roll / 5) % DECORATION_VARIANT_COUNT,
    repoId: "nature",
  };
}
