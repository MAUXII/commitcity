import { hash53 } from "@/core/random";
import type { StreetGrid } from "./grid";
import { fractalField, noiseField } from "./landscape";

// The geography a city is built in (ADR 0001: pure and deterministic). Every
// account gets one of a few archetypes, from a hash of its login: a coast with a
// bay, a cape between two seas, a river through town, a lake district, a forest
// settlement, open farmland, or a valley between rocky highlands. Water is a
// function of world position, so it never depends on the repositories; the city
// then grows around it (blocks that would stand in water are skipped) and
// bridges carry its streets over a river.

export type Archetype = "coast" | "cape" | "river" | "lakes" | "forest" | "plains" | "valley";

export const ARCHETYPES: readonly Archetype[] = [
  "coast",
  "river",
  "lakes",
  "plains",
  "cape",
  "forest",
  "valley",
];

/** Kinds of natural water; a canal is the river's straight, walled stretch through town. */
export type WaterKind = "sea" | "lake" | "river" | "canal";

/** A straight river channel through town: tiles `lo..hi` across `axis`'s perpendicular. */
export interface RiverBand {
  /** The river runs along this axis. */
  axis: "x" | "y";
  /** First and last tile of the band across the river (the grid row or column). */
  lo: number;
  hi: number;
}

export interface Geography {
  archetype: Archetype;
  /** Natural water at a tile, or null for land. */
  water(x: number, y: number): WaterKind | null;
  /** The river's straight stretch through town, where streets cross on bridges. */
  band: RiverBand | null;
  /** Added to the woods noise: more forest (forest settlement) or less (plains). */
  woods: number;
  /** Share of open land near town that is farmland, 0..1. */
  farms: number;
  /** 0..1: how far a tile is into rocky highland (valley archetype). */
  highland(x: number, y: number): number;
}

/** Sides as in the model: 0 = +x, 1 = +y, 2 = -x, 3 = -y. */
const DIRS = [
  [1, 0],
  [0, 1],
  [-1, 0],
  [0, -1],
] as const;

/** The archetype of an account. */
export function archetypeOf(owner: string): Archetype {
  return ARCHETYPES[hash53(`${owner}:geography`) % ARCHETYPES.length]!;
}

export function geographyFor(
  owner: string,
  grid: StreetGrid,
  archetype = archetypeOf(owner),
): Geography {
  const h = (salt: string, n: number) => hash53(`${owner}:geo:${salt}`) % n;
  const none = () => 0;
  let water: (x: number, y: number) => WaterKind | null = () => null;
  let band: RiverBand | null = null;
  let woods = 0;
  let farms = 0.38;
  let highland: (x: number, y: number) => number = none;

  /** Sea beyond a ragged coast `near` tiles from the center on `side`, with a bay. */
  const sea = (side: number, near: number) => {
    const [dx, dy] = DIRS[side]!;
    const bayAt = (h(`bay-at:${side}`, 2) ? 1 : -1) * (6 + h(`bay-off:${side}`, 10));
    const bayDepth = 4 + h(`bay-depth:${side}`, 5);
    const bayWidth = 4 + h(`bay-width:${side}`, 4);
    const coastLine = fractalField(`${owner}:coast:${side}`, 14);
    const shore = noiseField(`${owner}:shore:${side}`, 3);
    const island = fractalField(`${owner}:island:${side}`, 11);
    return (x: number, y: number): boolean => {
      const along = x * dx + y * dy;
      const t = dx !== 0 ? y : x;
      const coast =
        near +
        (coastLine(t, 0) * 2 - 1) * 4 -
        bayDepth * Math.exp(-(((t - bayAt) / bayWidth) ** 2)) +
        (shore(x, y) - 0.5) * 2;
      if (along <= coast) return false;
      // Wooded islands out in the bay.
      return !(along > coast + 7 && island(x, y) > 0.74);
    };
  };

  /** Lakes: blobs of water with ragged shores, away from the center. */
  const lakes = (count: number, minR: number, maxR: number, minD: number, maxD: number) => {
    const list = Array.from({ length: count }, (_, i) => {
      const angle = (h(`lake-a:${i}`, 360) * Math.PI) / 180;
      const dist = minD + h(`lake-d:${i}`, maxD - minD + 1);
      const r = minR + h(`lake-r:${i}`, maxR - minR + 1);
      const shoreline = fractalField(`${owner}:lake:${i}`, 4);
      return { cx: Math.cos(angle) * dist, cy: Math.sin(angle) * dist, r, shoreline };
    });
    return (x: number, y: number): boolean =>
      list.some(({ cx, cy, r, shoreline }) => {
        const d = Math.hypot((x - cx) * 0.9, y - cy);
        if (d > r + 3) return false;
        return d < r * (0.75 + 0.5 * shoreline(x, y));
      });
  };

  /**
   * A river along `axis`. In town it is a canal: a straight channel down the grid
   * row or column `index`, its streets the embankments. Past the town it leaves
   * the band and turns into a natural river that meanders, narrows and widens.
   */
  const river = (axis: "x" | "y", index: number, town: number) => {
    const across = axis === "x" ? "y" : "x";
    const lo = grid.start(across, index);
    const hi = lo + grid.span(across, index) - 1;
    band = { axis, lo, hi };
    const middle = (lo + hi) / 2;
    const room = (hi - lo + 1) / 2;
    // The canal leaves a strip of embankment between the water and each street.
    const canal = Math.max(0.9, room - 1.1);
    const width = fractalField(`${owner}:width`, 9);
    const meander = fractalField(`${owner}:meander`, 16);
    const wiggle = fractalField(`${owner}:wiggle`, 5);
    const courses = new Map<number, [center: number, half: number]>();
    return (x: number, y: number): WaterKind | null => {
      const t = axis === "x" ? x : y;
      const c = axis === "x" ? y : x;
      const out = Math.max(0, Math.abs(t) - town);
      if (out === 0) return Math.abs(c - middle) <= canal ? "canal" : null;
      // The course depends on t alone: measured once per step along the river.
      let course = courses.get(t);
      if (!course) {
        // Leaving town the channel eases out of the band into broad bends.
        const ease = Math.min(1, out / 12);
        const natural = 1 + width(t, 0) * 2.2;
        const half = canal + (natural - canal) * ease;
        const swing = ease * (9 * (meander(t, 0) * 2 - 1) + 1.5 * (wiggle(t, 0) * 2 - 1));
        course = [middle + swing, half];
        courses.set(t, course);
      }
      return Math.abs(c - course[0]) <= course[1] ? "river" : null;
    };
  };

  const side = h("side", 4);
  const axis = h("axis", 2) ? "x" : "y";
  // Rows 0 and 1 hold the main street; a river runs a block or two away from it.
  const riverIndex = axis === "x" ? [2, -1, 3, -2][h("row", 4)]! : [1, -1, 2, -2][h("row", 4)]!;

  switch (archetype) {
    case "coast": {
      const s = sea(side, 9 + h("near", 5));
      const l = lakes(1, 2, 4, 16, 24);
      water = (x, y) => (s(x, y) ? "sea" : l(x, y) ? "lake" : null);
      farms = 0.3;
      break;
    }
    case "cape": {
      const a = sea(side, 8 + h("near", 4));
      const b = sea((side + 1) % 4, 11 + h("near2", 5));
      water = (x, y) => (a(x, y) || b(x, y) ? "sea" : null);
      woods = 0.04;
      farms = 0.22;
      break;
    }
    case "river": {
      const r = river(axis, riverIndex, 10);
      const l = lakes(1, 3, 5, 18, 26);
      water = (x, y) => r(x, y) ?? (l(x, y) ? "lake" : null);
      farms = 0.42;
      break;
    }
    case "lakes": {
      const l = lakes(4, 3, 7, 10, 26);
      water = (x, y) => (l(x, y) ? "lake" : null);
      woods = 0.06;
      farms = 0.26;
      break;
    }
    case "forest": {
      const l = lakes(2, 2, 4, 12, 22);
      water = (x, y) => (l(x, y) ? "lake" : null);
      woods = 0.16;
      farms = 0.1;
      break;
    }
    case "plains": {
      // Open farmland with a small river winding past, well out of town.
      const offset = (h("plains-river", 2) ? 1 : -1) * (16 + h("plains-off", 6));
      const brook = fractalField(`${owner}:brook`, 12);
      water = (x, y) => {
        const t = axis === "x" ? x : y;
        const c = axis === "x" ? y : x;
        const centre = offset + (brook(t, 0) * 2 - 1) * 6;
        return Math.abs(c - centre) <= 1 ? "river" : null;
      };
      woods = -0.06;
      farms = 0.62;
      break;
    }
    case "valley": {
      // A river down the valley floor, rocky pine-clad highland on both sides.
      const r = river(axis, riverIndex, 9);
      water = r;
      woods = 0.04;
      farms = 0.26;
      const rise = 24 + h("rise", 7);
      const ridge = fractalField(`${owner}:ridge`, 9);
      highland = (x, y) => {
        const c = axis === "x" ? y : x;
        const t = axis === "x" ? x : y;
        const edge = rise + (ridge(t, 0) * 2 - 1) * 4;
        return Math.max(0, Math.min(1, (Math.abs(c) - edge) / 10));
      };
      break;
    }
  }

  // The center block and the block across the main street are always dry land:
  // the first buildings stand there whatever the geography.
  const keep = [grid.rect({ x: 0, y: 0 }), grid.rect({ x: 0, y: 1 })];
  const dry = (x: number, y: number) =>
    keep.some((r) => x >= r.x - 1 && x <= r.x + r.w && y >= r.y - 1 && y <= r.y + r.h);
  const cache = new Map<number, WaterKind | null>();
  return {
    archetype,
    band,
    woods,
    farms,
    highland,
    water(x, y) {
      const k = (x + 4096) * 8192 + (y + 4096);
      let v = cache.get(k);
      if (v === undefined) {
        v = dry(x, y) ? null : water(x, y);
        cache.set(k, v);
      }
      return v;
    },
  };
}
