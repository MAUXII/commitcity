import { WATER_BODIES } from "@/core/model";
import { type Geography, type WaterKind, geographyFor } from "./geography";
import { StreetGrid } from "./grid";
import { type Land, Parcels, type Shore, fractalField, landAt } from "./landscape";

// The natural terrain of an account's world (ADR 0001: pure and deterministic).
// Water, height, slope and land cover are functions of the owner and the tile
// position only, never of the repositories, so the land stays where it is as a
// city grows from 5 to 400 repositories. The city is laid on top of it: the
// generator asks where it can build (`buildable`, `areaBuildable`,
// `suitability`), skips blocks the terrain rules out, and only changes the
// land locally where it builds (city.ts grades the ground next to built tiles
// and clears woods and fields under them). See docs/ARCHITECTURE.md §6.10 and ADR 0005.
//
// Results are computed lazily in chunks of 32 × 32 tiles and cached per owner,
// so the map and the land drawn around it (outskirts.ts) share one terrain.

/** Distance to water is measured up to this many steps. */
export const WATER_REACH = 8;
/** A land tile this many steps or fewer from natural water is on its shore. */
export const SHORE_REACH = 3;
/** A rise of this many world pixels to a neighbour is too steep for anything but rock. */
export const CLIFF = 10;
/** Ground this high (world pixels) grows conifers, as on real hills. */
export const HIGH = 22;
/** Highest natural ground (world pixels) a block is built on: it is graded down to the streets. */
export const BUILD_HEIGHT = 12;
/** Steepest natural slope (rise to a neighbour, world pixels) a building stands on. */
export const BUILD_SLOPE = 6;
/** Steepest natural slope a road climbs. */
export const ROAD_SLOPE = 8;
/** Rise per step of the cut or fill slope between built ground and natural ground. */
export const GRADE = 5;

/** Hill height in world pixels for each archetype. */
const RELIEF: Record<Geography["archetype"], number> = {
  coast: 24,
  cape: 20,
  river: 20,
  lakes: 22,
  forest: 30,
  plains: 10,
  valley: 20,
};
/** Share of a farm parcel that must be open, level field for it to be farmed. */
const WHOLE_FIELD = 0.8;

/** Extra height of a valley's highland, in world pixels. */
const MOUNTAINS = 56;
/**
 * The town is founded in a lowland: hills rise from `BASIN_IN` to `BASIN_OUT`
 * steps from its centre, along a ragged line. Past it a growing city meets hills
 * and builds around them.
 */
const BASIN_IN = 10;
const BASIN_OUT = 30;

export type Use = "building" | "road";

export interface Terrain {
  readonly owner: string;
  readonly geography: Geography;
  readonly parcels: Parcels;
  /** The tile the town grows from, where the main street is. */
  readonly centre: { x: number; y: number };
  /** Natural water at a tile, or null for land. */
  water(x: number, y: number): WaterKind | null;
  /** Steps to the nearest natural water: 0 on water, at most `WATER_REACH`. */
  waterDistance(x: number, y: number): number;
  /** The nearest natural water within `SHORE_REACH` steps of a land tile, or null. */
  shore(x: number, y: number): Shore | null;
  /** Natural ground height in world pixels, 0 at water level. */
  height(x: number, y: number): number;
  /** Largest rise or fall from a tile to one of its four neighbours, in world pixels. */
  slope(x: number, y: number): number;
  /** Highest minus lowest ground within `radius` steps (a square): how hilly an area is. */
  relief(x: number, y: number, radius: number): number;
  /** What grows on the tile when nothing is built: woods, fields, rocks, shores, grass. */
  land(x: number, y: number, rim?: number): Land;
  /** Whether a building may stand on the tile: dry, off the bank, low and gentle enough. */
  buildable(x: number, y: number): boolean;
  /** 0 (impossible) to 1 (ideal): how well the tile suits a building or a road. */
  suitability(x: number, y: number, use: Use): number;
  /** Whether every tile of a rectangle is buildable: a block the city may grow into. */
  areaBuildable(rect: { x: number; y: number; w: number; h: number }): boolean;
}

const smoothstep = (a: number, b: number, t: number) => {
  const x = Math.max(0, Math.min(1, (t - a) / (b - a)));
  return x * x * (3 - 2 * x);
};

const CHUNK = 32;
const PAD = WATER_REACH;
const SIDE = CHUNK + 2 * PAD;
const LANDS: readonly Land[] = [
  "forest",
  "highland",
  "clearing",
  "meadow",
  "lake",
  "sand",
  "rocks",
  "field",
  "track",
  "hedgerow",
  "bank",
  "beach",
  "quay",
  "grass",
];

interface Chunk {
  /** Water kind + 1 (0 for land) over the chunk and a margin of `PAD`. */
  water: Uint8Array;
  /** Steps to water over the same area. */
  wet: Uint8Array;
  height: Int16Array;
  /** Land index + 1, 0 until asked for. */
  land: Uint8Array;
}

const TERRAINS = new Map<string, Terrain>();

/** The terrain of an account, made once and shared by the map and the land around it. */
export function terrainFor(owner: string): Terrain {
  let t = TERRAINS.get(owner);
  if (!t) {
    if (TERRAINS.size >= 4) TERRAINS.delete(TERRAINS.keys().next().value!);
    t = makeTerrain(owner);
    TERRAINS.set(owner, t);
  }
  return t;
}

function makeTerrain(owner: string): Terrain {
  const grid = new StreetGrid(owner);
  const geo = geographyFor(owner, grid);
  const parcels = new Parcels(owner);
  const centre = { x: 0, y: grid.start("y", 1) - 1 };
  const hills = fractalField(`${owner}:relief`, 12);
  const basinEdge = fractalField(`${owner}:basin`, 10);
  const amp = RELIEF[geo.archetype];
  const chunks = new Map<number, Chunk>();
  const chunkKey = (cx: number, cy: number) => (cx + 4096) * 8192 + (cy + 4096);

  const fromCentre = (x: number, y: number) => Math.hypot(x - centre.x, y - centre.y);

  const build = (cx: number, cy: number): Chunk => {
    const x0 = cx * CHUNK - PAD;
    const y0 = cy * CHUNK - PAD;
    const water = new Uint8Array(SIDE * SIDE);
    const wet = new Uint8Array(SIDE * SIDE).fill(WATER_REACH);
    const queue = new Int32Array(SIDE * SIDE);
    let tail = 0;
    for (let j = 0; j < SIDE; j++)
      for (let i = 0; i < SIDE; i++) {
        const w = geo.water(x0 + i, y0 + j);
        if (!w) continue;
        const k = j * SIDE + i;
        water[k] = WATER_BODIES.indexOf(w) + 1;
        wet[k] = 0;
        queue[tail++] = k;
      }
    // Steps to water. A path of n steps stays within n tiles of where it ends, so
    // with a margin of WATER_REACH the distances inside the chunk are exact and do
    // not depend on where chunks begin.
    let d = 0;
    const visit = (n: number) => {
      if (wet[n]! > d) {
        wet[n] = d;
        queue[tail++] = n;
      }
    };
    for (let head = 0; head < tail; head++) {
      const k = queue[head]!;
      d = wet[k]! + 1;
      if (d >= WATER_REACH) continue;
      const i = k % SIDE;
      if (i + 1 < SIDE) visit(k + 1);
      if (i > 0) visit(k - 1);
      if (k + SIDE < wet.length) visit(k + SIDE);
      if (k >= SIDE) visit(k - SIDE);
    }
    const height = new Int16Array(CHUNK * CHUNK);
    for (let j = 0; j < CHUNK; j++)
      for (let i = 0; i < CHUNK; i++) {
        const x = cx * CHUNK + i;
        const y = cy * CHUNK + j;
        const w = wet[(j + PAD) * SIDE + i + PAD]!;
        if (w === 0) continue;
        // Flat along the water, rising away from it.
        const shore = smoothstep(3, 7, w);
        if (shore === 0) continue;
        const r = fromCentre(x, y) + (basinEdge(x, y) - 0.5) * 12;
        // Rolling hills with flat lowlands between them, past the town's basin,
        // and in a valley the highland on both sides.
        const n = Math.max(0, (hills(x, y) - 0.3) / 0.7);
        const h =
          amp * n ** 1.4 * 1.6 * smoothstep(BASIN_IN, BASIN_OUT, r) +
          MOUNTAINS * geo.highland(x, y) * smoothstep(4, 14, r);
        height[j * CHUNK + i] = Math.round(h * shore);
      }
    return { water, wet, height, land: new Uint8Array(CHUNK * CHUNK) };
  };

  // The chunk of the last tile asked for, and the tile's place in it: most
  // questions are about the same chunk as the one before.
  let last: Chunk | null = null;
  let lastX = NaN;
  let lastY = NaN;
  let ci = 0;
  let cj = 0;
  const chunkAt = (x: number, y: number): Chunk => {
    const cx = Math.floor(x / CHUNK);
    const cy = Math.floor(y / CHUNK);
    ci = x - cx * CHUNK;
    cj = y - cy * CHUNK;
    if (last && cx === lastX && cy === lastY) return last;
    const k = chunkKey(cx, cy);
    let c = chunks.get(k);
    if (!c) {
      c = build(cx, cy);
      chunks.set(k, c);
    }
    last = c;
    lastX = cx;
    lastY = cy;
    return c;
  };

  const waterDistance = (x: number, y: number) => chunkAt(x, y).wet[(cj + PAD) * SIDE + ci + PAD]!;
  const height = (x: number, y: number) => chunkAt(x, y).height[cj * CHUNK + ci]!;
  const slope = (x: number, y: number) => {
    const h = height(x, y);
    return Math.max(
      Math.abs(height(x + 1, y) - h),
      Math.abs(height(x - 1, y) - h),
      Math.abs(height(x, y + 1) - h),
      Math.abs(height(x, y - 1) - h),
    );
  };
  // The nearest water, searched ring by ring in a fixed order, so a tile between
  // a lake and a river always finds the same one.
  const shore = (x: number, y: number): Shore | null => {
    const c = chunkAt(x, y);
    const at = (cj + PAD) * SIDE + ci + PAD;
    const d = c.wet[at]!;
    if (d === 0 || d > SHORE_REACH) return null;
    for (let dy = -d; dy <= d; dy++) {
      const dx = d - Math.abs(dy);
      for (const sx of dx === 0 ? [0] : [-dx, dx]) {
        const w = c.water[at + dy * SIDE + sx]!;
        if (w) return { kind: WATER_BODIES[w - 1] as WaterKind, d };
      }
    }
    return null;
  };
  const raw = (x: number, y: number, rim: number, whole?: (col: number, row: number) => boolean) =>
    landAt(owner, x, y, {
      geo,
      parcels,
      shore: shore(x, y),
      r: fromCentre(x, y),
      slope: slope(x, y),
      rim,
      whole,
    });
  // A parcel is farmed only where at least WHOLE_FIELD of it would be field.
  const wholes = new Map<string, boolean>();
  const whole = (col: number, row: number) => {
    const id = `${col},${row}`;
    let ok = wholes.get(id);
    if (ok === undefined) {
      const r = parcels.rect(col, row);
      // Water and its banks bound a field naturally; only the land counts.
      let land = 0;
      let fields = 0;
      for (let dx = 0; dx < r.w; dx++)
        for (let dy = 0; dy < r.h; dy++) {
          if (waterDistance(r.x + dx, r.y + dy) <= 2) continue;
          land++;
          if (raw(r.x + dx, r.y + dy, Infinity) === "field") fields++;
        }
      ok = fields >= WHOLE_FIELD * land;
      wholes.set(id, ok);
    }
    return ok;
  };
  const natural = (x: number, y: number, rim: number): Land => raw(x, y, rim, whole);
  // Growth weighs the land cover before fields are made whole, so the shape of
  // the town does not hang on how the farms are drawn.
  const covers = new Map<number, Land>();
  const coverAt = (x: number, y: number): Land => {
    const k = (x + 4096) * 8192 + (y + 4096);
    let v = covers.get(k);
    if (v === undefined) {
      v = raw(x, y, Infinity);
      covers.set(k, v);
    }
    return v;
  };
  const land = (x: number, y: number, rim = Infinity): Land => {
    if (rim < 8) return natural(x, y, rim);
    const c = chunkAt(x, y);
    const k = cj * CHUNK + ci;
    let v = c.land[k]!;
    if (!v) {
      v = LANDS.indexOf(natural(x, y, Infinity)) + 1;
      c.land[k] = v;
    }
    return LANDS[v - 1]!;
  };
  const buildable = (x: number, y: number) =>
    waterDistance(x, y) > 1 && height(x, y) <= BUILD_HEIGHT && slope(x, y) <= BUILD_SLOPE;

  return {
    owner,
    geography: geo,
    parcels,
    centre,
    water: (x, y) => {
      const w = chunkAt(x, y).water[(cj + PAD) * SIDE + ci + PAD]!;
      return w ? (WATER_BODIES[w - 1] as WaterKind) : null;
    },
    waterDistance,
    shore,
    height,
    slope,
    relief(x, y, radius) {
      let lo = Infinity;
      let hi = -Infinity;
      for (let dy = -radius; dy <= radius; dy++)
        for (let dx = -radius; dx <= radius; dx++) {
          const h = height(x + dx, y + dy);
          lo = Math.min(lo, h);
          hi = Math.max(hi, h);
        }
      return hi - lo;
    },
    land,
    buildable,
    suitability(x, y, use) {
      const w = geo.water(x, y);
      // A river or a canal can be bridged; a lake or the sea cannot.
      if (w) return use === "road" && (w === "river" || w === "canal") ? 0.2 : 0;
      const s = slope(x, y);
      const h = height(x, y);
      if (use === "building" && !buildable(x, y)) return 0;
      if (use === "road" && s > ROAD_SLOPE) return 0;
      const limit = use === "road" ? ROAD_SLOPE : BUILD_SLOPE;
      let v = 1 - 0.5 * (s / (limit + 1)) - 0.3 * Math.min(1, h / (BUILD_HEIGHT * 2));
      const cover = coverAt(x, y);
      if (cover === "forest" || cover === "highland") v -= 0.15;
      else if (cover === "rocks") v -= 0.2;
      else if (cover === "field") v -= 0.05;
      // Towns like a riverbank or a waterfront, just off the water.
      const d = waterDistance(x, y);
      if (d >= 2 && d <= 4) v += 0.1;
      return Math.max(0, Math.min(1, v));
    },
    areaBuildable(rect) {
      for (let y = rect.y; y < rect.y + rect.h; y++)
        for (let x = rect.x; x < rect.x + rect.w; x++) if (!buildable(x, y)) return false;
      return true;
    },
  };
}

/** Whether a farm building may stand on a tile: a field of the natural land, on level ground. */
export function farmable(terrain: Terrain, x: number, y: number): boolean {
  // Land cover is defined under water too (the land a river runs over), so a
  // farm checks the water first: no farmhouse stands in a river.
  return (
    terrain.waterDistance(x, y) > 1 && terrain.land(x, y) === "field" && terrain.slope(x, y) < 6
  );
}

/**
 * Ground height once the city is built: built tiles are level (0) and the land
 * around them climbs back to its natural height by at most `GRADE` pixels a
 * step, like the cut and fill slopes of real roads and lots. `distance` is the
 * number of steps to the nearest built tile.
 */
export function gradedHeight(natural: number, distance: number): number {
  if (distance <= 1) return 0;
  return Math.min(natural, GRADE * (distance - 1));
}
