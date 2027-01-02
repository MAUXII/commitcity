import type { RoadTile } from "@/core/model";
import type { BlockRect, StreetGrid } from "./grid";
import type { Terrain } from "./terrain";

// Levels of what the city builds (ADR 0005, docs/ARCHITECTURE.md §6.10). Lots
// are level terraces and streets climb between them, instead of the city
// flattening the hill it grows on. Every level comes from the terrain and the
// street grid alone, so a block or a street keeps its height as the city grows.

/** Height of one terrace step, in world pixels: the height of a retaining wall. */
export const LEVEL = 8;
/** Most natural relief (world pixels) a block can be terraced over. */
export const TERRACE_RELIEF = 3 * LEVEL;
/** Steepest natural slope inside a block that is still terraced. */
export const TERRACE_SLOPE = 10;
/**
 * A bridge deck stands at least this high over the water, in world pixels: one
 * pak128 height step, which is how far the imported bridge ramps climb.
 */
export const DECK = 4;
/** How far, in blocks, a low block lowers the terraces around it. */
const SMOOTH_REACH = 3;
/** Deepest a block's terrace is cut below its natural level; deeper, it stays nature. */
const MAX_CUT = 2 * LEVEL;
/** Most a street climbs from one tile to the next, in world pixels. */
export const STREET_GRADE = LEVEL;

export interface Levels {
  /** Height of a block's lot: its natural ground, terraced to a whole level. */
  block(rect: BlockRect): number;
  /** Whether a block can be terraced: dry, off the banks, not too steep or rugged. */
  fits(rect: BlockRect): boolean;
  /**
   * Height a street tile is aimed at: the lowest lot beside it, so streets run
   * along the foot of the terraces. Undefined off the street grid's lines.
   */
  street(x: number, y: number): number | undefined;
}

const LEVELS = new WeakMap<Terrain, Levels>();

export function levelsFor(terrain: Terrain, grid: StreetGrid): Levels {
  let l = LEVELS.get(terrain);
  if (!l) {
    l = makeLevels(terrain, grid);
    LEVELS.set(terrain, l);
  }
  return l;
}

function makeLevels(terrain: Terrain, grid: StreetGrid): Levels {
  // Blocks by number: x and y each well inside ±2^13.
  const blockKey = (bx: number, by: number) => (bx + 8192) * 16384 + (by + 8192);
  const blocks = new Map<number, { level: number; fits: boolean }>();
  const measure = (rect: BlockRect) => {
    const key = blockKey(rect.block.x, rect.block.y);
    let m = blocks.get(key);
    if (!m) {
      const hs: number[] = [];
      let fits = true;
      for (let y = rect.y; y < rect.y + rect.h; y++)
        for (let x = rect.x; x < rect.x + rect.w; x++) {
          hs.push(terrain.height(x, y));
          if (terrain.waterDistance(x, y) <= 1 || terrain.slope(x, y) > TERRACE_SLOPE) fits = false;
        }
      hs.sort((a, b) => a - b);
      const median = hs[hs.length >> 1]!;
      if (hs[hs.length - 1]! - hs[0]! > TERRACE_RELIEF) fits = false;
      m = { level: Math.round(median / LEVEL) * LEVEL, fits };
      blocks.set(key, m);
    }
    return m;
  };

  // Block columns and rows by tile: the street lines between them are at
  // start(i) - 1. Found by walking out from the column or row of the last answer.
  const cells = { x: new Map<number, { i: number; street: boolean }>(), y: new Map() };
  const cell = (axis: "x" | "y", v: number): { i: number; street: boolean } => {
    let c = cells[axis].get(v);
    if (!c) {
      let i = 0;
      while (grid.start(axis, i) - 1 > v) i--;
      while (grid.start(axis, i + 1) - 1 <= v) i++;
      c = { i, street: grid.start(axis, i) - 1 === v };
      cells[axis].set(v, c);
    }
    return c;
  };
  const natural = (bx: number, by: number) => measure(grid.rect({ x: bx, y: by })).level;
  // Neighbouring blocks stand at most one level apart, so no wall along a
  // street is taller than a level: a block on a hillside is cut down toward the
  // lowest block near it (L1 distance in blocks, up to SMOOTH_REACH away).
  const smoothed = new Map<number, number>();
  const levelOf = (bx: number, by: number) => {
    const key = blockKey(bx, by);
    let level = smoothed.get(key);
    if (level === undefined) {
      level = natural(bx, by);
      for (let dy = -SMOOTH_REACH; dy <= SMOOTH_REACH; dy++)
        for (let dx = -SMOOTH_REACH; dx <= SMOOTH_REACH; dx++) {
          const d = Math.abs(dx) + Math.abs(dy);
          if (d === 0 || d > SMOOTH_REACH) continue;
          level = Math.min(level, natural(bx + dx, by + dy) + LEVEL * d);
        }
      smoothed.set(key, level);
    }
    return level;
  };
  const cutTooDeep = (rect: BlockRect) =>
    natural(rect.block.x, rect.block.y) - levelOf(rect.block.x, rect.block.y) > MAX_CUT;

  return {
    block: (rect) => levelOf(rect.block.x, rect.block.y),
    fits: (rect) => measure(rect).fits && !cutTooDeep(rect),
    street(x, y) {
      const cx = cell("x", x);
      const cy = cell("y", y);
      if (!cx.street && !cy.street) return undefined;
      // A street line between columns i - 1 and i, or rows j - 1 and j.
      let low = Infinity;
      for (let bx = cx.street ? cx.i - 1 : cx.i; bx <= cx.i; bx++)
        for (let by = cy.street ? cy.i - 1 : cy.i; by <= cy.i; by++)
          low = Math.min(low, levelOf(bx, by));
      return low;
    },
  };
}

/**
 * Lowest envelope of `targets` over a box, climbing at most `step` per tile
 * (4-neighbour steps): h(p) = min over targets t of value(t) + step × |p - t|.
 * Exact, in two passes along each axis. Tiles with no target start at Infinity.
 */
export function envelope(
  width: number,
  height: number,
  values: Float64Array,
  step: number,
  mode: "min" | "max" = "min",
): Float64Array {
  const v = values;
  // One sweep per direction. Min and max are written out apart so the inner
  // loops compare directly: this runs over the whole map for every city.
  if (mode === "min") {
    for (let y = 0; y < height; y++) {
      const row = y * width;
      for (let x = 1; x < width; x++) {
        const c = v[row + x - 1]! + step;
        if (c < v[row + x]!) v[row + x] = c;
      }
      for (let x = width - 2; x >= 0; x--) {
        const c = v[row + x + 1]! + step;
        if (c < v[row + x]!) v[row + x] = c;
      }
    }
    for (let x = 0; x < width; x++) {
      for (let y = 1; y < height; y++) {
        const c = v[(y - 1) * width + x]! + step;
        if (c < v[y * width + x]!) v[y * width + x] = c;
      }
      for (let y = height - 2; y >= 0; y--) {
        const c = v[(y + 1) * width + x]! + step;
        if (c < v[y * width + x]!) v[y * width + x] = c;
      }
    }
  } else {
    for (let y = 0; y < height; y++) {
      const row = y * width;
      for (let x = 1; x < width; x++) {
        const c = v[row + x - 1]! - step;
        if (c > v[row + x]!) v[row + x] = c;
      }
      for (let x = width - 2; x >= 0; x--) {
        const c = v[row + x + 1]! - step;
        if (c > v[row + x]!) v[row + x] = c;
      }
    }
    for (let x = 0; x < width; x++) {
      for (let y = 1; y < height; y++) {
        const c = v[(y - 1) * width + x]! - step;
        if (c > v[y * width + x]!) v[y * width + x] = c;
      }
      for (let y = height - 2; y >= 0; y--) {
        const c = v[(y + 1) * width + x]! - step;
        if (c > v[y * width + x]!) v[y * width + x] = c;
      }
    }
  }
  return v;
}

/**
 * Whether a road tile is a plain straight, which the renderer tilts to climb;
 * every other piece (a bend, a crossing, an end) is drawn level.
 */
export function straightRoad(
  x: number,
  y: number,
  isRoad: (x: number, y: number) => boolean,
): boolean {
  const alongX = isRoad(x + 1, y) && isRoad(x - 1, y);
  const alongY = isRoad(x, y + 1) && isRoad(x, y - 1);
  const sideX = isRoad(x + 1, y) || isRoad(x - 1, y);
  const sideY = isRoad(x, y + 1) || isRoad(x, y - 1);
  return (alongX && !sideY) || (alongY && !sideX);
}

/**
 * A farm lane follows the lie of the land, but its bends, forks and ends are
 * drawn level like any road's. Where such pieces touch, the lane ones take one
 * height: that of a road of another kind among them, else the lowest. So a
 * winding lane never breaks into a step between two bends; the straights beside
 * them ramp to meet them (04.5). Changes the lanes in place.
 */
export function levelLaneBends(roads: RoadTile[]): void {
  const keyOf = (x: number, y: number) => `${x},${y}`;
  const at = new Map(roads.map((r) => [keyOf(r.x, r.y), r]));
  const isRoad = (x: number, y: number) => at.has(keyOf(x, y));
  const level = (r: RoadTile) => !straightRoad(r.x, r.y, isRoad);
  const seen = new Set<string>();
  for (const start of roads) {
    if (start.kind !== "lane" || seen.has(keyOf(start.x, start.y)) || !level(start)) continue;
    const group: RoadTile[] = [start];
    seen.add(keyOf(start.x, start.y));
    for (let i = 0; i < group.length; i++) {
      const r = group[i]!;
      for (const [dx, dy] of [
        [1, 0],
        [-1, 0],
        [0, 1],
        [0, -1],
      ] as const) {
        const k = keyOf(r.x + dx, r.y + dy);
        const n = at.get(k);
        if (!n || seen.has(k) || !level(n)) continue;
        seen.add(k);
        group.push(n);
      }
    }
    if (group.length < 2) continue;
    const fixed = group.find((r) => r.kind !== "lane");
    const h = fixed ? (fixed.h ?? 0) : Math.min(...group.map((r) => r.h ?? 0));
    for (const r of group) {
      if (r.kind !== "lane") continue;
      if (h) r.h = h;
      else delete r.h;
    }
  }
}
