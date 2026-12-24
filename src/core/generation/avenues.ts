import { DECORATION_VARIANT_COUNT } from "@/core/assets";
import type { Decoration, RoadTile } from "@/core/model";
import { hash53 } from "@/core/random";
import { tileKey as key } from "./surroundings";

// Divided avenues (04.3). Out of a large town the avenue is a dual carriageway:
// a second carriageway two tiles beside the first, with a planted median strip
// between them. Each carriageway is the avenue's own one-tile drawing, so the
// sprite is never stretched (ART_DIRECTION.md §10). Only straight stretches are
// divided, clear of buildings, blocks, water and other roads; at each end of a
// stretch a short link across the median joins the two carriageways, and a side
// street that meets the avenue from the median's side crosses both. At the
// map's edge the second carriageway runs on: the land beyond the map
// (outskirts.ts) continues it from the carriageway it finds there.

/** Fewest tiles of a divided stretch, links included. */
export const DIVIDED_RUN = 12;
/** Tiles a divided stretch keeps clear of a bend in the avenue. */
const BEND_CLEARANCE = 3;

export interface DividedAvenue {
  /** The second carriageway and the links across the median: new avenue tiles. */
  roads: { x: number; y: number; main: { x: number; y: number } }[];
  /** The median strip between the carriageways. */
  medians: { x: number; y: number; main: { x: number; y: number } }[];
}

interface Options {
  /** Whether nothing stands on a tile: no building, block, park or water, and level enough. */
  open: (x: number, y: number, main: { x: number; y: number }) => boolean;
  /** Whether the avenue's own tile may be divided (no bridge). */
  dividable: (x: number, y: number) => boolean;
  bounds: { minX: number; minY: number; maxX: number; maxY: number };
}

/** The second carriageway and median beside every long straight stretch of avenue. */
export function divideAvenues(roads: readonly RoadTile[], options: Options): DividedAvenue {
  const { open, dividable, bounds } = options;
  const roadAt = new Map(roads.map((r) => [key(r.x, r.y), r]));
  const isRoad = (x: number, y: number) => roadAt.has(key(x, y));
  const isAvenue = (x: number, y: number) => roadAt.get(key(x, y))?.kind === "avenue";
  const out: DividedAvenue = { roads: [], medians: [] };
  const claimed = new Set<number>();
  const inside = (x: number, y: number) =>
    x >= bounds.minX && x <= bounds.maxX && y >= bounds.minY && y <= bounds.maxY;

  // Straight runs of avenue along each axis, in a fixed order.
  const avenue = roads.filter((r) => r.kind === "avenue");
  for (const axis of [0, 1] as const) {
    const [ax, ay] = axis === 0 ? [1, 0] : [0, 1];
    const [px, py] = axis === 0 ? [0, 1] : [1, 0];
    const starts = avenue
      .filter((r) => !isAvenue(r.x - ax, r.y - ay) && isAvenue(r.x + ax, r.y + ay))
      .sort((a, b) => a.x - b.x || a.y - b.y);
    for (const s of starts) {
      const run: { x: number; y: number }[] = [];
      for (let x = s.x, y = s.y; isAvenue(x, y); x += ax, y += ay) run.push({ x, y });
      // A bend: the avenue leaves the run sideways near its end.
      const bends = (t: { x: number; y: number }) =>
        isAvenue(t.x + px, t.y + py) || isAvenue(t.x - px, t.y - py);
      let from = 0;
      let to = run.length;
      if (run[0] && bends(run[0])) from += BEND_CLEARANCE;
      if (run[run.length - 1] && bends(run[run.length - 1]!)) to -= BEND_CLEARANCE;
      if (to - from < DIVIDED_RUN) continue;
      const sides = [1, -1].map((side) => stretches(run.slice(from, to), side));
      // A run beside a carriageway already there is only ever divided toward
      // it: it is that carriageway's partner, or the second carriageway itself.
      const paired = sides.filter((s) => s.paired);
      const best = (paired.length ? paired : sides)
        .map((s) => s.found)
        .reduce((a, b) => (covered(b) > covered(a) ? b : a));
      for (const st of best) {
        const n = st.tiles.length;
        st.tiles.forEach((t, i) => {
          if (st.state[i] === "twin") return;
          const m = { x: t.x + st.side * px, y: t.y + st.side * py };
          const c = { x: t.x + 2 * st.side * px, y: t.y + 2 * st.side * py };
          const crossing = isRoad(m.x, m.y);
          if (!isRoad(c.x, c.y)) out.roads.push({ ...c, main: t });
          claimed.add(key(c.x, c.y));
          claimed.add(key(m.x, m.y));
          if (crossing) return;
          // A link at each end, unless the carriageway runs on past the map's edge.
          const end =
            i === 0
              ? { x: t.x - ax, y: t.y - ay }
              : i === n - 1
                ? { x: t.x + ax, y: t.y + ay }
                : null;
          if (end && inside(end.x, end.y)) out.roads.push({ ...m, main: t });
          else out.medians.push({ ...m, main: t });
        });
      }
    }

    /** The stretches of a run that can be divided on one side, in order. */
    function stretches(run: { x: number; y: number }[], side: number) {
      const at = (t: { x: number; y: number }, d: number) => ({
        x: t.x + d * side * px,
        y: t.y + d * side * py,
      });
      // free: a plain stretch of median; cross: a side street crossing both
      // carriageways; twin: the second carriageway is already there (laid on
      // the map, continued beyond it); null: not here.
      const state = run.map((t): State => {
        if (!dividable(t.x, t.y) || !inside(at(t, 2).x, at(t, 2).y)) return null;
        const [m, c, o] = [at(t, 1), at(t, 2), at(t, 3)];
        if ([m, c].some((q) => claimed.has(key(q.x, q.y)))) return null;
        if (isAvenue(c.x, c.y) && !isRoad(m.x, m.y) && !isRoad(o.x, o.y)) return "twin";
        if (isRoad(m.x, m.y) || isRoad(c.x, c.y))
          return isRoad(m.x, m.y) && isRoad(c.x, c.y) && isRoad(o.x, o.y) ? "cross" : null;
        if (isRoad(o.x, o.y)) return null;
        return open(m.x, m.y, t) && open(c.x, c.y, t) ? "free" : null;
      });
      // A crossing street must not run beside another road.
      state.forEach((s, i) => {
        if (s === "cross" && (state[i - 1] !== "free" || state[i + 1] !== "free")) state[i] = null;
      });
      const found: Stretch[] = [];
      const end = (s: State) => s === "free" || s === "twin";
      let i = 0;
      while (i < run.length) {
        if (!end(state[i]!)) {
          i++;
          continue;
        }
        let j = i;
        while (j + 1 < run.length && state[j + 1] !== null) j++;
        // Both ends are links across the median (or a carriageway already there).
        while (j > i && !end(state[j]!)) j--;
        const length = j - i + 1;
        const fresh = state.slice(i, j + 1).filter((s) => s !== "twin").length;
        if (fresh > 0 && (length >= DIVIDED_RUN || fresh < length))
          found.push({ side, tiles: run.slice(i, j + 1), state: state.slice(i, j + 1) });
        i = j + 1;
      }
      return { found, paired: state.includes("twin") };
    }
  }
  return out;
}

type State = "free" | "cross" | "twin" | null;

interface Stretch {
  side: number;
  tiles: { x: number; y: number }[];
  state: State[];
}

function covered(found: Stretch[]): number {
  return found.reduce((n, s) => n + s.tiles.length, 0);
}

/**
 * What grows on a tile of a median: a tree every other tile and shrubs between,
 * now and then a gap.
 */
export function medianPlanting(owner: string, t: { x: number; y: number }): Decoration | null {
  const roll = hash53(`${owner}:median:${t.x},${t.y}`);
  const tree = (t.x + t.y) % 2 === 0;
  if (!tree && roll % 3 === 0) return null;
  return {
    x: t.x,
    y: t.y,
    kind: tree ? "tree" : "bush",
    variant: Math.floor(roll / 3) % DECORATION_VARIANT_COUNT,
    repoId: "nature",
  };
}
