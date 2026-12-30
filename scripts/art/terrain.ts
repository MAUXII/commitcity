// Ground, road and vegetation art (ART_DIRECTION.md §10). Run: pnpm art
import { join } from "node:path";
import {
  DECORATION_VARIANT_COUNT,
  GROUND_VARIANT_COUNT,
  WATER_SHAPE_COUNT,
} from "../../src/core/assets";
import { COLORS, CREDITS, Canvas, type Hex, eachDiamondPixel, noise, writeFolder } from "./kit";
import { type HdPart, hbox, hcyl, hpyramid, hsphere, renderHd } from "./hd";
import { type Material, box, cylinder, dome, render } from "./solids";

const W = 32;
const H = 16;

type GroundArt =
  | "grass"
  | "lawn"
  | "meadow"
  | "forest"
  | "dirt"
  | "sand"
  | "field"
  | "rocks"
  | "pavement"
  | "yard";

/** Paving slabs: joints on the 2:1 grid repeat every half tile, so they line up across tiles. */
function pavement(variant: number): Canvas {
  const c = new Canvas(W, H);
  eachDiamondPixel(W, (x, y) => {
    const joint = (x + 2 * y) % 16 === 0 || (((x - 2 * y) % 16) + 16) % 16 === 0;
    c.set(x, y, joint ? COLORS.sidewalkJoint : COLORS.sidewalk);
  });
  for (let i = 0; i < 4; i++)
    c.paint(
      4 + Math.floor(noise("ground", "pavement", variant, "x", i) * 24),
      3 + Math.floor(noise("ground", "pavement", variant, "y", i) * 10),
      COLORS.curb,
    );
  return c;
}

// ---------- high-detail land (density 2, ART_DIRECTION.md §4.4) ----------

/** Land and water are drawn at twice the detail, in free colours, like the buildings. */
const D = 2;
const W2 = W * D;
const H2 = H * D;

type Rgb = readonly [number, number, number];
const unhex = (h: Hex): Rgb =>
  [0, 2, 4].map((i) => parseInt(h.slice(i, i + 2), 16)) as unknown as Rgb;
const hex = ([r, g, b]: Rgb): Hex =>
  [r, g, b]
    .map((v) =>
      Math.max(0, Math.min(255, Math.round(v)))
        .toString(16)
        .padStart(2, "0"),
    )
    .join("");
const mix = (a: Rgb, b: Rgb, t: number): Rgb => [
  a[0] + (b[0] - a[0]) * t,
  a[1] + (b[1] - a[1]) * t,
  a[2] + (b[2] - a[2]) * t,
];
const scale = (a: Rgb, f: number): Rgb => [a[0] * f, a[1] * f, a[2] * f];

/** Bright, clean land tones, matched to the pak128 buildings' grass. */
const LAND = {
  grass: [104, 148, 50],
  lawn: [112, 160, 54],
  meadow: [108, 150, 52],
  sand: [212, 196, 148],
  stone: [
    [86, 84, 82],
    [128, 124, 116],
    [166, 162, 150],
    [202, 198, 186],
  ],
  water: [50, 118, 150],
  shallow: [92, 168, 172],
  wave: [150, 204, 212],
  wetSand: [172, 158, 116],
  dirt: [146, 112, 76],
  yard: [154, 152, 146],
  crops: [
    [
      [112, 84, 52],
      [138, 104, 64],
      [154, 120, 78],
    ],
    [
      [96, 112, 48],
      [96, 150, 44],
      [130, 178, 62],
    ],
    [
      [150, 118, 60],
      [222, 182, 74],
      [240, 210, 110],
    ],
    [
      [118, 100, 58],
      [140, 168, 70],
      [176, 196, 96],
    ],
  ],
} as const satisfies Record<string, unknown>;

/** Smooth noise in [0, 1): bilinear between hashed lattice points `cell` px apart. */
function smooth(seed: string, x: number, y: number, cell: number): number {
  const gx = Math.floor(x / cell);
  const gy = Math.floor(y / cell);
  const fx = x / cell - gx;
  const fy = y / cell - gy;
  const at = (i: number, j: number) => noise(seed, gx + i, gy + j);
  const s = (t: number) => t * t * (3 - 2 * t);
  const top = at(0, 0) + (at(1, 0) - at(0, 0)) * s(fx);
  const bottom = at(0, 1) + (at(1, 1) - at(0, 1)) * s(fx);
  return top + (bottom - top) * s(fy);
}

/** Calm ground in one tone with soft patches and a few blades of grass. */
function lawn(c: Canvas, seed: string, base: Rgb, blades: number) {
  eachDiamondPixel(W2, (x, y) => {
    const v = smooth(seed, x, y, 9) * 0.6 + smooth(seed + "f", x, y, 4) * 0.4;
    c.set(x, y, hex(scale(base, 0.95 + v * 0.1)));
  });
  for (let i = 0; i < blades; i++) {
    const x = 4 + Math.floor(noise(seed, "blade-x", i) * (W2 - 8));
    const y = 3 + Math.floor(noise(seed, "blade-y", i) * (H2 - 6));
    if (!c.opaque(x, y) || !c.opaque(x, y - 1)) continue;
    c.set(x, y, hex(scale(base, 0.86)));
    c.set(x, y - 1, hex(scale(base, 1.1)));
  }
}

/** Every variant of a kind shares its base tone, so tiles meet without seams. */
function land(kind: GroundArt, variant: number): Canvas {
  const c = new Canvas(W2, H2);
  const seed = `land:${kind}:${variant}`;
  const n = (...p: (string | number)[]) => noise(seed, ...p);
  if (kind === "grass") lawn(c, seed, LAND.grass, 14);
  else if (kind === "lawn") {
    // A mown garden lawn: a shade brighter than grass, with faint mowing stripes
    // along the tile's x axis that run on from tile to tile.
    lawn(c, seed, LAND.lawn, 4);
    eachDiamondPixel(W2, (x, y) => {
      if (Math.floor((x + 2 * y) / 16) % 2) c.set(x, y, hex(scale(unhex(c.get(x, y)!), 0.95)));
    });
  } else if (kind === "meadow") {
    lawn(c, seed, LAND.meadow, 18);
    // Wild flowers: one bright petal over a dark stem.
    const petals: Rgb[] = [
      [250, 246, 236],
      [246, 214, 84],
      [196, 150, 230],
      [240, 150, 170],
    ];
    for (let i = 0; i < 7; i++) {
      const x = 6 + Math.floor(n("flower-x", i) * (W2 - 12));
      const y = 5 + Math.floor(n("flower-y", i) * (H2 - 10));
      if (!c.opaque(x, y + 1)) continue;
      c.set(x, y + 1, hex(scale(LAND.meadow, 0.78)));
      c.paint(x, y, hex(petals[(variant + i) % petals.length]!));
    }
  } else if (kind === "forest") {
    // Forest floor: the lawn with a little leaf litter.
    // Forest floor keeps the grass tone, so woods never show the tile grid: the
    // trees' own shadows darken it where they stand close.
    lawn(c, seed, LAND.grass, 6);
    for (let i = 0; i < 10; i++) {
      const x = 4 + Math.floor(n("litter-x", i) * (W2 - 8));
      const y = 3 + Math.floor(n("litter-y", i) * (H2 - 6));
      if (!c.opaque(x, y) || !c.opaque(x + 1, y)) continue;
      const leaf: Rgb = i % 3 ? scale(LAND.grass, 0.82) : [132, 120, 60];
      c.set(x, y, hex(leaf));
      c.set(x + 1, y, hex(scale(leaf, 0.9)));
    }
  } else if (kind === "dirt") {
    // Bare earth: worn tracks and yards, with pebbles and a few tufts at the edge.
    eachDiamondPixel(W2, (x, y) => {
      const v = smooth(seed, x, y, 5);
      c.set(x, y, hex(scale(LAND.dirt, 0.92 + v * 0.14)));
    });
    for (let i = 0; i < 14; i++) {
      const x = 3 + Math.floor(n("pebble-x", i) * (W2 - 6));
      const y = 2 + Math.floor(n("pebble-y", i) * (H2 - 4));
      c.paint(x, y, hex(scale(LAND.dirt, i % 3 ? 0.8 : 1.18)));
    }
    for (let i = 0; i < 6; i++) {
      const x = 3 + Math.floor(n("tuft-x", i) * (W2 - 6));
      const y = 2 + Math.floor(n("tuft-y", i) * (H2 - 4));
      if (c.opaque(x, y - 1)) {
        c.set(x, y, hex(scale(LAND.grass, 0.85)));
        c.set(x, y - 1, hex(LAND.grass));
      }
    }
  } else if (kind === "sand") {
    eachDiamondPixel(W2, (x, y) => {
      const v = smooth(seed, x, y, 6);
      c.set(x, y, hex(scale(LAND.sand, 0.95 + v * 0.08)));
    });
    for (let i = 0; i < 12; i++)
      c.paint(
        3 + Math.floor(n("grain-x", i) * (W2 - 6)),
        2 + Math.floor(n("grain-y", i) * (H2 - 4)),
        hex(scale(LAND.sand, i % 2 ? 0.86 : 1.06)),
      );
  } else if (kind === "rocks") {
    lawn(c, seed, LAND.grass, 10);
    // Two or three boulders, lit from the upper left, each on a soft contact shadow.
    const [dark, shade, face, light] = LAND.stone;
    const count = 2 + (variant % 2);
    for (let i = 0; i < count; i++) {
      const bx = 18 + Math.floor(n("rock-x", i) * 28);
      const by = 11 + Math.floor(n("rock-y", i) * 10);
      const rx = 3 + Math.floor(n("rock-w", i) * 4);
      const ry = Math.max(2, Math.round(rx * 0.75));
      for (let dx = -rx - 1; dx <= rx + 1; dx++)
        c.paint(bx + dx + 1, by + 1, hex(scale(LAND.grass, 0.72)));
      for (let dy = -ry; dy <= 1; dy++)
        for (let dx = -rx; dx <= rx; dx++) {
          const e = (dx / rx) ** 2 + (Math.min(0, dy) / ry) ** 2;
          if (e > 1) continue;
          const lit = -dx / rx - dy / ry;
          const color = dy === 1 ? dark : lit > 0.7 ? light : lit > -0.2 ? face : shade;
          c.paint(bx + dx, by + dy, hex(color));
        }
    }
  } else if (kind === "yard") {
    // Industrial hardstanding (04.5): large concrete slabs whose joints run on
    // from tile to tile (a period of 32 divides the 64 px tile step), worn grey
    // with tyre tracks, oil stains and a few weeds in the joints.
    const base = LAND.yard;
    eachDiamondPixel(W2, (x, y) => {
      const a = (((x + 2 * y) % 32) + 32) % 32;
      const b = (((x - 2 * y) % 32) + 32) % 32;
      const joint = a < 1 || b < 1;
      const v = smooth(seed, x, y, 7) * 0.6 + smooth(seed + "f", x, y, 3) * 0.4;
      // Slabs a shade apart, so the hardstanding reads as poured in bays.
      const slab = noise(
        "yard-slab",
        Math.floor((x + 2 * y + 640) / 32),
        Math.floor((x - 2 * y + 640) / 32),
      );
      const k = (joint ? 0.82 : 0.93 + slab * 0.06) + v * 0.07;
      c.set(x, y, hex(scale(base, k)));
    });
    // Oil stains: a dark core with a softer rim, where lorries stand.
    for (let i = 0; i < 1 + (variant % 3); i++) {
      const cx = 14 + Math.floor(n("oil-x", i) * (W2 - 28));
      const cy = 9 + Math.floor(n("oil-y", i) * (H2 - 18));
      const r = 2 + Math.floor(n("oil-r", i) * 3);
      for (let dy = -r; dy <= r; dy++)
        for (let dx = -2 * r; dx <= 2 * r; dx++) {
          const e = (dx / (2 * r)) ** 2 + (dy / r) ** 2;
          if (e > 1 || !c.opaque(cx + dx, cy + dy)) continue;
          const tone = unhex(c.get(cx + dx, cy + dy)!);
          c.set(cx + dx, cy + dy, hex(scale(tone, e < 0.4 ? 0.8 : 0.9)));
        }
    }
    // Weeds in the joints.
    for (let i = 0; i < 5; i++) {
      const x = 4 + Math.floor(n("weed-x", i) * (W2 - 8));
      const y = 3 + Math.floor(n("weed-y", i) * (H2 - 6));
      const a = (((x + 2 * y) % 32) + 32) % 32;
      if (a > 1 || !c.opaque(x, y) || !c.opaque(x, y - 1)) continue;
      c.set(x, y, hex(scale(LAND.grass, 0.8)));
      c.set(x, y - 1, hex(scale(LAND.grass, 0.95)));
    }
  } else if (kind === "field") {
    // Crop rows along one axis; a period of 8 divides the 64 px tile step, so
    // neighbouring tiles of a field continue each other's rows.
    const [furrow, row, glint] = LAND.crops[variant % LAND.crops.length]!;
    eachDiamondPixel(W2, (x, y) => {
      const p = (((x + 2 * y) % 8) + 8) % 8;
      const v = smooth(seed, x, y, 8);
      const tone = p < 3 ? furrow : p === 7 ? glint : row;
      c.set(x, y, hex(scale(tone, 0.95 + v * 0.1)));
    });
  }
  return c;
}

/**
 * One water shape at high detail. Sides without water get the shore: a thin
 * sandy rim, wet sand, then clear shallows that deepen into the body, with soft
 * ripples. Where two land sides meet, the shore curves round instead of making
 * a square corner, so coasts and banks read as natural lines. Mask bits as for
 * roads: 1 = +x, 2 = +y, 4 = -x, 8 = -y.
 */
function water2(mask: number): Canvas {
  const c = new Canvas(W2, H2);
  const land = (side: number) => (mask & (1 << side)) === 0;
  const R = 0.42;
  const open = new Set<number>();
  eachDiamondPixel(W2, (x, y) => {
    // Position in the tile: u along +x, v along +y, both 0..1.
    const a = (x + 0.5 - W2 / 2) / (W2 / 2);
    const b = (y + 0.5) / (H2 / 2);
    const u = (a + b) / 2;
    const v = (b - a) / 2;
    const side = [1 - u, 1 - v, u, v];
    let d = Infinity;
    for (let s = 0; s < 4; s++) if (land(s)) d = Math.min(d, side[s]!);
    for (let s = 0; s < 4; s++) {
      const t = (s + 1) % 4;
      if (land(s) && land(t) && side[s]! < R && side[t]! < R)
        d = Math.min(d, R - Math.hypot(R - side[s]!, R - side[t]!));
    }
    // Inner corners: land on a diagonal only, a small rounded cape of shore.
    const corners: [number, number][] = [
      [1, 1],
      [0, 1],
      [0, 0],
      [1, 0],
    ];
    corners.forEach(([cu, cv], i) => {
      if (mask & (16 << i)) d = Math.min(d, Math.hypot(u - cu, v - cv) - 0.3);
    });
    let color: Rgb;
    if (d < 0.02) color = LAND.sand;
    else if (d < 0.07) color = LAND.wetSand;
    else if (d < 0.36) color = mix(LAND.shallow, LAND.water, ((d - 0.07) / 0.29) ** 0.8);
    else {
      // Open water is flat, like the shore painter's deep water (src/renderer/city/shores.ts).
      color = LAND.water;
      open.add(y * W2 + x);
    }
    c.set(x, y, hex(color));
  });
  // Glints: a few lighter pixels, as the shore painter scatters on its water.
  for (const i of open)
    if (noise("glint", mask & 15, i) > 0.985)
      c.set(i % W2, Math.floor(i / W2), hex(mix(LAND.water, [230, 240, 240], 0.35)));
  return c;
}

/** Flower beds and tall grass at high detail: low plants that stay inside their tile. */
function lowPlants(kind: "flowers" | "weeds" | "reeds", variant: number): Canvas {
  const c = new Canvas(W2, H2);
  const seed = `low:${kind}:${variant}`;
  const n = (...p: (string | number)[]) => noise(seed, ...p);
  const at = (i: number) => {
    // Spread over an ellipse around the tile centre, back to front.
    const a = n("a", i) * Math.PI * 2;
    const r = Math.sqrt(n("r", i));
    return [Math.round(32 + Math.cos(a) * r * 17), Math.round(17 + Math.sin(a) * r * 7)] as const;
  };
  const order = (count: number) =>
    Array.from({ length: count }, (_, i) => i).sort((a, b) => at(a)[1] - at(b)[1]);
  if (kind === "flowers") {
    const sets: Rgb[][] = [
      [
        [232, 72, 96],
        [250, 150, 170],
        [250, 246, 236],
      ],
      [
        [246, 204, 64],
        [252, 236, 150],
        [250, 246, 236],
      ],
      [
        [150, 110, 220],
        [196, 170, 246],
        [250, 246, 236],
      ],
    ];
    const petals = sets[variant % sets.length]!;
    for (const i of order(16)) {
      const [x, y] = at(i);
      c.set(x, y + 1, hex([58, 100, 38]));
      c.set(x - 1, y, hex([84, 134, 48]));
      c.set(x + 1, y, hex([70, 118, 42]));
      const petal = petals[i % 5 === 0 ? 2 : i % 2]!;
      c.set(x, y - 1, hex(petal));
      c.set(x - 1, y - 1, hex(scale(petal, 0.85)));
      c.set(x, y - 2, hex(mix(petal, [255, 255, 255], 0.35)));
    }
  } else if (kind === "reeds") {
    // Reeds on a bank: clumps of tall stalks, some with a brown cattail head.
    for (const i of order(7)) {
      const [x, y] = at(i);
      for (let b = 0; b < 5; b++) {
        const h = 7 + Math.floor(n("h", i, b) * 8);
        const lean = (b - 2) * 0.5;
        for (let j = 0; j < h; j++) {
          const t = j / h;
          const color: Rgb = t > 0.75 ? [150, 168, 84] : t > 0.35 ? [104, 142, 58] : [70, 104, 44];
          c.set(x + Math.round(lean * t * 2), y - j, hex(color));
        }
        if (b % 2 === 0 && n("head", i, b) < 0.5) {
          const hx = x + Math.round(lean * 2);
          for (let j = h - 4; j < h - 1; j++) c.set(hx, y - j, hex([110, 72, 44]));
        }
      }
    }
  } else {
    for (const i of order(9)) {
      const [x, y] = at(i);
      for (let b = 0; b < 4; b++) {
        const h = 3 + Math.floor(n("h", i, b) * 5);
        const lean = b - 1.5;
        for (let j = 0; j < h; j++) {
          const t = j / h;
          const color: Rgb = t > 0.7 ? [168, 170, 86] : t > 0.3 ? [116, 150, 56] : [82, 116, 40];
          c.set(x + Math.round(lean * t * 1.2), y - j, hex(color));
        }
      }
    }
  }
  return c;
}

/**
 * Clipped park hedges, rendered like the high-detail buildings (hd.ts): a square
 * box hedge that joins its neighbours into a row, a round topiary, and a low box
 * with a topiary on it. All are square in plan, so they read the same in every
 * view orientation.
 */
function hedge(variant: number): Canvas {
  const leafy =
    (base: Rgb) =>
    ({ p }: { p: readonly [number, number, number] }) => {
      const cell = (k: number) => Math.floor(k * 1.5);
      const v = noise("hedge", cell(p[0]), cell(p[1]), cell(p[2]));
      return scale(base, 0.82 + v * 0.3);
    };
  const green: Rgb = [84, 140, 50];
  const parts: HdPart[] =
    variant === 0
      ? [{ solid: hbox(0.5, 0.5, 0, 15.5, 15.5, 5), paint: leafy(green) }]
      : variant === 1
        ? [
            { solid: hcyl(8, 8, 1, 0, 2.5), paint: () => [92, 70, 48] },
            { solid: hsphere(8, 8, 7, 4.8), paint: leafy([80, 134, 48]) },
          ]
        : [
            { solid: hbox(2, 2, 0, 14, 14, 3), paint: leafy(green) },
            { solid: hsphere(8, 8, 6.2, 3.4, 2.5), paint: leafy([86, 140, 50]) },
          ];
  return trimmed(renderHd(parts, { tiles: 1, density: D, samples: 2, height: 8 }));
}

/** A rendered one-tile sprite with its empty rows dropped from the top in whole 8 px steps (§4.4). */
function trimmed(img: ReturnType<typeof renderHd>): Canvas {
  const full = new Canvas(img.width, img.height);
  full.data.set(img.data);
  let first = 0;
  while (first < full.height && ![...Array(full.width).keys()].some((x) => full.opaque(x, first)))
    first++;
  const drop = Math.min(Math.floor(first / 8) * 8, full.height - H2);
  const c = new Canvas(full.width, full.height - drop);
  c.data.set(full.data.subarray(drop * full.width * 4));
  return c;
}

/**
 * What divides two back gardens (04.2.1): a picket fence, a hedge or a low
 * garden wall, each in three looks (04.4), so a street of gardens is not one
 * kit. Variant 2 × look + edge: edge 0 runs along the tile's +x edge, 1 along
 * its +y edge; the generator places it on whichever of the two tiles it divides
 * puts it on the + side in the current view.
 *
 * - fence: white pickets between posts; dark-stained boards; pickets with roses.
 * - garden-hedge: clipped; untrimmed and uneven (also where a garden meets open
 *   land); clipped and low with a flowering shrub.
 * - garden-wall: brick; grey rubble stone; brick with ivy.
 */
function boundary(kind: string, variant: number): Canvas {
  const e = (variant % 2) as 0 | 1;
  const look = Math.floor(variant / 2);
  // A box across the run (t from the edge inwards) and along it (a to b).
  const run = (t0: number, t1: number, z0: number, z1: number, a = 0, b = 16) =>
    e === 0 ? hbox(16 - t1, a, z0, 16 - t0, b, z1) : hbox(a, 16 - t1, z0, b, 16 - t0, z1);
  // A point at distance t from the edge, s along it.
  const at = (t: number, s: number): [number, number] => (e === 0 ? [16 - t, s] : [s, 16 - t]);
  const along = (p: readonly [number, number, number]) => (e === 0 ? p[1] : p[0]);
  const parts: HdPart[] = [];
  const leafy =
    (base: Rgb, grain = 1.5, seed = "garden-hedge") =>
    ({ p }: { p: readonly [number, number, number] }) => {
      const cell = (k: number) => Math.floor(k * grain);
      return scale(base, 0.82 + noise(seed, cell(p[0]), cell(p[1]), cell(p[2])) * 0.3);
    };
  if (kind === "fence") {
    if (look === 1) {
      // Close-boarded timber, stained dark brown, on posts.
      const wood = ({ p }: { p: readonly [number, number, number] }): Rgb => {
        const board = Math.floor(along(p) / 1.1);
        // Alternate boards a shade apart, with a dark gap between them.
        const gap = along(p) % 1.1 < 0.18 ? 0.7 : 1;
        return scale([118, 84, 56], (0.84 + noise("boards", board) * 0.26) * gap);
      };
      parts.push({ solid: run(0.3, 0.8, 0, 4), paint: wood });
      for (const s of [0, 16])
        parts.push({ solid: run(0.1, 1, 0, 4.6, s - 0.5, s + 0.5), paint: () => [88, 62, 42] });
    } else {
      const white = (): Rgb => [226, 220, 204];
      for (let k = 0; k < 10; k++)
        parts.push({ solid: run(0.4, 0.8, 0, 3.4, k * 1.6 + 0.3, k * 1.6 + 1.3), paint: white });
      parts.push({ solid: run(0.2, 0.4, 2.2, 2.8), paint: white });
      // Square posts at both ends: a run of fence ends on a post.
      for (const s of [0, 16])
        parts.push({ solid: run(0.15, 1.05, 0, 4, s - 0.45, s + 0.45), paint: white });
      if (look === 2)
        for (const [s, z, r] of [
          [3.5, 2.6, 1.5],
          [5, 3.4, 1.2],
          [11.5, 2.4, 1.6],
        ] as const) {
          const [u, v] = at(1.2, s);
          parts.push({ solid: hsphere(u, v, z, r), paint: leafy([70, 118, 44], 2, "rose-leaf") });
          const [fu, fv] = at(1.9, s + 0.4);
          parts.push({ solid: hsphere(fu, fv, z + 0.4, 0.85), paint: () => [204, 58, 84] });
        }
    }
  } else if (kind === "garden-wall") {
    if (look === 1) {
      // Rubble stone with a flat stone coping.
      const stone = ({ p }: { p: readonly [number, number, number] }): Rgb => {
        const row = Math.floor(p[2] / 1.3);
        const n = noise("rubble", row, Math.floor((along(p) + row * 0.7) / 1.7));
        return scale([150, 146, 136], 0.8 + n * 0.3);
      };
      parts.push({ solid: run(0, 1.6, 0, 3.2), paint: stone });
      parts.push({ solid: run(-0.1, 1.7, 3.2, 3.7), paint: () => [168, 164, 154] });
    } else {
      const brick = ({ p }: { p: readonly [number, number, number] }): Rgb => {
        const row = Math.floor(p[2] / 1);
        const n = noise("wall", row, Math.floor((along(p) + (row % 2)) / 2));
        return scale([150, 84, 62], 0.88 + n * 0.2);
      };
      parts.push({ solid: run(0, 1.4, 0, 3.4), paint: brick });
      parts.push({ solid: run(-0.2, 1.6, 3.4, 4), paint: () => [176, 168, 156] });
      if (look === 2)
        // Ivy spilling over the wall at one end.
        for (const [s, z, r] of [
          [2, 3.2, 1.8],
          [4, 2.2, 1.6],
          [3.2, 0.8, 1.4],
          [5.8, 3.4, 1.2],
        ] as const) {
          const [u, v] = at(1.2, s);
          parts.push({ solid: hsphere(u, v, z, r), paint: leafy([62, 108, 42], 2.2, "ivy") });
        }
    }
  } else if (look === 1) {
    // Untrimmed: a lower core with uneven mounds along it, darker and mixed.
    parts.push({ solid: run(0.2, 1.8, 0, 3.4), paint: leafy([70, 120, 44]) });
    for (let k = 0; k < 5; k++) {
      const s = 1.6 + k * 3.2 + (noise("wild-hedge-s", k) - 0.5) * 1.2;
      const r = 1.5 + noise("wild-hedge-r", k) * 1.3;
      const [u, v] = at(1, s);
      const base: Rgb = k % 2 ? [66, 116, 42] : [82, 134, 50];
      parts.push({ solid: hsphere(u, v, 2.6 + r * 0.6, r, 0), paint: leafy(base, 1.7) });
    }
  } else if (look === 2) {
    // Clipped low, with a flowering shrub rising out of it.
    parts.push({ solid: run(0, 2, 0, 3.2), paint: leafy([78, 132, 46]) });
    const [u, v] = at(1.2, 10.5);
    parts.push({ solid: hsphere(u, v, 4, 2.4, 0), paint: leafy([84, 130, 52], 1.8, "shrub") });
    for (const [ds, dz] of [
      [-1.2, 5.6],
      [0.8, 6],
      [1.6, 4.6],
      [-0.4, 4.4],
    ] as const) {
      const [fu, fv] = at(2.4, 10.5 + ds);
      parts.push({ solid: hsphere(fu, fv, dz, 0.8), paint: () => [236, 196, 214] });
    }
  } else {
    parts.push({ solid: run(0, 2, 0, 4.5), paint: leafy([78, 132, 46]) });
  }
  return trimmed(renderHd(parts, { tiles: 1, density: D, samples: 2, height: 8 }));
}

/**
 * A garden patio (04.2.1): a round of paving stones behind a house with a small
 * table under a parasol, in one of three parasol colours. Round, so it reads
 * the same in every view.
 */
function patio(variant: number): Canvas {
  const stone = ({ p }: { p: readonly [number, number, number] }): Rgb => {
    const n = noise("patio", Math.floor(p[0] / 2.2), Math.floor(p[1] / 2.2));
    return scale([176, 168, 152], 0.9 + n * 0.16);
  };
  const cloth: Rgb = (
    [
      [226, 222, 210],
      [196, 72, 60],
      [70, 110, 160],
    ] as const
  )[variant % 3]!;
  const parts: HdPart[] = [
    { solid: hcyl(8, 8, 6.2, 0, 0.35), paint: stone, noShadow: true },
    { solid: hcyl(8, 8, 1.8, 2.2, 2.6), paint: () => [236, 232, 224] },
    { solid: hcyl(8, 8, 0.3, 0.35, 6.4), paint: () => [90, 80, 70] },
    { solid: hpyramid(4.6, 4.6, 11.4, 11.4, 6.2, 1.6), paint: () => cloth },
    { solid: hbox(10.4, 7.3, 0.35, 11.6, 8.7, 1.6), paint: () => [120, 84, 56] },
    { solid: hbox(4.4, 7.3, 0.35, 5.6, 8.7, 1.6), paint: () => [120, 84, 56] },
  ];
  return trimmed(renderHd(parts, { tiles: 1, density: D, samples: 2, height: 8 }));
}

/**
 * A driveway (04.4): a strip of pale concrete slabs from the kerb toward the
 * garden, beside a house, in variant 2k + axis (axis 0 along the tile's u, 1
 * along v); k = 0 empty, 1 to 6 a car (three shapes, six colours). Flat, so it never hides the
 * house beside it.
 */
function driveway(variant: number): Canvas {
  const axis = variant % 2;
  const style = Math.floor(variant / 2);
  // Along-axis coordinate a, across-axis b.
  const box = (a0: number, b0: number, z0: number, a1: number, b1: number, z1: number) =>
    axis === 0 ? hbox(a0, b0, z0, a1, b1, z1) : hbox(b0, a0, z0, b1, a1, z1);
  const slab = ({ p }: { p: readonly [number, number, number] }): Rgb => {
    const a = axis === 0 ? p[0] : p[1];
    const b = axis === 0 ? p[1] : p[0];
    // Joints between slabs every four units, a little darker.
    const joint = a % 4 < 0.35 || Math.abs(b - 8) < 0.2;
    const n = noise("driveway", Math.floor(a / 1.5), Math.floor(b / 1.5));
    // A few darker, worn slabs where the wheels run.
    const worn = noise("driveway-wear", Math.floor(a / 4), Math.floor(b / 3)) < 0.3 ? 0.94 : 1;
    return scale([186, 180, 166], ((joint ? 0.86 : 0.95) + n * 0.08) * worn);
  };
  const parts: HdPart[] = [
    { solid: box(0, 4.4, 0, 16, 11.6, 0.3), paint: slab, noShadow: true },
    // A thin kerb of grass-edging stones along both sides.
    { solid: box(0, 4, 0, 16, 4.4, 0.5), paint: () => [150, 146, 136], noShadow: true },
    { solid: box(0, 11.6, 0, 16, 12, 0.5), paint: () => [150, 146, 136], noShadow: true },
  ];
  if (style > 0) {
    // Six cars: a colour and one of three shapes (saloon, estate, small hatch).
    const CARS: readonly { body: Rgb; shape: "saloon" | "estate" | "hatch" }[] = [
      { body: [160, 56, 48], shape: "saloon" },
      { body: [58, 90, 146], shape: "hatch" },
      { body: [178, 182, 186], shape: "estate" },
      { body: [226, 224, 218], shape: "saloon" },
      { body: [64, 66, 72], shape: "hatch" },
      { body: [52, 92, 64], shape: "estate" },
    ];
    const { body, shape } = CARS[(style - 1) % CARS.length]!;
    const dark: Rgb = [34, 34, 38];
    const glass: Rgb = [96, 124, 146];
    const trim: Rgb = scale(body, 0.72);
    // Nose toward the street (+a); length and cabin by shape.
    const [rear, nose] =
      shape === "hatch" ? [5, 11.6] : shape === "estate" ? [3.4, 12.6] : [3.6, 12.4];
    const [cab0, cab1] =
      shape === "hatch" ? [5.4, 9.8] : shape === "estate" ? [3.8, 10.2] : [5.4, 10.2];
    parts.push(
      // Shade under the car where it meets the slabs.
      {
        solid: box(rear + 0.4, 5.9, 0.3, nose - 0.4, 10.1, 0.7),
        paint: () => dark,
        noShadow: true,
      },
      { solid: box(rear, 5.6, 0.7, nose, 10.4, 2.5), paint: () => body },
      { solid: box(rear, 5.55, 1.4, nose, 10.45, 1.7), paint: () => trim },
      { solid: box(cab0, 6, 2.5, cab1, 10, 4.1), paint: () => glass },
      { solid: box(cab0 + 0.3, 6.2, 4.1, cab1 - 0.3, 9.8, 4.5), paint: () => body },
      // Pillars between the windows.
      { solid: box(cab1 - 0.5, 5.95, 2.5, cab1, 10.05, 4.1), paint: () => body },
      { solid: box(cab0, 5.95, 2.5, cab0 + 0.4, 10.05, 4.1), paint: () => body },
    );
    for (const a0 of [rear + 0.9, nose - 2.5])
      for (const b0 of [5.25, 10.35])
        parts.push({ solid: box(a0, b0, 0.3, a0 + 1.6, b0 + 0.4, 1.7), paint: () => dark });
  }
  return trimmed(renderHd(parts, { tiles: 1, density: D, samples: 2, height: 8 }));
}

/**
 * Front steps (04.5): a flight up the retaining wall from the pavement to a
 * house whose terrace stands one level (8 px) above its street. It hugs the
 * wall along the pavement, rising to a landing in the middle of the edge.
 * Variant 4 × look + side: the side of the road tile the wall is on (as a
 * facing: 0 +x, 1 +y, 2 −x, 3 −y). Looks: grey stone rising clockwise, and
 * anticlockwise; pale concrete with a brick cheek wall, both ways.
 */
function frontSteps(variant: number): Canvas {
  const side = variant % 4;
  const look = Math.floor(variant / 4);
  const dir = look % 2 === 0 ? 1 : -1;
  const brick = look >= 2;
  // A point t in from the wall, a along it from the middle (clockwise positive).
  const pt = (t: number, a: number): [number, number] => {
    const s = a * dir;
    if (side === 0) return [16 - t, 8 + s];
    if (side === 1) return [8 - s, 16 - t];
    if (side === 2) return [t, 8 - s];
    return [8 + s, t];
  };
  const slab = (t0: number, t1: number, a0: number, a1: number, z0: number, z1: number) => {
    const [u0, v0] = pt(t0, a0);
    const [u1, v1] = pt(t1, a1);
    return hbox(Math.min(u0, u1), Math.min(v0, v1), z0, Math.max(u0, u1), Math.max(v0, v1), z1);
  };
  const tread: Rgb = brick ? [196, 190, 178] : [170, 166, 158];
  const riser: Rgb = scale(tread, 0.74);
  const parts: HdPart[] = [];
  const RISE = 8;
  const W = 2.6;
  for (let k = 0; k < RISE; k++) {
    const a0 = -7.5 + k;
    parts.push({
      solid: slab(0, W, a0, 3.5, k, k + 1),
      paint: ({ p, n }) => {
        if (n[2] <= 0.9) return riser;
        // A pale nosing along the front edge of each tread.
        const along =
          (side === 0 ? p[1] - 8 : side === 1 ? 8 - p[0] : side === 2 ? 8 - p[1] : p[0] - 8) * dir;
        return along - a0 < 0.45 && k < RISE - 1 ? scale(tread, 1.14) : tread;
      },
    });
  }
  // The cheek wall along the open side of the flight, stepped with it.
  const cheek: Rgb = brick ? [150, 84, 62] : [140, 136, 128];
  for (let k = 0; k < RISE; k++)
    parts.push({ solid: slab(W, W + 0.5, -7.5 + k, -6.5 + k, 0, k + 1), paint: () => cheek });
  parts.push({ solid: slab(W, W + 0.5, 0.5, 3.5, 0, RISE), paint: () => cheek });
  // A thin iron handrail over the open side, on posts at the foot and the top.
  const iron: Rgb = [62, 58, 66];
  parts.push({ solid: slab(W + 0.05, W + 0.4, -7.8, -7.45, 0, 3.4), paint: () => iron });
  parts.push({ solid: slab(W + 0.05, W + 0.4, 0.2, 0.55, RISE, RISE + 3.4), paint: () => iron });
  for (let k = 0; k < 8; k++)
    parts.push({
      solid: slab(W + 0.05, W + 0.4, -7.8 + k, -6.8 + k, k + 3, k + 3.4),
      paint: () => iron,
    });
  return trimmed(renderHd(parts, { tiles: 1, density: D, samples: 2, height: 16 }));
}

/**
 * A car on the move (city life), in variant 4 × look + heading (as a side: 0
 * +x, 1 +y, 2 −x, 3 −y in view space, its nose that way). Drawn round the
 * tile's centre; the renderer moves it along its lane. Looks: the driveway's
 * six cars, a taxi and a small white van.
 */
const CAR_LOOKS = 8;
function movingCar(variant: number): Canvas {
  const side = variant % 4;
  const look = Math.floor(variant / 4);
  // a along the car (rear 0 to nose 16), b across, both round the centre 8.
  const uv = (a: number, b: number): [number, number] =>
    side === 0 ? [a, b] : side === 1 ? [16 - b, a] : side === 2 ? [16 - a, 16 - b] : [b, 16 - a];
  const box = (a0: number, b0: number, z0: number, a1: number, b1: number, z1: number) => {
    const [u0, v0] = uv(a0, b0);
    const [u1, v1] = uv(a1, b1);
    return hbox(Math.min(u0, u1), Math.min(v0, v1), z0, Math.max(u0, u1), Math.max(v0, v1), z1);
  };
  const LOOKS: readonly { body: Rgb; shape: "saloon" | "estate" | "hatch" | "van" }[] = [
    { body: [160, 56, 48], shape: "saloon" },
    { body: [58, 90, 146], shape: "hatch" },
    { body: [178, 182, 186], shape: "estate" },
    { body: [226, 224, 218], shape: "saloon" },
    { body: [64, 66, 72], shape: "hatch" },
    { body: [52, 92, 64], shape: "estate" },
    { body: [222, 178, 48], shape: "saloon" },
    { body: [214, 214, 208], shape: "van" },
  ];
  const { body, shape } = LOOKS[look % LOOKS.length]!;
  const dark: Rgb = [34, 34, 38];
  const glass: Rgb = [96, 124, 146];
  const trim: Rgb = scale(body, 0.72);
  // Narrower than a parked car, so two pass in a street: 3.6 wide.
  const b0 = 6.2;
  const b1 = 9.8;
  const [rear, nose] = shape === "hatch" ? [5, 11] : shape === "van" ? [4.4, 11.8] : [4.4, 11.6];
  const [cab0, cab1] =
    shape === "hatch"
      ? [5.3, 9.4]
      : shape === "estate"
        ? [4.6, 9.8]
        : shape === "van"
          ? [4.6, 10.2]
          : [6, 9.8];
  const parts: HdPart[] = [
    // Shade under the car on the asphalt.
    {
      solid: box(rear + 0.3, b0 + 0.2, 0, nose - 0.3, b1 + 0.2, 0.5),
      paint: () => dark,
      noShadow: true,
    },
    { solid: box(rear, b0, 0.5, nose, b1, 2.3), paint: () => body },
    { solid: box(rear, b0 - 0.05, 1.2, nose, b1 + 0.05, 1.5), paint: () => trim },
  ];
  if (shape === "van") {
    // A tall box body behind a short bonnet.
    parts.push(
      { solid: box(rear, b0, 2.3, 10.2, b1, 5.4), paint: () => body },
      { solid: box(9.4, b0 + 0.2, 2.6, 10.25, b1 - 0.2, 4.4), paint: () => glass },
    );
  } else {
    parts.push(
      { solid: box(cab0, b0 + 0.3, 2.3, cab1, b1 - 0.3, 3.8), paint: () => glass },
      { solid: box(cab0 + 0.3, b0 + 0.45, 3.8, cab1 - 0.3, b1 - 0.45, 4.2), paint: () => body },
      { solid: box(cab1 - 0.5, b0 + 0.25, 2.3, cab1, b1 - 0.25, 3.8), paint: () => body },
      { solid: box(cab0, b0 + 0.25, 2.3, cab0 + 0.4, b1 - 0.25, 3.8), paint: () => body },
    );
    // The taxi's roof sign.
    if (look === 6)
      parts.push({ solid: box(7.2, 7.4, 4.2, 8.4, 8.6, 4.9), paint: () => [240, 236, 220] });
  }
  // Lamps: pale at the nose, red at the tail.
  for (const [c0, c1] of [
    [b0 + 0.2, b0 + 0.9],
    [b1 - 0.9, b1 - 0.2],
  ] as const) {
    parts.push({
      solid: box(nose - 0.1, c0, 1.6, nose + 0.05, c1, 2.1),
      paint: () => [236, 230, 196],
    });
    parts.push({
      solid: box(rear - 0.05, c0, 1.6, rear + 0.1, c1, 2.1),
      paint: () => [186, 46, 40],
    });
  }
  for (const a0 of [rear + 0.8, nose - 2.3])
    for (const w of [b0 - 0.3, b1 - 0.1])
      parts.push({ solid: box(a0, w, 0, a0 + 1.5, w + 0.4, 1.4), paint: () => dark });
  return trimmed(renderHd(parts, { tiles: 1, density: D, samples: 2, height: 8 }));
}

/**
 * A person walking (city life): variant 2 × (4 × look + heading) + frame, the
 * heading a side in view space as for cars, two frames of a step. Drawn by hand
 * at double detail, 11 pixels tall, the feet 8 world pixels below the top of
 * the canvas; the renderer moves them along the pavement.
 */
const WALKER_LOOKS = 6;
function walker(variant: number): Canvas {
  const frame = variant % 2;
  const heading = Math.floor(variant / 2) % 4;
  const look = Math.floor(variant / 8);
  const LOOKS: readonly { shirt: Hex; legs: Hex; skin: Hex; hair: Hex }[] = [
    { shirt: "b8443a", legs: "3a3e4c", skin: "e0b48e", hair: "4a3222" },
    { shirt: "3e6a9e", legs: "5a5044", skin: "c48a62", hair: "2a2220" },
    { shirt: "e4e0d4", legs: "2e3440", skin: "f0c8a4", hair: "c89a52" },
    { shirt: "5a8a4e", legs: "3c3a38", skin: "8a5a3c", hair: "1e1a18" },
    { shirt: "d8a838", legs: "4c5a72", skin: "e0b48e", hair: "6a4a2e" },
    { shirt: "7a4a7e", legs: "2a2c30", skin: "b07a52", hair: "3a2a22" },
  ];
  const { shirt, legs, skin, hair } = LOOKS[look % LOOKS.length]!;
  const shade = (c: Hex, k: number) => hex(scale(unhex(c), k));
  // The least canvas a sprite may have; the feet stand on row 16 (8 world
  // pixels down), where the renderer puts the point on the pavement.
  const c = new Canvas(W2, H2 + 8);
  const cx = W2 / 2;
  const feet = 16;
  const facing = heading === 0 || heading === 1;
  // Legs and shoes.
  const shoe = "2a2624";
  if (frame === 0) {
    for (const dx of [-1, 1]) {
      c.set(cx + dx, feet, shoe);
      c.set(cx + dx, feet - 1, legs);
    }
    c.set(cx, feet - 1, legs);
  } else {
    c.set(cx - 1, feet, shoe);
    c.set(cx, feet, shoe);
    c.set(cx - 1, feet - 1, legs);
    c.set(cx, feet - 1, shade(legs, 0.8));
  }
  for (const dx of [-1, 0, 1]) {
    c.set(cx + dx, feet - 2, dx === 1 ? shade(legs, 0.8) : legs);
    c.set(cx + dx, feet - 3, dx === 1 ? shade(legs, 0.8) : legs);
  }
  // Body, lit from the upper left; arms swing with the step.
  for (let r = 4; r <= 7; r++)
    for (const dx of [-1, 0, 1])
      c.set(
        cx + dx,
        feet - r,
        dx === -1 ? shade(shirt, 1.12) : dx === 1 ? shade(shirt, 0.78) : shirt,
      );
  const arm = frame === 0 ? 5 : 4;
  c.set(cx - 2, feet - arm, shade(shirt, 1.0));
  c.set(cx + 2, feet - (frame === 0 ? 4 : 5), shade(shirt, 0.7));
  // Head: a face toward the camera, hair from behind.
  for (let r = 8; r <= 10; r++)
    for (const dx of [-1, 0, 1]) {
      const top = r === 10;
      const lit = dx === 1 ? 0.84 : 1;
      c.set(cx + dx, feet - r, top || !facing ? shade(hair, lit) : shade(skin, lit));
    }
  if (!facing) c.set(cx, feet - 8, shade(skin, 0.9));
  return c;
}

/** Concrete of the industrial yards (04.5), for shadows cast on it. */
const YARD_SHADOW: Rgb = scale(LAND.yard, 0.56);

/**
 * Something stored in an industrial yard (04.5), in variant 2k + axis (axis 0:
 * its long side along the tile's u, 1 along v), so long loads line up with the
 * street the way the view turns. Each stands on its own hard shadow, cast to
 * the lower right like the buildings'.
 *
 * k: 0 pallets of boxed goods; 1 two stacked containers; 2 drums on a pallet;
 * 3 a heap of gravel in a block bay; 4 a stack of steel sections; 5 a skip;
 * 6 two more containers in other liveries.
 */
const STOCK_LOOKS = 7;
function stock(variant: number): Canvas {
  const axis = variant % 2;
  const look = Math.floor(variant / 2);
  // Along-axis a, across-axis b.
  const box = (a0: number, b0: number, z0: number, a1: number, b1: number, z1: number) =>
    axis === 0 ? hbox(a0, b0, z0, a1, b1, z1) : hbox(b0, a0, z0, b1, a1, z1);
  const cyl = (a: number, b: number, r: number, z0: number, z1: number) =>
    axis === 0 ? hcyl(a, b, r, z0, z1) : hcyl(b, a, r, z0, z1);
  const flat = (c: Rgb) => () => c;
  const grain =
    (base: Rgb, seed: string, cell = 1.2) =>
    ({ p }: { p: readonly [number, number, number] }) =>
      scale(
        base,
        0.88 +
          noise(seed, Math.floor(p[0] / cell), Math.floor(p[1] / cell), Math.floor(p[2] / cell)) *
            0.2,
      );
  const parts: HdPart[] = [];
  // A hard shadow on the concrete: the item's footprint pushed toward +u, -v.
  const shadow = (a0: number, b0: number, a1: number, b1: number, reach: number) => {
    const [du, dv] = [reach * 0.55, -reach * 0.7];
    const [u0, v0, u1, v1] = axis === 0 ? [a0, b0, a1, b1] : [b0, a0, b1, a1];
    parts.push({
      solid: hbox(
        Math.min(16, u0 + du * 0.5),
        Math.max(0, v0 + dv),
        0,
        Math.min(16, u1 + du),
        v1,
        0.06,
      ),
      paint: flat(YARD_SHADOW),
      noShadow: true,
    });
  };
  const pallet = (a0: number, b0: number, a1: number, b1: number) =>
    parts.push({ solid: box(a0, b0, 0, a1, b1, 0.8), paint: grain([150, 116, 74], "pallet") });
  if (look === 0) {
    // Two pallets of goods in brown cartons, one wrapped in film.
    shadow(2.5, 3, 13.5, 13, 3);
    for (const [a0, tall, wrap] of [
      [2.5, 4.2, false],
      [8.5, 3.2, true],
    ] as const) {
      pallet(a0, 3.5, a0 + 5, 12.5);
      const carton = ({ p }: { p: readonly [number, number, number] }): Rgb => {
        const seam = (axis === 0 ? p[1] : p[0]) % 3 < 0.25 || p[2] % 1.6 < 0.2;
        const base: Rgb = wrap ? [196, 196, 188] : [178, 136, 86];
        return scale(base, seam ? 0.8 : 0.95 + noise("carton", Math.floor(p[2] / 1.6)) * 0.08);
      };
      parts.push({ solid: box(a0 + 0.2, 3.7, 0.8, a0 + 4.8, 12.3, 0.8 + tall), paint: carton });
    }
  } else if (look === 1 || look === 6) {
    // Two shipping containers, one on the other, ribbed, in two liveries.
    const ribbed =
      (base: Rgb) =>
      ({ p }: { p: readonly [number, number, number] }): Rgb => {
        const s = axis === 0 ? p[0] : p[1];
        const rib = s % 1.2 < 0.4 ? 0.86 : 1;
        return scale(base, rib * (0.92 + noise("box", Math.floor(s / 4)) * 0.08));
      };
    const pairs: [Rgb, Rgb][] = [
      [
        [160, 70, 48],
        [56, 98, 140],
      ],
      [
        [64, 118, 86],
        [190, 150, 64],
      ],
    ];
    const [low, high] = pairs[look === 1 ? 0 : 1]!;
    shadow(1, 4.6, 15, 11.4, 8);
    parts.push({ solid: box(1, 4.6, 0, 15, 11.4, 5.6), paint: ribbed(low) });
    parts.push({ solid: box(1.6, 4.6, 5.6, 14.4, 11.4, 11.2), paint: ribbed(high) });
    // Doors at both ends: two leaves with locking bars, on each container.
    for (const [z0, z1, c, a0, a1] of [
      [0.2, 5.4, low, 14.9, 15.05],
      [5.8, 11, high, 14.3, 14.45],
    ] as const) {
      parts.push({
        solid: box(a0, 4.8, z0, a1, 11.2, z1),
        paint: ({ p }) => {
          const b = axis === 0 ? p[1] : p[0];
          const bar = [5.9, 7.4, 8.6, 10.1].some((k) => Math.abs(b - k) < 0.3);
          return scale(c, bar ? 0.55 : Math.abs(b - 8) < 0.25 ? 0.5 : 0.82);
        },
      });
    }
    // Corner castings: small dark blocks at every corner of both boxes.
    for (const [a0, a1, z0, z1] of [
      [1, 15, 0, 5.6],
      [1.6, 14.4, 5.6, 11.2],
    ] as const)
      for (const a of [a0, a1 - 0.6])
        for (const b of [4.6, 10.8])
          for (const z of [z0, z1 - 0.5])
            parts.push({
              solid: box(a - 0.1, b - 0.1, z, a + 0.7, b + 0.7, z + 0.6),
              paint: flat([58, 54, 52]),
            });
  } else if (look === 2) {
    // Steel drums, blue and grey, on two pallets.
    shadow(2, 2.5, 14, 13.5, 3);
    pallet(2, 2.5, 14, 13.5);
    const drums: [number, number, Rgb][] = [
      [4.6, 5, [54, 92, 150]],
      [8, 5, [54, 92, 150]],
      [11.4, 5, [150, 150, 146]],
      [4.6, 8.6, [150, 150, 146]],
      [8, 8.6, [54, 92, 150]],
      [11.4, 8.6, [176, 64, 50]],
      [6.3, 12, [54, 92, 150]],
      [9.7, 12, [150, 150, 146]],
    ];
    for (const [a, b, c] of drums) {
      parts.push({
        solid: cyl(a, b, 1.55, 0.8, 4.4),
        paint: ({ p, n }) => {
          // A pale lid with a darker rim, rolling hoops, a dark foot.
          if (n[2] > 0.9)
            return Math.hypot(p[0] - (axis === 0 ? a : b), p[1] - (axis === 0 ? b : a)) > 1.15
              ? scale(c, 0.75)
              : scale(c, 1.12);
          if (p[2] < 1.2) return scale(c, 0.6);
          return scale(c, Math.abs(p[2] - 2) < 0.2 || Math.abs(p[2] - 3.4) < 0.2 ? 0.72 : 1);
        },
      });
    }
  } else if (look === 3) {
    // A heap of gravel against an L of concrete blocks.
    const block = grain([168, 164, 154], "lego", 2);
    parts.push({ solid: box(1.5, 1.5, 0, 14.5, 3.5, 4), paint: block });
    parts.push({ solid: box(1.5, 3.5, 0, 3.5, 14.5, 4), paint: block });
    const gravel = ({ p }: { p: readonly [number, number, number] }): Rgb =>
      scale(
        [150, 136, 116],
        0.86 +
          noise("gravel", Math.floor(p[0] * 2), Math.floor(p[1] * 2), Math.floor(p[2] * 2)) * 0.22,
      );
    parts.push({
      solid: box(3.5, 3.5, 0, 14.6, 14.6, 0.1),
      paint: flat(YARD_SHADOW),
      noShadow: true,
    });
    parts.push({ solid: hsphere(9, 9, -2.4, 6.6, 0), paint: gravel });
  } else if (look === 4) {
    // Steel sections stacked on timber bearers, long side along the axis.
    shadow(1, 4, 15, 12, 3);
    for (const a of [2.5, 12])
      parts.push({ solid: box(a, 4, 0, a + 1.4, 12, 0.9), paint: grain([132, 100, 66], "bearer") });
    const steel = ({ p }: { p: readonly [number, number, number] }): Rgb =>
      scale(
        [118, 124, 132],
        0.86 +
          noise("steel", Math.floor(p[2] / 0.9), Math.floor((axis === 0 ? p[1] : p[0]) / 1.8)) *
            0.18,
      );
    for (let row = 0; row < 3; row++)
      for (let k = 0; k < 4 - row; k++) {
        const b0 = 4.3 + row * 0.9 + k * 1.85;
        parts.push({
          solid: box(1, b0, 0.9 + row * 1.2, 15, b0 + 1.6, 2 + row * 1.2),
          paint: steel,
        });
      }
  } else {
    // A builder's skip, sloping ends, in yellow, with rubble inside.
    shadow(3, 4, 13, 12, 4);
    const yellow: Rgb = [214, 168, 42];
    parts.push({
      solid: box(4, 4.4, 0, 12, 11.6, 4.6),
      paint: ({ p }) => scale(yellow, (axis === 0 ? p[0] : p[1]) % 2 < 0.3 ? 0.84 : 1),
    });
    parts.push({ solid: box(3, 4.4, 1.2, 4, 11.6, 4.6), paint: flat(scale(yellow, 0.9)) });
    parts.push({ solid: box(12, 4.4, 1.2, 13, 11.6, 4.6), paint: flat(scale(yellow, 0.9)) });
    const rubble = ({ p }: { p: readonly [number, number, number] }): Rgb =>
      scale(
        [132, 120, 108],
        0.8 + noise("rubble-skip", Math.floor(p[0] * 1.5), Math.floor(p[1] * 1.5)) * 0.3,
      );
    parts.push({ solid: box(4.3, 4.8, 4.4, 11.7, 11.2, 4.9), paint: rubble });
    // A reinforced rim and lifting lugs on both sides.
    parts.push({ solid: box(3, 4.2, 4.4, 13, 4.6, 4.9), paint: flat(scale(yellow, 0.7)) });
    parts.push({ solid: box(3, 11.4, 4.4, 13, 11.8, 4.9), paint: flat(scale(yellow, 0.7)) });
    for (const b of [4, 11.6])
      parts.push({ solid: box(7.4, b, 3.2, 8.6, b + 0.4, 4.2), paint: flat([70, 66, 60]) });
  }
  return trimmed(renderHd(parts, { tiles: 1, density: D, samples: 2, height: 16 }));
}

/**
 * A lorry at a loading bay (04.5), in variant 4k + side: its cab toward that
 * side of the tile (as a facing: 0 +x, 1 +y, 2 −x, 3 −y), where the street is,
 * backed up to the works, so it keeps its place in every view. k: 0 a box van
 * in weathered white, 1 a curtain-sider. Over painted bay lines, on its own
 * shadow cast to the lower right.
 */
const LORRY_LOOKS = 2;
function lorry(variant: number): Canvas {
  const side = variant % 4;
  const look = Math.floor(variant / 4);
  // a: from the rear (0) to the cab (16); b: across, 0 to 16.
  const uv = (a: number, b: number): [number, number] =>
    side === 0 ? [a, b] : side === 1 ? [16 - b, a] : side === 2 ? [16 - a, 16 - b] : [b, 16 - a];
  const box = (a0: number, b0: number, z0: number, a1: number, b1: number, z1: number) => {
    const [u0, v0] = uv(a0, b0);
    const [u1, v1] = uv(a1, b1);
    return hbox(Math.min(u0, u1), Math.min(v0, v1), z0, Math.max(u0, u1), Math.max(v0, v1), z1);
  };
  const flat = (c: Rgb) => () => c;
  const along = (p: readonly [number, number, number]) =>
    side === 0 ? p[0] : side === 1 ? p[1] : side === 2 ? 16 - p[0] : 16 - p[1];
  const dark: Rgb = [30, 30, 34];
  const line: Rgb = [206, 182, 74];
  const parts: HdPart[] = [
    // Bay lines either side and across the back.
    { solid: box(0.2, 3.2, 0, 15.8, 3.7, 0.08), paint: flat(line), noShadow: true },
    { solid: box(0.2, 12.3, 0, 15.8, 12.8, 0.08), paint: flat(line), noShadow: true },
    { solid: box(0.2, 3.2, 0, 0.7, 12.8, 0.08), paint: flat(line), noShadow: true },
  ];
  // The shadow on the concrete, toward the lower right of the sprite.
  {
    const [u0, v0] = uv(1, 4.6);
    const [u1, v1] = uv(15.2, 11.4);
    const lo = [Math.min(u0, u1), Math.min(v0, v1)];
    const hi = [Math.max(u0, u1), Math.max(v0, v1)];
    parts.push({
      solid: hbox(
        lo[0]! + 1.5,
        Math.max(0.1, lo[1]! - 3),
        0,
        Math.min(15.9, hi[0]! + 3),
        hi[1]!,
        0.1,
      ),
      paint: flat(YARD_SHADOW),
      noShadow: true,
    });
  }
  // Wheels: tyres with a pale hub on the outer face.
  for (const a0 of [1.8, 4.1, 12])
    for (const [b0, b1] of [
      [4.3, 5],
      [11, 11.7],
    ] as const)
      parts.push({
        solid: box(a0, b0, 0, a0 + 1.9, b1, 1.9),
        paint: ({ p }) => {
          const c = Math.hypot(along(p) - (a0 + 0.95), p[2] - 0.95);
          return c < 0.45 ? [150, 150, 146] : dark;
        },
      });
  // Chassis and bumper.
  parts.push({ solid: box(1, 5, 1, 15.2, 11, 1.9), paint: flat([52, 52, 56]) });
  parts.push({ solid: box(15, 4.8, 0.9, 15.6, 11.2, 1.7), paint: flat([40, 40, 44]) });
  // The cargo body.
  if (look === 0) {
    const body: Rgb = [206, 204, 196];
    parts.push({
      solid: box(1, 4.6, 1.9, 11, 11.4, 9.2),
      paint: ({ p, n }) => {
        if (n[2] > 0.9) return scale(body, 0.93);
        const a = along(p);
        // Panel seams along the side, a darker rail at the top, grime low down.
        const seam = (a - 1) % 2.4 < 0.22 ? 0.86 : 1;
        const rail = p[2] > 8.6 ? 0.88 : 1;
        const grime = p[2] < 3 ? 0.9 : 1;
        // The rear doors, a shade darker.
        if (a < 1.08) return scale(body, 0.92 * grime);
        return scale(
          body,
          seam * rail * grime * (0.96 + noise("van", Math.floor(a), Math.floor(p[2])) * 0.05),
        );
      },
    });
    // Rear door seam and lights.
    parts.push({ solid: box(0.9, 7.9, 2, 1.0, 8.1, 9.1), paint: flat([120, 118, 112]) });
    for (const [b0, b1] of [
      [4.7, 5.6],
      [10.4, 11.3],
    ] as const)
      parts.push({ solid: box(0.85, b0, 2.2, 1.0, b1, 2.9), paint: flat([186, 46, 40]) });
  } else {
    const curtain: Rgb = [70, 96, 128];
    parts.push({
      solid: box(1, 4.6, 1.9, 11, 11.4, 9.2),
      paint: ({ p, n }) => {
        if (n[2] > 0.9) return [150, 154, 158];
        const a = along(p);
        if (p[2] > 8.6) return [150, 154, 158];
        if (p[2] < 2.6) return [60, 62, 66];
        // Folds of the curtain and the straps that hold it down.
        const fold = 0.9 + Math.sin(a * 3.1) * 0.07;
        const strap = (a - 1) % 1.6 < 0.2 ? 0.75 : 1;
        return scale(curtain, fold * strap);
      },
    });
    for (const [b0, b1] of [
      [4.7, 5.6],
      [10.4, 11.3],
    ] as const)
      parts.push({ solid: box(0.85, b0, 2.2, 1.0, b1, 2.9), paint: flat([186, 46, 40]) });
  }
  // The cab: body colour, grille, lamps, windscreen and side windows.
  const cab: Rgb = look === 0 ? [176, 54, 46] : [58, 88, 140];
  parts.push({ solid: box(11.3, 5, 1.9, 15.2, 11, 7), paint: flat(cab) });
  parts.push({ solid: box(11.4, 5.1, 7, 14.8, 10.9, 7.5), paint: flat(scale(cab, 0.85)) });
  parts.push({ solid: box(15.15, 6.2, 2.1, 15.3, 9.8, 3.8), paint: flat([44, 44, 48]) });
  for (const [b0, b1] of [
    [5.3, 6],
    [10, 10.7],
  ] as const)
    parts.push({ solid: box(15.15, b0, 2.4, 15.3, b1, 3.1), paint: flat([236, 226, 168]) });
  const glass = ({ p }: { p: readonly [number, number, number] }): Rgb =>
    p[2] > 6 ? [128, 158, 180] : [70, 92, 112];
  parts.push({ solid: box(15.15, 5.4, 4.3, 15.3, 10.6, 6.6), paint: glass });
  for (const [b0, b1] of [
    [4.9, 5.05],
    [10.95, 11.1],
  ] as const)
    parts.push({ solid: box(12.2, b0, 4.3, 14.4, b1, 6.4), paint: glass });
  return trimmed(renderHd(parts, { tiles: 1, density: D, samples: 2, height: 16 }));
}

/**
 * A welded-mesh security fence round an industrial yard (04.5), like the
 * garden boundaries: variant 2 × look + edge. Looks: dark green panels;
 * galvanised grey panels. Posts at both ends and the middle.
 */
function meshFence(variant: number): Canvas {
  const e = (variant % 2) as 0 | 1;
  const look = Math.floor(variant / 2);
  const run = (t0: number, t1: number, z0: number, z1: number, a = 0, b = 16) =>
    e === 0 ? hbox(16 - t1, a, z0, 16 - t0, b, z1) : hbox(a, 16 - t1, z0, b, 16 - t0, z1);
  const colour: Rgb = look === 0 ? [58, 92, 66] : [150, 156, 160];
  const post: Rgb = scale(colour, 0.8);
  const parts: HdPart[] = [];
  // Vertical wires every 0.8, rails top and bottom.
  for (let k = 0; k < 20; k++)
    parts.push({
      solid: run(0.45, 0.6, 0.3, 6, k * 0.8 + 0.2, k * 0.8 + 0.42),
      paint: () => colour,
    });
  parts.push({ solid: run(0.4, 0.65, 5.6, 6), paint: () => colour });
  parts.push({ solid: run(0.4, 0.65, 0.3, 0.7), paint: () => colour });
  parts.push({ solid: run(0.4, 0.65, 3, 3.3), paint: () => colour });
  for (const s of [0, 8, 16])
    parts.push({ solid: run(0.2, 0.85, 0, 6.6, s - 0.35, s + 0.35), paint: () => post });
  return trimmed(renderHd(parts, { tiles: 1, density: D, samples: 2, height: 12 }));
}

const STONE: Material = { ramp: ["625565", "7f708a", "9babb2", "c7dcd0"] };
const POOL: Material = { ramp: ["323353", "4d65b4", "4d9be6", "8fd3ff"] };
const WOOD: Material = { ramp: ["45293f", "6e2727", "9e4539", "cd683d"] };
const IRON: Material = { ramp: ["2e222f", "3e3546", "484a77", "625565"] };

/** Park props drawn as solids on one tile: fountains, benches and lamps. */
function prop(kind: string, variant: number): Canvas {
  const c = new Canvas(W, 80);
  if (kind === "fountain") {
    const r = 6 + variant;
    render(c, 1, [
      { solid: cylinder(8, 8, r, 0, 3), material: STONE },
      { solid: cylinder(8, 8, r - 1.2, 0, 3.01), material: POOL, flat: true },
      { solid: cylinder(8, 8, 1, 3, 9 + variant * 2), material: STONE },
      { solid: cylinder(8, 8, 2.5, 8 + variant * 2, 9 + variant * 2), material: STONE },
      ...(variant === 2 ? [{ solid: dome(8, 8, 11, 1.5), material: STONE }] : []),
    ]);
    // Spray falling from the top bowl, lit on the left.
    const top = c.height - 8 - 9 - variant * 2;
    for (let i = -3; i <= 3; i++) {
      if (i === 0) continue;
      const x = W / 2 + i * 2 - (i > 0 ? 1 : 0);
      for (let k = 0; k < 3 + Math.abs(i); k++)
        c.set(x, top - 2 + k + Math.abs(i), i < 0 ? "8fd3ff" : "4d9be6");
    }
  } else if (kind === "bench") {
    // Variants: along the tile's u axis, along v, or a pair facing each other.
    const seats =
      variant === 0
        ? [[3, 9, 13, 11, "u"]]
        : variant === 1
          ? [[9, 3, 11, 13, "v"]]
          : [
              [3, 4, 13, 6, "u"],
              [3, 11, 13, 13, "u"],
            ];
    const parts = seats.flatMap(([u0, v0, u1, v1, axis]) => {
      const a = axis === "u";
      return [
        { solid: box(+u0!, +v0!, 2, +u1!, +v1!, 3), material: WOOD },
        {
          solid: a
            ? box(+u0!, +v0!, 3, +u1!, +v0! + 0.6, 6)
            : box(+u0!, +v0!, 3, +u0! + 0.6, +v1!, 6),
          material: WOOD,
        },
        { solid: box(+u0!, +v0!, 0, +u0! + 1, +v0! + 1, 2), material: IRON },
        { solid: box(+u1! - 1, +v1! - 1, 0, +u1!, +v1!, 2), material: IRON },
      ];
    });
    render(c, 1, parts);
  } else {
    // Lamp posts: one, two heads, or a short garden lamp.
    const h = variant === 2 ? 8 : 18;
    render(c, 1, [
      { solid: cylinder(8, 8, 1.6, 0, 2), material: IRON },
      { solid: cylinder(8, 8, 0.7, 2, h), material: IRON },
      ...(variant === 1
        ? [
            { solid: box(5, 7.5, h - 1, 11, 8.5, h), material: IRON },
            {
              solid: box(4.5, 7, h - 4, 6, 9, h - 1),
              material: { ramp: ["f79617", "f9c22b", "fbb954", "fbff86"] },
            },
            {
              solid: box(10, 7, h - 4, 11.5, 9, h - 1),
              material: { ramp: ["f79617", "f9c22b", "fbb954", "fbff86"] },
            },
          ]
        : [
            {
              solid: box(7, 7, h, 9, 9, h + 3),
              material: { ramp: ["f79617", "f9c22b", "fbb954", "fbff86"] },
            },
            { solid: box(6.5, 6.5, h + 3, 9.5, 9.5, h + 4), material: IRON },
          ]),
    ]);
  }
  return c.cropTop(H);
}

const root = "assets";
// Natural ground is drawn at high detail; paving stays at the roads' density so
// they meet cleanly.
for (const kind of [
  "grass",
  "lawn",
  "meadow",
  "forest",
  "dirt",
  "sand",
  "field",
  "rocks",
  "pavement",
  "yard",
] as const) {
  const files: Record<string, Canvas> = {};
  const dense = kind !== "pavement";
  for (let v = 0; v < GROUND_VARIANT_COUNT; v++)
    files[`variant-${v}.png`] = dense ? land(kind, v) : pavement(v);
  writeFolder({
    dir: join(root, "ground", kind),
    manifest: { id: kind, kind: "ground", ...CREDITS, ...(dense ? { density: D } : {}) },
    files,
  });
}
// Roads and bridges are imported from pak128 (pnpm import-assets, infrastructure.ts).
{
  const files: Record<string, Canvas> = {};
  for (let mask = 0; mask < WATER_SHAPE_COUNT; mask++) files[`mask-${mask}.png`] = water2(mask);
  writeFolder({
    dir: join(root, "water", "water"),
    manifest: { id: "water", kind: "water", ...CREDITS, density: D },
    files,
  });
}
// Trees and bushes are imported at high detail (pnpm import-assets, nature.ts).
for (const kind of [
  "flowers",
  "weeds",
  "reeds",
  "hedge",
  "fence",
  "garden-hedge",
  "garden-wall",
  "patio",
  "fountain",
  "bench",
  "lamp",
]) {
  const files: Record<string, Canvas> = {};
  const low = kind === "flowers" || kind === "weeds" || kind === "reeds";
  const divides = kind === "fence" || kind === "garden-hedge" || kind === "garden-wall";
  const dense = low || kind === "hedge" || divides || kind === "patio";
  for (let v = 0; v < (divides ? 6 : DECORATION_VARIANT_COUNT); v++)
    files[`variant-${v}.png`] = low
      ? lowPlants(kind, v)
      : kind === "hedge"
        ? hedge(v)
        : divides
          ? boundary(kind, v)
          : kind === "patio"
            ? patio(v)
            : prop(kind, v);
  writeFolder({
    dir: join(root, "vegetation", kind),
    manifest: { id: kind, kind: "vegetation", ...CREDITS, ...(dense ? { density: D } : {}) },
    files,
  });
}
{
  const files: Record<string, Canvas> = {};
  for (let v = 0; v < 14; v++) files[`variant-${v}.png`] = driveway(v);
  writeFolder({
    dir: join(root, "vegetation", "driveway"),
    manifest: { id: "driveway", kind: "vegetation", ...CREDITS, density: D },
    files,
  });
}
for (const [kind, count, draw] of [
  ["yard-stock", 2 * STOCK_LOOKS, stock],
  ["lorry", 4 * LORRY_LOOKS, lorry],
  ["yard-fence", 4, meshFence],
  ["front-steps", 16, frontSteps],
  ["car", 4 * CAR_LOOKS, movingCar],
  ["walker", 8 * WALKER_LOOKS, walker],
] as const) {
  const files: Record<string, Canvas> = {};
  for (let v = 0; v < count; v++) files[`variant-${v}.png`] = draw(v);
  writeFolder({
    dir: join(root, "vegetation", kind),
    manifest: { id: kind, kind: "vegetation", ...CREDITS, density: D },
    files,
  });
}
console.log("✓ Drew ground, roads, water, vegetation and props");
