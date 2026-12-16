import { hash53, hashTile } from "@/core/random";
import type { GroundKind } from "@/core/model";
import type { Geography, WaterKind } from "./geography";
import { StreetGrid } from "./grid";

// The countryside around a city: woods with ragged edges and clearings, shores,
// farm parcels and rocky ground, all from position hashes so it never depends
// on repository order (ADR 0001). Water comes from the geography (geography.ts).

/** A noise field over the world: a function of the tile position. */
export type Field = (x: number, y: number) => number;

/** Smooth value noise in [0, 1): hashed lattice values every `cell` tiles, blended. */
export function noiseField(seed: string, cell: number): Field {
  const h = hash53(seed) | 0;
  return (x, y) => sample(h, x, y, cell);
}

/** Two octaves of value noise, still in [0, 1). */
export function fractalField(seed: string, cell: number): Field {
  const a = hash53(`${seed}:a`) | 0;
  const b = hash53(`${seed}:b`) | 0;
  const fine = cell / 2.5;
  return (x, y) => 0.65 * sample(a, x, y, cell) + 0.35 * sample(b, x, y, fine);
}

function sample(h: number, x: number, y: number, cell: number): number {
  const fx = x / cell;
  const fy = y / cell;
  const x0 = Math.floor(fx);
  const y0 = Math.floor(fy);
  const sx = smooth(fx - x0);
  const sy = smooth(fy - y0);
  const top = lattice(h, x0, y0) * (1 - sx) + lattice(h, x0 + 1, y0) * sx;
  const bottom = lattice(h, x0, y0 + 1) * (1 - sx) + lattice(h, x0 + 1, y0 + 1) * sx;
  return top * (1 - sy) + bottom * sy;
}

const smooth = (t: number) => t * t * (3 - 2 * t);

// Lattice values come from an integer hash of the seed's hash and the lattice
// point: the string hash runs once per field, not once per point, which keeps a
// large city's landscape within the generation budget.
function lattice(seed: number, ix: number, iy: number): number {
  let h = seed ^ Math.imul(ix, 0x27d4eb2d) ^ Math.imul(iy, 0x165667b1);
  h = Math.imul(h ^ (h >>> 15), 0x2c1b3c6d);
  h = Math.imul(h ^ (h >>> 12), 0x297a2d39);
  h ^= h >>> 15;
  return ((h >>> 0) % 1024) / 1024;
}

/**
 * Margin of countryside around the built area: wide enough that the land, its
 * water and its farms fill the view around a town, and wider for a large city.
 */
export function landscapeMargin(span: number): number {
  return 12 + Math.min(6, Math.round(span / 8));
}

export type Land =
  | "forest"
  | "highland"
  | "clearing"
  | "meadow"
  | "lake"
  | "sand"
  | "rocks"
  | "field"
  | "track"
  | "hedgerow"
  | "bank"
  | "beach"
  | "quay"
  | "grass";

/** The ground each kind of land is drawn with. */
export const LAND_GROUND: Record<Land, GroundKind> = {
  forest: "forest",
  highland: "forest",
  clearing: "meadow",
  meadow: "meadow",
  lake: "water",
  sand: "sand",
  rocks: "rocks",
  field: "field",
  track: "dirt",
  hedgerow: "grass",
  bank: "grass",
  beach: "grass",
  quay: "grass",
  grass: "grass",
};

/** The nearest natural water within a few steps of a land tile. */
export interface Shore {
  kind: WaterKind;
  /** Steps to it: 1 for a tile right on the shore. */
  d: number;
}

/**
 * Farm parcels: a grid of rectangles of varied sizes in world space, like the
 * street grid, so a field is a whole parcel of one crop. The 1-tile lines
 * between parcels are tracks and hedgerows.
 */
export class Parcels {
  private readonly grid: StreetGrid;
  private readonly index = {
    x: new Map<number, [number, boolean]>(),
    y: new Map<number, [number, boolean]>(),
  };

  constructor(private readonly owner: string) {
    this.grid = new StreetGrid(`${owner}:farm`);
  }

  /** Column (or row) of a coordinate, and whether it is the line after that parcel. */
  private find(axis: "x" | "y", v: number): [number, boolean] {
    const cache = this.index[axis];
    const hit = cache.get(v);
    if (hit) return hit;
    let i = 0;
    while (v < this.grid.start(axis, i)) i--;
    while (v > this.grid.start(axis, i) + this.grid.span(axis, i)) i++;
    const found: [number, boolean] = [i, v === this.grid.start(axis, i) + this.grid.span(axis, i)];
    cache.set(v, found);
    return found;
  }

  at(x: number, y: number) {
    const [col, lineX] = this.find("x", x);
    const [row, lineY] = this.find("y", y);
    const cx = this.grid.start("x", col) + this.grid.span("x", col) / 2;
    const cy = this.grid.start("y", row) + this.grid.span("y", row) / 2;
    return { col, row, cx, cy, line: lineX || lineY, lineX, lineY };
  }

  /** The tiles of a parcel inside its lines. */
  rect(col: number, row: number) {
    return {
      x: this.grid.start("x", col),
      y: this.grid.start("y", row),
      w: this.grid.span("x", col),
      h: this.grid.span("y", row),
    };
  }

  /** One crop per parcel. */
  crop(col: number, row: number, count: number): number {
    return hash53(`${this.owner}:crop:${col},${row}`) % count;
  }
}

/**
 * What grows on an open tile `distance` steps from anything built. Shores get
 * beaches on the sea and grassy or rocky banks on lakes and rivers; highland is
 * rock and pine; farmland comes in whole parcels near town (all over the plains);
 * woods follow a noise field that thickens with distance, with clearings.
 */
/** The noise fields of one account's countryside, made once per account. */
interface LandFields {
  crag: Field;
  highWood: Field;
  wood: Field;
  rocks: Field;
  farmland: Field;
  meadow: Field;
  stand: Field;
  /** How close the trees of a wood stand: dense stands, open woodland, glades. */
  canopy: Field;
  /** Seed of each tree's species (`treeAt`). */
  species: number;
}

const FIELDS = new Map<string, LandFields>();
export function fieldsOf(owner: string): LandFields {
  let f = FIELDS.get(owner);
  if (!f) {
    if (FIELDS.size > 50) FIELDS.clear();
    f = {
      crag: fractalField(`${owner}:crag`, 6),
      highWood: fractalField(`${owner}:wood`, 8),
      wood: fractalField(`${owner}:wood`, 9),
      rocks: fractalField(`${owner}:rocks`, 7),
      farmland: fractalField(`${owner}:farmland`, 18),
      meadow: fractalField(`${owner}:meadow`, 12),
      stand: noiseField(`${owner}:stand`, 7),
      canopy: noiseField(`${owner}:canopy`, 6),
      species: hash53(`${owner}:species`) >>> 0,
    };
    FIELDS.set(owner, f);
  }
  return f;
}

export function landAt(
  owner: string,
  x: number,
  y: number,
  distance: number,
  geo: Geography,
  shore: Shore | null,
  parcels: Parcels,
  rim = Infinity,
): Land {
  const f = fieldsOf(owner);
  // Shores are drawn by the renderer's water painter over plain ground: beaches
  // on the sea, sandy, muddy, grassy or rocky banks on lakes and rivers, walled
  // quays along a canal. Here they only keep woods and fields back from the water.
  if (shore) {
    if (shore.kind === "sea" && shore.d <= 2) return "beach";
    if (shore.kind === "canal" && shore.d === 1) return "quay";
    if (shore.d === 1) return "bank";
  }
  const high = geo.highland(x, y);
  if (high > 0) {
    const crag = f.crag(x, y) + high * 0.12;
    if (crag > 0.8) return "rocks";
    if (f.highWood(x, y) + high * 0.5 - Math.max(0, 8 - rim) * 0.045 > 0.62) return "highland";
  }
  // Toward the edge of the map the woods thin out into open grass, raggedly, so
  // the map meets the open land beyond it without a straight forest edge.
  const wood =
    f.wood(x, y) + Math.min(0.18, (distance - 2) * 0.03) + geo.woods - Math.max(0, 8 - rim) * 0.045;
  // Rocky outcrops: a few clumps, not a scatter of single stones.
  if (distance >= 4 && f.rocks(x, y) > 0.83) return "rocks";
  const reach = geo.farms > 0.7 ? 80 : 26;
  if (distance >= 2 && distance <= reach && wood < 0.8 && rim >= 3) {
    const p = parcels.at(x, y);
    // Farms crowd round town, thinning out with distance.
    const near = Math.max(0, 0.2 - distance * 0.01);
    const farmed = (cx: number, cy: number) => f.farmland(cx, cy) < geo.farms + near;
    if (farmed(p.cx, p.cy)) {
      if (!p.line) return "field";
      // A line between two farmed parcels is a track or a hedgerow, chosen per
      // parcel side so they don't run on for miles; at the edge of the farmland
      // it is open grass.
      const next = parcels.at(p.lineX ? x + 1 : x, p.lineX ? y : y + 1);
      if (!farmed(next.cx, next.cy)) return "grass";
      return hash53(`${owner}:track:${p.lineX ? "x" : "y"}${p.col},${p.row}`) % 4 === 0
        ? "track"
        : "hedgerow";
    }
  }
  if (wood > 0.72) return "forest";
  if (wood > 0.66) return "clearing";
  // Large light and dark patches of grass, like sunlit and shaded slopes.
  return f.meadow(x, y) > 0.55 ? "meadow" : "grass";
}

/** The tree that grows on a tile: pines and broadleaf woods in large stands, birches at the edges. */
export function treeAt(
  owner: string,
  x: number,
  y: number,
  edge: boolean,
  conifer = false,
): string {
  const roll = hashTile(fieldsOf(owner).species, x, y) % 100;
  if (conifer) return roll < 8 ? "birch" : "pine";
  // A tree turning now and then, not a wood on fire.
  if (roll < 2) return "autumn";
  if (edge && roll < 35) return "birch";
  return fieldsOf(owner).stand(x, y) > 0.55 ? "pine" : roll < 20 ? "birch" : "tree";
}
