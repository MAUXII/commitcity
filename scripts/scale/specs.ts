// The real size of everything the city places, in metres, and how far from
// life each may be drawn. The proportion check (scripts/scale/check.ts) reads
// every sprite against these. A new kind of decoration fails the check until
// it is given a size here, so new art is measured too.
//
// How to read a size:
// - `span` is the thing's length plus its width (a box L × W m standing square
//   to the map is (L + W) wide on screen whichever way it is turned; a round
//   thing of diameter d spans d × √2). Use `box(l, w)` and `round(d)`.
// - `height` is how tall it stands, from the ground to its highest point.
// - `base` is the span of what touches the ground, when that is much smaller
//   than the whole (a tree's trunk, a lamp post, a person's feet): the height
//   is measured above that, not above the crown's shadow on the ground.
// - Give a range `[min, max]` where real things vary (trees, fountains).
// - Sizes include what the sprite draws on the ground with the thing (a
//   sandpit's frame, a lorry's loading bay), but never its shadow.
//
// How far from life: `band` multiplies the range. People are drawn about 1.4
// times life (14 sprite px, about 2.5 m) and stylised wide so they read at
// zoom 2 (Milestone 06.2, agreed with the owner); furniture people use may be
// drawn up to 1.3 times life so it stays beside them, doors are held taller
// than the people (scripts/art/openings.ts), and nothing else is exaggerated. Cars are
// pak128 cars at true size and set the scale (scripts/scale/world.ts).

import { type VehicleBody, VEHICLE_BODIES } from "../../src/core/life/vehicles";

export type Range = readonly [number, number];

export type Band = { readonly span: Range; readonly height: Range };

export type Spec = {
  /** What it is, in a few words, for the report. */
  what: string;
  span: Range;
  height: Range;
  base?: number;
  /**
   * Its highest point stands over the middle of its footprint (a dome, a
   * fountain's jet, a statue): the height is read above the middle, not above
   * the back corner.
   */
  centred?: boolean;
  /** Lies flat on the ground (paths, beds, courts): only its span is measured. */
  flat?: boolean;
  /** Seen along a map diagonal (a car turning): span is the side across the view. */
  diagonal?: boolean;
  band?: Band;
};

/** Things drawn true to life (vehicles, trees, buildings, ground). */
export const TRUE: Band = { span: [0.9, 1.15], height: [0.9, 1.15] };
/** Furniture, lamps, play equipment: may be a little larger so people fit. */
export const FURNITURE: Band = { span: [0.8, 1.3], height: [0.8, 1.3] };
/** People: about 1.4 × life in height, stylised up to 2 × wide (06.2). */
export const PEOPLE: Band = { span: [1, 2], height: [1.2, 1.5] };

const r = (a: number, b = a): Range => [a, b];
export const box = (l: number, w: number): number => l + w;
export const round = (d: number): number => d * Math.SQRT2;

/** A spec per variant: the function gets the variant number. */
export type KindSpec = Spec | ((variant: number) => Spec);

/** The side of a tile, for things that run along a tile edge or fill a tile. */
const TILE = 8;

/**
 * A motorbike and its rider (06.7): the rider is drawn as people are (about
 * 1.4 × life tall), so the bike under them is at the same scale, up to 1.4 ×
 * as long as life (the pak128 bikes measure 1.2–1.4 ×), never more.
 */
export const RIDDEN: Band = { span: [0.9, 1.4], height: [0.9, 1.5] };

/**
 * Real sizes of the vehicles of city life, by kind (06.7), in metres. As for
 * the 06.2 cars, a long box's height reads low above its back corner, so the
 * lowest heights are set low and the highest ones do the checking.
 */
const VEHICLE_SIZES: Readonly<
  Record<VehicleBody["kind"], { length: Range; width: Range; height: Range; band: Band }>
> = {
  car: { length: r(3.4, 5.2), width: r(1.45, 2), height: r(0.4, 1.9), band: TRUE },
  // A kei van to a minivan.
  van: { length: r(3.2, 5.2), width: r(1.4, 2), height: r(0.6, 2), band: TRUE },
  // A kei truck to a full-size pickup.
  pickup: { length: r(3.4, 5.9), width: r(1.45, 2.1), height: r(0.5, 2), band: TRUE },
  // A short (type A/B) school bus.
  bus: { length: r(6.5, 9), width: r(2.2, 2.5), height: r(1.2, 3.2), band: TRUE },
  // A small two-axle tipper.
  lorry: { length: r(6, 8), width: r(2.2, 2.5), height: r(1.2, 3.2), band: TRUE },
  // With its rider, who is drawn as the walkers are (about 1.4 × life).
  motorbike: { length: r(1.9, 2.5), width: r(0.7, 0.9), height: r(1.2, 1.7), band: RIDDEN },
};

export const DECORATION_SPECS: Readonly<Record<string, KindSpec>> = {
  // --- Vehicles and people (city life) -------------------------------------
  car: (v) => {
    // Variants: look × 4 + side along the axes, then the same on the diagonals.
    const looks = VEHICLE_BODIES.length;
    const diagonal = v >= looks * 4;
    const kind = VEHICLE_BODIES[Math.floor(v / 4) % looks]!.kind;
    const size = VEHICLE_SIZES[kind];
    return diagonal
      ? {
          what: `${kind} turning, seen along a diagonal`,
          // The side across the view: its width to its length.
          span: r(size.width[0], size.length[1]),
          height: r(0, 99),
          diagonal: true,
          band: size.band,
        }
      : {
          what: `${kind} along a road`,
          span: r(box(size.length[0], size.width[0]), box(size.length[1], size.width[1])),
          height: size.height,
          band: size.band,
        };
  },
  walker: {
    what: "person",
    span: r(box(0.5, 0.3), box(0.6, 0.4)),
    height: r(1.7, 1.8),
    base: box(0.5, 0.3),
    band: PEOPLE,
  },
  lorry: {
    what: "lorry in a loading bay",
    span: r(box(8, 2.5), box(11, 4.5)),
    // The loading bay widens the box the height is read above: read lower.
    height: r(2.6, 4),
    band: TRUE,
  },

  // --- Park furniture -------------------------------------------------------
  bench: {
    what: "park bench",
    span: r(box(1.6, 0.6), box(2, 0.75)),
    height: r(0.8, 0.95),
    band: FURNITURE,
  },
  picnic: {
    what: "picnic table with benches",
    span: r(box(1.8, 1.5), box(2.1, 1.8)),
    // Read above the back bench, the table top shows only a little higher.
    height: r(0.3, 0.8),
    band: FURNITURE,
  },
  lamp: (v) =>
    [
      { what: "park lantern post", span: r(0.4, 1), height: r(3.5, 4.5), base: 0.4 },
      { what: "double-headed park lamp", span: r(1.2, 2.2), height: r(3.8, 5), base: 0.4 },
      { what: "bollard light", span: r(0.2, 0.5), height: r(0.8, 1.1), base: 0.3 },
      { what: "floodlight mast", span: r(1.5, 4), height: r(10, 20), base: 0.6 },
    ].map((s) => ({ ...s, band: FURNITURE }))[v]! as Spec,
  fountain: {
    what: "fountain",
    span: r(round(3), round(8)),
    height: r(0.8, 5),
    centred: true,
  },
  statue: {
    what: "monument on a pedestal",
    span: r(box(2, 2), box(5.5, 5.5)),
    height: r(2.5, 10),
    centred: true,
  },
  pavilion: (v) =>
    v === 0
      ? { what: "gazebo", span: r(round(3.5), round(5.5)), height: r(3.5, 5.5), centred: true }
      : { what: "bandstand", span: r(box(6, 6), box(8, 8)), height: r(5, 7), centred: true },
  playground: (v) =>
    [
      { what: "swing frame", span: r(box(3, 1.8), box(4, 2.5)), height: r(2.2, 2.6) },
      { what: "slide tower", span: r(box(3.5, 1.5), box(5, 2)), height: r(2.5, 3.5) },
      { what: "climbing frame", span: r(box(2.5, 2.5), box(3.5, 3.5)), height: r(2, 3) },
      { what: "sandpit with spring rider", span: r(box(3, 3), box(6, 6)), height: r(0.6, 1) },
    ].map((s) => ({ ...s, band: FURNITURE }))[v % 4]! as Spec,
  court: {
    what: "ball court, 2 × 2 tiles",
    span: r(box(2 * TILE, 2 * TILE)),
    height: r(0, 0),
    flat: true,
    band: TRUE,
  },
  pitch: {
    what: "small football pitch, 4 × 4 tiles",
    span: r(box(4 * TILE, 4 * TILE)),
    height: r(0, 0),
    flat: true,
    band: TRUE,
  },
  footpath: {
    what: "footpath piece",
    span: r(2, box(TILE, TILE)),
    height: r(0, 0),
    flat: true,
    band: TRUE,
  },
  flowerbed: {
    what: "raised flowerbed",
    span: r(box(4, 4), box(TILE, TILE)),
    height: r(0, 0),
    flat: true,
    band: TRUE,
  },

  // --- Plants ---------------------------------------------------------------
  tree: { what: "broadleaf tree", span: r(round(3.5), round(9)), height: r(7, 16), base: 1 },
  autumn: { what: "autumn tree", span: r(round(3.5), round(9)), height: r(7, 16), base: 1 },
  birch: { what: "birch", span: r(round(2), round(8)), height: r(8, 18), base: 1 },
  blossom: { what: "blossom tree", span: r(round(3.5), round(8.5)), height: r(5, 12), base: 1 },
  pine: { what: "pine", span: r(round(2.5), round(8)), height: r(8, 20), base: 1 },
  "dead-tree": { what: "bare tree", span: r(round(5), round(8.5)), height: r(6, 14), base: 1 },
  bush: { what: "bush", span: r(box(1.5, 1.5), box(5, 5)), height: r(0.6, 2.5) },
  hedge: { what: "hedge", span: r(box(3, 1), box(TILE, TILE)), height: r(0.8, 2.5) },
  reeds: { what: "reeds", span: r(box(1.5, 1.5), box(4, 4)), height: r(1, 3.5), base: 2 },
  flowers: { what: "flowers", span: r(box(1.5, 1.5), box(4, 4)), height: r(0, 0), flat: true },
  weeds: { what: "weeds", span: r(box(2, 2), box(5, 5)), height: r(0, 0), flat: true },

  // --- Gardens, yards, farms ------------------------------------------------
  fence: {
    what: "garden fence along a tile edge",
    span: r(TILE + 0.3, TILE + 1),
    height: r(1, 1.8),
  },
  "garden-hedge": { what: "garden hedge", span: r(TILE + 0.5, TILE + 1.5), height: r(1, 2) },
  "garden-wall": { what: "garden wall", span: r(TILE + 0.3, TILE + 1), height: r(0.9, 1.8) },
  "yard-fence": { what: "yard mesh fence", span: r(TILE + 0.3, TILE + 1), height: r(2, 2.8) },
  driveway: { what: "driveway", span: r(box(6, 3), box(TILE, TILE)), height: r(0, 0), flat: true },
  patio: { what: "patio with table", span: r(box(3, 3), box(6, 6)), height: r(1.5, 2.5) },
  "front-steps": {
    what: "steps up a terrace wall",
    span: r(box(3, 2), box(TILE, TILE)),
    height: r(0, 4.5),
  },
  "yard-stock": (v) =>
    v % 12 === 2 || v % 12 === 3
      ? {
          what: "stacked containers",
          span: r(box(6, 2.4), box(TILE, TILE)),
          height: r(2.6, 5.5),
        }
      : { what: "yard load", span: r(box(3, 2), box(TILE, TILE)), height: r(0.5, 3) },
  farmhouse: { what: "farmhouse, 2 × 2 tiles", span: r(box(16, 16)), height: r(0, 12) },
  farmstead: { what: "farmstead, 4 × 4 tiles", span: r(box(32, 32)), height: r(0, 14) },
};

/**
 * Kinds that are not measured, each with the reason. Keep this short: an
 * entry here is a thing the check cannot see.
 */
export const EXEMPT: Readonly<Record<string, string>> = {};

/**
 * Buildings: how tall the tallest building of a family may stand on each
 * footprint, in metres. Buildings come from pak128 (the cars' own set, at the
 * same halving) and from scripts/art/hdmodels.ts, whose storey is held to 3 m
 * by the check, so this is a ceiling against an import at the wrong scale, not
 * a measure of each storey.
 */
export const BUILDING_CEILINGS: Readonly<Record<string, number>> = {
  residential: 20,
  village: 20,
  brick: 45,
  industrial: 45,
  civic: 100,
  modern: 80,
};

/** A storey, in metres (docs/ART_DIRECTION.md §3). */
export const STOREY_METRES = 3;
