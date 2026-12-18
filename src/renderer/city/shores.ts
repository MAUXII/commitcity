import { fractalField, noiseField } from "@/core/generation/landscape";
import { type CityModel, WATER_BODIES, type WaterBody } from "@/core/model";
import {
  type Orientation,
  type TileSize,
  inverseOrientation,
  rotatePoint,
  rotateTile,
} from "@/core/view";

// Shores are painted pixel by pixel from a continuous field instead of being
// assembled from tile-shaped pieces, so a coast does not follow the tile grid.
// For a point in the world the field is a signed distance to the shore, in tiles:
// negative in the water, positive on land. It comes from soft minimum distances
// to the centers of the nearest water and land tiles (which rounds every corner
// and turns a staircase of tiles into a slanted line), roughened by noise. The
// distance then picks the colour: deep, shallow, surf, wet sand, beach, mud,
// stones or a canal's stone quay, each water body with its own banks.

type Rgb = readonly [number, number, number];

/** Painted pixels per world pixel: the density of the ground tiles. */
export const SHORE_DENSITY = 2;

/** Tiles within this many steps of the other class (water or land) are painted. */
const REACH = 2;
/** Field samples per tile along each axis; pixels interpolate between them. */
const STEPS = 8;
/** How far the field looks for tile centers, in tiles. */
const RADIUS = 2.5;
/** Softness of the soft minimum distance: natural shores, and a canal's walls. */
const SOFT = 0.3;
const TIGHT = 0.06;
/**
 * For a lattice point at a fraction (a, b) / STEPS of its tile: the tiles within
 * RADIUS of it (offsets from its tile), their distances and soft weights.
 */
const OFFSETS: { dx: number; dy: number; d: number; soft: number; tight: number }[][] = [];
for (let a = 0; a < STEPS; a++)
  for (let b = 0; b < STEPS; b++) {
    const list: (typeof OFFSETS)[number] = [];
    const fu = a / STEPS;
    const fv = b / STEPS;
    for (let dy = Math.floor(fv - RADIUS); dy <= Math.floor(fv + RADIUS); dy++)
      for (let dx = Math.floor(fu - RADIUS); dx <= Math.floor(fu + RADIUS); dx++) {
        const d = Math.hypot(fu - dx - 0.5, fv - dy - 0.5);
        if (d > RADIUS) continue;
        list.push({ dx, dy, d, soft: Math.exp(-d / SOFT), tight: Math.exp(-d / TIGHT) });
      }
    OFFSETS[a * STEPS + b] = list;
  }

const DEEP: Rgb = [50, 118, 150];
const WATER: Record<WaterBody, { shallow: Rgb; mid: Rgb; deep: Rgb; depth: number }> = {
  sea: { shallow: [98, 192, 186], mid: [64, 150, 168], deep: DEEP, depth: 0.75 },
  lake: { shallow: [96, 156, 140], mid: [62, 130, 150], deep: DEEP, depth: 0.7 },
  river: { shallow: [92, 150, 132], mid: [60, 128, 148], deep: [54, 120, 146], depth: 0.7 },
  canal: { shallow: [58, 118, 138], mid: [54, 114, 138], deep: [50, 110, 136], depth: 0.6 },
  pond: { shallow: [96, 150, 128], mid: [66, 132, 146], deep: [58, 124, 146], depth: 0.6 },
};
const SURF: Rgb = [196, 228, 222];
const SAND: Rgb = [222, 204, 152];
const WET_SAND: Rgb = [184, 164, 116];
const MUD: Rgb = [112, 92, 62];
const WET_MUD: Rgb = [92, 78, 56];
const BANK_GRASS: Rgb = [78, 118, 40];
const STONES: Rgb[] = [
  [112, 110, 104],
  [146, 142, 132],
  [176, 172, 160],
  [204, 200, 188],
];
const QUAY_TOP: Rgb = [198, 190, 172];
const QUAY_EDGE: Rgb = [158, 150, 136];
const QUAY_WALL: Rgb = [96, 92, 86];

export interface ShorePainter {
  /** View-space tiles ("x,y") that the painter covers, land or water. */
  zone: ReadonlySet<string>;
  /**
   * Paints the zone's pixels that fall in a screen rectangle (1× world pixels),
   * at `density` pixels per world pixel (SHORE_DENSITY unless given).
   */
  paint(
    left: number,
    top: number,
    width: number,
    height: number,
    density?: number,
  ): ImageData | null;
}

export function shorePainter(
  model: Pick<CityModel, "bounds" | "ground">,
  orientation: Orientation,
  tile: TileSize,
): ShorePainter {
  const { minX, minY, maxX, maxY } = model.bounds;
  const cols = maxX - minX + 1;
  const rows = maxY - minY + 1;
  // -1 for land, else the index of the water body.
  const cls = new Int8Array(cols * rows).fill(-1);
  for (const g of model.ground)
    if (g.kind === "water")
      cls[(g.y - minY) * cols + (g.x - minX)] = g.variant % WATER_BODIES.length;
  // Past the map the edge goes on, as the backdrop draws it.
  const classAt = (x: number, y: number) => {
    const cx = Math.min(maxX, Math.max(minX, x)) - minX;
    const cy = Math.min(maxY, Math.max(minY, y)) - minY;
    return cls[cy * cols + cx]!;
  };

  // Where a canal leaves town the river keeps stone banks and calm water for a
  // few tiles, fading into natural banks: steps along the water from the canal.
  const LOCK = 6;
  const canalSteps = new Uint8Array(cols * rows).fill(LOCK);
  {
    const queue: number[] = [];
    const canal = WATER_BODIES.indexOf("canal");
    cls.forEach((c, i) => {
      if (c === canal) {
        canalSteps[i] = 0;
        queue.push(i);
      }
    });
    for (let head = 0; head < queue.length; head++) {
      const i = queue[head]!;
      const d = canalSteps[i]! + 1;
      if (d >= LOCK) continue;
      const x = i % cols;
      for (const j of [x + 1 < cols ? i + 1 : -1, x > 0 ? i - 1 : -1, i + cols, i - cols])
        if (j >= 0 && j < cls.length && cls[j]! >= 0 && canalSteps[j]! > d) {
          canalSteps[j] = d;
          queue.push(j);
        }
    }
  }
  const lockAt = (x: number, y: number) => {
    const cx = Math.min(maxX, Math.max(minX, x)) - minX;
    const cy = Math.min(maxY, Math.max(minY, y)) - minY;
    return 1 - canalSteps[cy * cols + cx]! / LOCK;
  };

  // Tiles near a shore, in world space, and in view space for the renderer.
  const near = new Uint8Array(cols * rows);
  const zone = new Set<string>();
  const inverse = inverseOrientation(orientation);
  // rotatePoint is linear: its matrix, from the images of the unit vectors.
  const ex = rotatePoint({ x: 1, y: 0 }, inverse);
  const ey = rotatePoint({ x: 0, y: 1 }, inverse);
  const rx = [ex.x, ey.x] as const;
  const ry = [ex.y, ey.y] as const;
  for (let y = minY; y <= maxY; y++)
    for (let x = minX; x <= maxX; x++) {
      const wet = classAt(x, y) >= 0;
      let found = false;
      for (let dy = -REACH; dy <= REACH && !found; dy++)
        for (let dx = -REACH; dx <= REACH && !found; dx++)
          if (classAt(x + dx, y + dy) >= 0 !== wet) found = true;
      if (!found) continue;
      near[(y - minY) * cols + (x - minX)] = 1;
      const v = rotateTile({ x, y }, orientation);
      zone.add(`${v.x},${v.y}`);
    }

  // The field on a lattice of STEPS samples per tile, filled on demand.
  const M = 3;
  const lw = (cols + 2 * M) * STEPS + 1;
  const lh = (rows + 2 * M) * STEPS + 1;
  const field = new Float32Array(lw * lh).fill(NaN);
  const body = new Int8Array(lw * lh);
  const coarse = fractalField("shore:coarse", 1.7);
  const fine = noiseField("shore:fine", 0.4);
  const bankField = fractalField("shore:bank", 2.6);
  const rockField = fractalField("shore:rock", 1.3);
  const bank = new Float32Array(lw * lh);
  /** Depth of the water: from the land only, so it does not ripple tile by tile. */
  const deep = new Float32Array(lw * lh);
  const rock = new Float32Array(lw * lh);
  /** 1 where a river leaves a canal, 0 from LOCK steps on. */
  const lock = new Float32Array(lw * lh);

  const sample = (i: number, j: number) => {
    const at = j * lw + i;
    if (!Number.isNaN(field[at]!)) return at;
    const u = minX - M + i / STEPS;
    const v = minY - M + j / STEPS;
    // Lattice points sit at fixed fractions of a tile, so the distances to the
    // tile centers around them, and their weights, come from a table.
    const ti = Math.floor(u);
    const tj = Math.floor(v);
    const around = OFFSETS[(i % STEPS) * STEPS + (j % STEPS)]!;
    const softmin = (canal: boolean) => {
      let sw = 0;
      let sl = 0;
      let best = Infinity;
      let kind = 0;
      for (const o of around) {
        const c = classAt(ti + o.dx, tj + o.dy);
        const e = canal ? o.tight : o.soft;
        if (c >= 0) {
          sw += e;
          if (o.d < best) {
            best = o.d;
            kind = c;
          }
        } else sl += e;
      }
      const k = canal ? TIGHT : SOFT;
      const dw = sw > 0 ? -k * Math.log(sw) : RADIUS;
      const dl = sl > 0 ? -k * Math.log(sl) : RADIUS;
      return { f: (dw - dl) / 2, dl, kind, wet: sw > 0 };
    };
    const soft = softmin(false);
    let f = soft.f;
    let depth = soft.dl - 0.5;
    const kind = soft.wet ? soft.kind : classAt(Math.floor(u), Math.floor(v));
    const b = WATER_BODIES[Math.max(0, kind)]!;
    const l = b === "river" ? lockAt(Math.floor(u), Math.floor(v)) : 0;
    if (b === "canal") {
      // A canal is built: straight walls, square corners.
      f = softmin(true).f;
    } else {
      // Natural shores wander: bays and spits at the scale of a tile, a ragged
      // edge below it. Small water (ponds, rivers) wanders less.
      const amount = (b === "sea" ? 0.3 : b === "lake" ? 0.22 : 0.14) * (1 - l);
      const wander = (coarse(u, v) - 0.5) * 2 * amount + (fine(u, v) - 0.5) * 0.12;
      f += wander;
      depth -= wander;
    }
    field[at] = f;
    deep[at] = Math.max(-f, depth);
    body[at] = Math.max(0, kind);
    bank[at] = bankField(u, v);
    rock[at] = rockField(u, v);
    lock[at] = l;
    return at;
  };

  // Bilinear field values at a world point, left in these variables: the paint
  // loop runs for millions of pixels, so it allocates nothing.
  let F = 0;
  let B = 0;
  let R = 0;
  let D = 0;
  let L = 0;
  let K: WaterBody = "sea";
  const lookup = (u: number, v: number) => {
    const fi = (u - minX + M) * STEPS;
    const fj = (v - minY + M) * STEPS;
    const i = Math.max(0, Math.min(lw - 2, Math.floor(fi)));
    const j = Math.max(0, Math.min(lh - 2, Math.floor(fj)));
    const a = fi - i;
    const c = fj - j;
    const p00 = sample(i, j);
    const p10 = sample(i + 1, j);
    const p01 = sample(i, j + 1);
    const p11 = sample(i + 1, j + 1);
    const w00 = (1 - a) * (1 - c);
    const w10 = a * (1 - c);
    const w01 = (1 - a) * c;
    const w11 = a * c;
    F = field[p00]! * w00 + field[p10]! * w10 + field[p01]! * w01 + field[p11]! * w11;
    B = bank[p00]! * w00 + bank[p10]! * w10 + bank[p01]! * w01 + bank[p11]! * w11;
    R = rock[p00]! * w00 + rock[p10]! * w10 + rock[p01]! * w01 + rock[p11]! * w11;
    D = deep[p00]! * w00 + deep[p10]! * w10 + deep[p01]! * w01 + deep[p11]! * w11;
    L = lock[p00]! * w00 + lock[p10]! * w10 + lock[p01]! * w01 + lock[p11]! * w11;
    K = WATER_BODIES[body[a < 0.5 ? (c < 0.5 ? p00 : p01) : c < 0.5 ? p10 : p11]!]!;
  };

  const color = (u: number, v: number, px: number, py: number): Rgb | null => {
    lookup(u, v);
    const f = F;
    const b = B;
    const r = R;
    const kind = K;
    const grain = hash(px, py);
    const dither = ((px & 1) + 2 * (py & 1)) / 4;
    if (kind === "canal") {
      if (f > 0.16) return null;
      if (f > 0.04) return f > 0.13 ? QUAY_EDGE : shade(QUAY_TOP, grain, 6);
      if (f > -0.05) return QUAY_WALL;
      return water(WATER.canal, -f, grain, dither, false);
    }
    // Leaving a canal, a river's water and banks change over a few tiles.
    const w = L > 0 ? towardCanal(kind, L) : WATER[kind];
    if (f <= 0) {
      // Surf on the sea, a faint lighter line on still water.
      if (kind === "sea" && f > -0.05 - (b - 0.5) * 0.04) return shade(SURF, grain, 5);
      if (kind !== "sea" && f > -0.025) return shade(mixRgb(w.shallow, SURF, 0.25), grain, 4);
      return water(w, D, grain, dither, true);
    }
    // The bank: its kind and width wander along the shore.
    const rocky = r + L * 0.6 > (kind === "sea" ? 0.64 : 0.68);
    let width: number;
    let surface: "sand" | "mud" | "grass" | "stones";
    if (rocky) {
      surface = "stones";
      width = 0.12 + Math.max(0, r + L * 0.6 - 0.64) * 0.9;
    } else if (kind === "sea") {
      surface = "sand";
      width = 0.3 + b * 0.75;
    } else if (b < 0.32) {
      surface = "sand";
      width = 0.08 + b * 0.5;
    } else if (b < (kind === "river" ? 0.6 : 0.7)) {
      surface = "grass";
      width = 0.05;
    } else {
      surface = "mud";
      width = 0.06 + (b - 0.6) * 0.5;
    }
    // A dithered rim blends the bank into the ground beside it.
    const rim = 0.05;
    if (f > width + rim) return null;
    if (f > width && grain / 255 < (f - width) / rim) return null;
    switch (surface) {
      case "sand":
        if (f < 0.07) return shade(WET_SAND, grain, 6);
        return grain > 246 ? WET_SAND : shade(SAND, grain, 7);
      case "mud":
        return shade(f < 0.05 ? WET_MUD : MUD, grain, 8);
      case "grass":
        return shade(BANK_GRASS, grain, 6);
      case "stones": {
        // Pebbles in cells of 3 × 2 pixels, lit from the upper left.
        const cell = hash(Math.floor(px / 3) + 7, Math.floor(py / 2) + 3);
        const tone = cell % 3;
        const lit = px % 3 === 0 && py % 2 === 0;
        return STONES[Math.min(3, tone + (lit ? 1 : 0))]!;
      }
    }
  };

  // The zone's tiles as numbers, read once: every chunk's paint goes through them.
  const zoneTiles = new Int32Array(zone.size * 2);
  {
    let n = 0;
    for (const key of zone) {
      const comma = key.indexOf(",");
      zoneTiles[n++] = Number(key.slice(0, comma));
      zoneTiles[n++] = Number(key.slice(comma + 1));
    }
  }

  return {
    zone,
    paint(left, top, width, height, density = SHORE_DENSITY) {
      const d = density;
      const pw = Math.ceil(width * d);
      const ph = Math.ceil(height * d);
      let image: ImageData | null = null;
      // Only the zone's tiles: iterate them and their pixel boxes.
      for (let t = 0; t < zoneTiles.length; t += 2) {
        const vx = zoneTiles[t]!;
        const vy = zoneTiles[t + 1]!;
        const sx = ((vx - vy) * tile.width) / 2;
        const sy = ((vx + vy) * tile.height) / 2;
        if (sx + tile.width / 2 < left || sx - tile.width / 2 > left + width) continue;
        if (sy + tile.height < top || sy > top + height) continue;
        const x0 = Math.max(0, Math.floor((sx - tile.width / 2 - left) * d));
        const x1 = Math.min(pw, Math.ceil((sx + tile.width / 2 - left) * d));
        const y0 = Math.max(0, Math.floor((sy - top) * d));
        const y1 = Math.min(ph, Math.ceil((sy + tile.height - top) * d));
        if (x0 >= x1 || y0 >= y1) continue;
        for (let py = y0; py < y1; py++) {
          // The diamond's span on this row, a pixel wider each side; the exact
          // test below keeps only the pixels whose centers are in the tile.
          const wy = top + (py + 0.5) / d;
          const half = (tile.width / 2) * (1 - Math.abs((wy - sy) / (tile.height / 2) - 1));
          const r0 = Math.max(x0, Math.floor((sx - half - left) * d) - 1);
          const r1 = Math.min(x1, Math.ceil((sx + half - left) * d) + 1);
          for (let px = r0; px < r1; px++) {
            const wx = left + (px + 0.5) / d;
            const vxf = wy / tile.height + wx / tile.width;
            const vyf = wy / tile.height - wx / tile.width;
            if (Math.floor(vxf) !== vx || Math.floor(vyf) !== vy) continue;
            // View to world: the inverse rotation, written out.
            const ux = rx[0] * vxf + rx[1] * vyf;
            const uy = ry[0] * vxf + ry[1] * vyf;
            // Grain, dither and pebbles follow the screen's pixel grid.
            const c = color(ux, uy, Math.round(left * d) + px, Math.round(top * d) + py);
            if (!c) continue;
            image ??= new ImageData(pw, ph);
            const o = (py * pw + px) * 4;
            image.data[o] = c[0];
            image.data[o + 1] = c[1];
            image.data[o + 2] = c[2];
            image.data[o + 3] = 255;
          }
        }
      }
      return image;
    },
  };
}

const BANDS = 6;
/** Each water's band colours, made once. */
const bandColours = new WeakMap<object, Rgb[]>();

/** Water by depth (tiles below the shore line), in hard bands with a dithered edge. */
function water(
  w: (typeof WATER)[WaterBody],
  depth: number,
  grain: number,
  dither: number,
  sparkle: boolean,
): Rgb {
  const t = Math.min(1, depth / w.depth);
  const level = Math.min(BANDS, Math.floor(t * BANDS + dither * 0.9));
  let colours = bandColours.get(w);
  if (!colours) {
    colours = [];
    for (let i = 0; i <= BANDS; i++) {
      const s = i / BANDS;
      colours.push(
        s < 0.5 ? mixRgb(w.shallow, w.mid, s * 2) : mixRgb(w.mid, w.deep, (s - 0.5) * 2),
      );
    }
    bandColours.set(w, colours);
  }
  const c = colours[level]!;
  if (sparkle && grain > 251) return mixRgb(c, [230, 240, 240], 0.35);
  return c;
}

/** A river's water partway to a canal's, in 32 steps, made once each. */
const canalMix = new Map<number, (typeof WATER)[WaterBody]>();
function towardCanal(kind: WaterBody, t: number): (typeof WATER)[WaterBody] {
  const step = Math.round(t * 32);
  const key = WATER_BODIES.indexOf(kind) * 64 + step;
  let w = canalMix.get(key);
  if (!w) canalMix.set(key, (w = mixWater(WATER[kind], WATER.canal, step / 32)));
  return w;
}

function mixWater(
  a: (typeof WATER)[WaterBody],
  b: (typeof WATER)[WaterBody],
  t: number,
): (typeof WATER)[WaterBody] {
  return {
    shallow: mixRgb(a.shallow, b.shallow, t),
    mid: mixRgb(a.mid, b.mid, t),
    deep: mixRgb(a.deep, b.deep, t),
    depth: a.depth + (b.depth - a.depth) * t,
  };
}

function mixRgb(a: Rgb, b: Rgb, t: number): Rgb {
  return [
    Math.round(a[0] + (b[0] - a[0]) * t),
    Math.round(a[1] + (b[1] - a[1]) * t),
    Math.round(a[2] + (b[2] - a[2]) * t),
  ];
}

/** Scratch colour that `shade` returns: read at once, before the next call. */
const shaded: [number, number, number] = [0, 0, 0];

/** A colour varied by a pixel's grain, ± `amount`. */
function shade(c: Rgb, grain: number, amount: number): Rgb {
  const k = Math.round(((grain % 16) / 15 - 0.5) * 2 * amount);
  shaded[0] = c[0] + k;
  shaded[1] = c[1] + k;
  shaded[2] = c[2] + k;
  return shaded;
}

function hash(x: number, y: number): number {
  let h = Math.imul(x, 0x27d4eb2d) ^ Math.imul(y, 0x165667b1);
  h = Math.imul(h ^ (h >>> 15), 0x2c1b3c6d);
  h ^= h >>> 13;
  return (h >>> 0) & 255;
}
