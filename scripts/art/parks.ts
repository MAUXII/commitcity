// Park and square furniture (07.0), drawn at high detail (density 2) like the
// buildings: footpaths, flowerbeds, benches, lamps, fountains, statues, a
// gazebo and a bandstand, playground equipment, picnic tables, ball courts and a
// football pitch. Run with `pnpm art`.
import { join } from "node:path";
import { CREDITS, Canvas, writeFolder } from "./kit";
import {
  type HdPart,
  type HdSolid,
  type RGB,
  type Vec,
  hbox,
  hcyl,
  hhip,
  hpyramid,
  hsphere,
  mix,
  mul,
  noise,
  renderHd,
} from "./hd";

const D = 2;
const H2 = 16 * D;

// Sizes are written in metres and turned into art units here: 16 units along
// a tile side of 8 m, 7.5 units of height to a 3 m storey (scripts/scale/
// world.ts). `pnpm test` measures every sprite drawn here against the real
// sizes in scripts/scale/specs.ts, so a bench can never again be as long as a
// car (owner, January 2027).
/** Metres along the map, in art units. */
const m = (metres: number) => metres * 2;
/** Metres upright, in art units. */
const mz = (metres: number) => metres * 2.5;

/** Drops blank rows above the sprite, in steps of 8, like the other high-detail props. */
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

const flat = (c: RGB) => () => c;
type Pt = { p: Vec };
/** A colour with a little grain, in cells of `cell` world units. */
const grain =
  (base: RGB, seed: string, amount = 0.14, cell = 1) =>
  ({ p }: Pt): RGB =>
    mul(
      base,
      1 -
        amount / 2 +
        noise(seed, Math.floor(p[0] / cell), Math.floor(p[1] / cell), Math.floor(p[2] / cell)) *
          amount,
    );

const GRASS: RGB = [104, 148, 50];
const STONE: RGB = [196, 190, 176];
const DARK_STONE: RGB = [150, 146, 138];
const BRONZE: RGB = [82, 128, 106];
const IRON: RGB = [52, 60, 56];
const WOOD: RGB = [150, 102, 60];
const WHITE: RGB = [232, 230, 222];
const WATER: RGB = [64, 140, 190];
const FOAM: RGB = [206, 236, 246];
const GLASS: RGB = [246, 234, 190];

const render = (parts: HdPart[], height: number, tiles = 1, turn = 0) =>
  trimmed(renderHd(parts, { tiles, density: D, samples: 2, height, turn, edges: 0.85 }));

/** A plane n·p ≤ d through `at`. */
const plane = (n: Vec, at: Vec) => {
  const l = Math.hypot(n[0], n[1], n[2]);
  const m: Vec = [n[0] / l, n[1] / l, n[2] / l];
  return { n: m, d: m[0] * at[0] + m[1] * at[1] + m[2] * at[2] };
};

/** A plank rising along u from (u0, z0) to (u1, z1), `thick` deep, between v0 and v1. */
function ramp(u0: number, u1: number, v0: number, v1: number, z0: number, z1: number, thick = 0.5) {
  const slope = (z1 - z0) / (u1 - u0);
  return {
    kind: "convex" as const,
    planes: [
      { n: [1, 0, 0] as Vec, d: u1 },
      { n: [-1, 0, 0] as Vec, d: -u0 },
      { n: [0, 1, 0] as Vec, d: v1 },
      { n: [0, -1, 0] as Vec, d: -v0 },
      plane([-slope, 0, 1], [u0, 0, z0]),
      plane([slope, 0, -1], [u0, 0, z0 - thick]),
    ],
  };
}

/** A soft shadow cast on the grass by a box footprint, pushed toward +u, −v. */
const shadowOn = (ground: RGB, u0: number, v0: number, u1: number, v1: number, reach: number) => ({
  solid: hbox(
    Math.max(0, u0 + reach * 0.25),
    Math.max(0, v0 - reach * 0.7),
    0,
    Math.min(16, u1 + reach * 0.55),
    Math.min(16, v1),
    0.05,
  ),
  paint: flat(mul(ground, 0.62)),
  noShadow: true,
});

// ---------------------------------------------------------------------------
// Footpaths: one drawing per neighbour mask (bit s: the path goes on through
// side s: 0 +x, 1 +y, 2 −x, 3 −y), in two looks: 0 fine gravel, 1 stone flags.

export const FOOTPATH_LOOKS = 2;

function footpath(variant: number): Canvas {
  const mask = variant % 16;
  const look = Math.floor(variant / 16);
  const A = 5;
  const B = 11;
  // A plain bend (two sides that meet at a corner, nothing else) is a quarter
  // ring round that corner, so a path that wanders reads as a curve and not as
  // a staircase of square turns (07.0 review, P1-01).
  const BENDS: Record<number, [number, number]> = {
    3: [16, 16],
    6: [0, 16],
    12: [0, 0],
    9: [16, 0],
  };
  const bend = BENDS[mask];
  const inside = (u: number, v: number) => {
    if (u < 0 || v < 0 || u > 16 || v > 16) return false;
    if (bend) {
      const r = Math.hypot(u - bend[0], v - bend[1]);
      return r >= A && r <= B;
    }
    const mid = (t: number) => t >= A && t <= B;
    // A lone or dead-end tile rounds off its end.
    if (mid(u) && mid(v)) {
      const open = mask !== 0;
      if (!open) return Math.hypot(u - 8, v - 8) <= 4;
      return true;
    }
    if (mask & 1 && u > B && mid(v)) return true;
    if (mask & 2 && v > B && mid(u)) return true;
    if (mask & 4 && u < A && mid(v)) return true;
    if (mask & 8 && v < A && mid(u)) return true;
    // Inner corners of a bend are rounded with a fillet.
    const fillet = (cu: number, cv: number) => Math.hypot(u - cu, v - cv) >= 2;
    if (mask & 1 && mask & 2 && u > B && v > B && u < B + 2 && v < B + 2)
      return !fillet(B + 2, B + 2);
    if (mask & 2 && mask & 4 && u < A && v > B && u > A - 2 && v < B + 2)
      return !fillet(A - 2, B + 2);
    if (mask & 4 && mask & 8 && u < A && v < A && u > A - 2 && v > A - 2)
      return !fillet(A - 2, A - 2);
    if (mask & 8 && mask & 1 && u > B && v < A && u < B + 2 && v > A - 2)
      return !fillet(B + 2, A - 2);
    return false;
  };
  const gravel: RGB = [206, 190, 150];
  const flag: RGB = [188, 182, 170];
  const paint = ({ p }: Pt): RGB => {
    const [u, v] = p;
    const e = 0.75;
    // An edge of the path inside the tile; where an arm runs on into the next
    // tile there is no edge, so joined tiles read as one path.
    const out = (a: number, b: number) => a > 0 && a < 16 && b > 0 && b < 16 && !inside(a, b);
    const rim = out(u + e, v) || out(u - e, v) || out(u, v + e) || out(u, v - e);
    if (look === 0) {
      if (rim) return mul(gravel, 0.78);
      const n = noise("gravel", Math.floor(u * 2), Math.floor(v * 2));
      return mul(gravel, n < 0.12 ? 0.86 : n > 0.9 ? 1.08 : 0.97 + n * 0.05);
    }
    if (rim) return mul(flag, 0.72);
    // Flags in offset rows of 2.6 × 2, joints darker.
    const row = Math.floor(v / 2);
    const off = row % 2 ? 1.3 : 0;
    const joint = v % 2 < 0.28 || (u + off) % 2.6 < 0.28;
    const tone = 0.93 + noise("flag", Math.floor((u + off) / 2.6), row) * 0.12;
    return mul(flag, joint ? 0.8 : tone);
  };
  // The path is a mesh of thin slabs where `inside` holds, sampled per 0.5 unit.
  const parts: HdPart[] = [];
  const step = 0.5;
  for (let u = 0; u < 16; u += step)
    for (let v = 0; v < 16; v += step)
      if (inside(u + step / 2, v + step / 2))
        parts.push({ solid: hbox(u, v, 0, u + step, v + step, 0.05), paint, noShadow: true });
  return render(parts, 4);
}

// ---------------------------------------------------------------------------
// Flowerbeds: a raised bed with a stone kerb, planted in rows.

const BLOOMS: RGB[][] = [
  [
    [214, 48, 52],
    [236, 88, 70],
  ],
  [
    [246, 196, 52],
    [236, 128, 44],
  ],
  [
    [150, 86, 196],
    [236, 232, 240],
  ],
];

function flowerbed(variant: number): Canvas {
  const [a, b] = BLOOMS[variant % 3]!;
  const parts: HdPart[] = [
    { solid: hbox(2, 2, 0, 14, 14, 1.2), paint: grain(STONE, "kerb", 0.12, 1.5) },
    { solid: hbox(2.8, 2.8, 0, 13.2, 13.2, 1.3), paint: grain([96, 70, 48], "soil", 0.2, 0.7) },
  ];
  for (let i = 0; i < 5; i++)
    for (let j = 0; j < 5; j++) {
      const u = 4 + i * 2 + (noise("fb", variant, i, j) - 0.5) * 0.6;
      const v = 4 + j * 2 + (noise("fb2", variant, i, j) - 0.5) * 0.6;
      parts.push({ solid: hcyl(u, v, 0.35, 1.3, 2.3), paint: flat([58, 112, 44]) });
      const c = (i + j) % 2 === 0 ? a! : b!;
      parts.push({ solid: hsphere(u, v, 2.7, 0.75), paint: flat(c) });
    }
  return render(parts, 8);
}

// ---------------------------------------------------------------------------
// Benches: variant 4 × look + the side they face (0 +x, 1 +y, 2 −x, 3 −y), the
// back rest on the opposite side. Looks: wooden slats on cast iron; park green.
// A park bench is about 1.8 m long, 0.6 m deep, its seat 0.45 m up and its
// back 0.85 m; drawn a little larger (as the people are) so a person fits.

function bench(variant: number): Canvas {
  const side = variant % 4;
  const look = Math.floor(variant / 4);
  // The green look is a lighter painted green than the park's trim, so the
  // bench keeps its silhouette against grass and bushes at its true size
  // (proportion review, P2-01).
  const slat: RGB = look === 0 ? WOOD : [74, 130, 92];
  const frame: RGB = look === 0 ? IRON : [48, 54, 50];
  // Built facing +x (seat across v), then turned.
  // 1.7 m long: an everyday park bench beside 1.8 m people (07.1).
  const half = m(1.7) / 2;
  const v0 = 8 - half;
  const v1 = 8 + half;
  const back = 8 - m(0.35);
  const front = 8 + m(0.35);
  const leg = m(0.15);
  const seat = mz(0.52);
  const top = mz(1);
  const parts: HdPart[] = [
    shadowOn(GRASS, back + 0.3, v0, front, v1, 0.6),
    // Cast ends: a post up to the back rest behind, a front leg under the seat.
    { solid: hbox(back, v0, 0, back + leg, v0 + leg, top), paint: flat(frame) },
    { solid: hbox(back, v1 - leg, 0, back + leg, v1, top), paint: flat(frame) },
    { solid: hbox(front - leg, v0, 0, front, v0 + leg, seat), paint: flat(frame) },
    { solid: hbox(front - leg, v1 - leg, 0, front, v1, seat), paint: flat(frame) },
    { solid: hbox(back, v0, seat - 0.3, front, v0 + leg, seat), paint: flat(frame) },
    { solid: hbox(back, v1 - leg, seat - 0.3, front, v1, seat), paint: flat(frame) },
  ];
  // Two seat slats and two back slats.
  const sl = (front - back) / 2;
  for (let k = 0; k < 2; k++)
    parts.push({
      solid: hbox(back + k * sl + 0.05, v0, seat, back + (k + 1) * sl, v1, seat + 0.35),
      paint: grain(slat, `slat${look}`, 0.12, 2),
    });
  // Back slats, the top one catching the light.
  for (let k = 0; k < 2; k++)
    parts.push({
      solid: hbox(back, v0, seat + 0.6 + k * 0.75, back + 0.3, v1, seat + 1 + k * 0.75),
      paint: grain(k === 1 ? mul(slat, 1.18) : slat, `back${look}`, 0.12, 2),
    });
  return render(parts, 4, 1, side);
}

// ---------------------------------------------------------------------------
// Lamps: a classic lantern post, a double-headed post, a low bollard light.

function lamp(variant: number): Canvas {
  // Park lamps: a lantern post about 4 m tall, a double post a little taller,
  // a bollard 1 m, and a floodlight mast of 12 m over a sports ground. Four
  // drawings per look, one against each side of the tile (variant 4 × look +
  // side), so the post stands at the edge of the path it lights (07.1).
  const look = Math.floor(variant / 4);
  const side = variant % 4;
  const EDGE = 5.2;
  const cu = 8 + (side === 0 ? EDGE : side === 2 ? -EDGE : 0);
  const cv = 8 + (side === 1 ? EDGE : side === 3 ? -EDGE : 0);
  // Arms and bars run along the path, across the side the lamp stands against.
  const acrossU = side === 1 || side === 3;
  const lantern = (u: number, v: number, z: number): HdPart[] => [
    { solid: hbox(u - 0.5, v - 0.5, z, u + 0.5, v + 0.5, z + mz(0.55)), paint: flat(GLASS) },
    {
      solid: hpyramid(u - 0.7, v - 0.7, u + 0.7, v + 0.7, z + mz(0.55), mz(0.25)),
      paint: flat(POST),
    },
    { solid: hbox(u - 0.4, v - 0.4, z - 0.25, u + 0.4, v + 0.4, z), paint: flat(POST) },
  ];
  // Park posts are slim and a softer green-grey than the street's iron, so
  // they stand beside a path without dominating it (07.0 review, P2-01).
  const POST: RGB = [86, 98, 92];
  if (look === 3) {
    // A floodlight mast for a sports ground: a tall lattice-grey pole with a
    // bar of four lamps, the bar square to the side the field is on.
    const h = 26;
    const grey: RGB = [120, 126, 124];
    const parts: HdPart[] = [
      { solid: hcyl(8, 8, 1.1, 0, 1), paint: flat(DARK_STONE) },
      { solid: hcyl(8, 8, 0.45, 1, h), paint: flat(grey) },
    ];
    const box = (a0: number, b0: number, z0: number, a1: number, b1: number, z1: number) =>
      acrossU ? hbox(a0, b0, z0, a1, b1, z1) : hbox(b0, a0, z0, b1, a1, z1);
    parts.push({ solid: box(4.5, 7.4, h, 11.5, 8.6, h + 0.8), paint: flat(grey) });
    for (let k = 0; k < 4; k++) {
      const a = 5 + k * 2;
      parts.push({ solid: box(a - 0.8, 7, h + 0.8, a + 0.8, 9, h + 2.6), paint: flat(GLASS) });
      parts.push({ solid: box(a - 0.9, 6.9, h + 2.6, a + 0.9, 9.1, h + 3.1), paint: flat(IRON) });
    }
    return render(parts, 32);
  }
  // A bollard is about 0.3 m across, its foot too (06.7 follow-up: people true to life).
  const parts: HdPart[] = [
    { solid: hcyl(cu, cv, look === 2 ? 0.32 : 0.45, 0, 0.6), paint: flat(POST) },
  ];
  if (look === 2) {
    parts.push({ solid: hcyl(cu, cv, 0.26, 0.6, mz(0.6)), paint: flat(POST) });
    parts.push({ solid: hcyl(cu, cv, 0.25, mz(0.6), mz(0.85)), paint: flat(GLASS) });
    parts.push({ solid: hcyl(cu, cv, 0.3, mz(0.85), mz(1)), paint: flat(POST) });
  } else if (look === 0) {
    const h = mz(3.3);
    parts.push({ solid: hcyl(cu, cv, 0.25, 0.6, h), paint: flat(POST) });
    parts.push(...lantern(cu, cv, h));
  } else {
    const h = mz(4.1);
    const arm = m(0.75);
    parts.push({ solid: hcyl(cu, cv, 0.25, 0.6, h + 0.6), paint: flat(POST) });
    if (acrossU) {
      parts.push({
        solid: hbox(cu - arm, cv - 0.2, h, cu + arm, cv + 0.2, h + 0.4),
        paint: flat(POST),
      });
      parts.push(...lantern(cu - arm, cv, h - mz(0.75)), ...lantern(cu + arm, cv, h - mz(0.75)));
    } else {
      parts.push({
        solid: hbox(cu - 0.2, cv - arm, h, cu + 0.2, cv + arm, h + 0.4),
        paint: flat(POST),
      });
      parts.push(...lantern(cu, cv - arm, h - mz(0.75)), ...lantern(cu, cv + arm, h - mz(0.75)));
    }
  }
  return render(parts, 12);
}

// ---------------------------------------------------------------------------
// Fountains: a small basin with one jet, a two-tier fountain, a large basin
// with a figure column in the middle.

function fountain(variant: number): Canvas {
  const r = [5, 6.5, 7.6][variant]!;
  const water = ({ p }: Pt): RGB => {
    const ring = Math.hypot(p[0] - 8, p[1] - 8);
    const n = noise(
      "ripple",
      Math.floor(ring * 1.4),
      Math.floor(Math.atan2(p[1] - 8, p[0] - 8) * 4),
    );
    return n > 0.82 ? mix(WATER, FOAM, 0.5) : mul(WATER, 0.94 + n * 0.1);
  };
  const parts: HdPart[] = [
    { solid: hcyl(8, 8, r, 0, 1.8), paint: grain(STONE, "rim", 0.1, 1.2) },
    { solid: hcyl(8, 8, r - 0.9, 0, 1.85), paint: water, noShadow: true },
  ];
  const jet = (z0: number, z1: number, w = 0.35): HdPart => ({
    solid: hcyl(8, 8, w, z0, z1),
    paint: () => ({ color: FOAM, emissive: true }),
    noShadow: true,
  });
  if (variant === 0) {
    parts.push({ solid: hcyl(8, 8, 0.9, 1.8, 3), paint: flat(DARK_STONE) }, jet(3, 8));
    parts.push({ solid: hsphere(8, 8, 8, 0.9), paint: () => ({ color: FOAM, emissive: true }) });
  } else if (variant === 1) {
    parts.push(
      { solid: hcyl(8, 8, 1, 1.8, 6), paint: grain(STONE, "col", 0.1) },
      { solid: hcyl(8, 8, 3.2, 6, 6.9), paint: grain(STONE, "bowl", 0.1) },
      { solid: hcyl(8, 8, 2.6, 6, 6.95), paint: water, noShadow: true },
      { solid: hcyl(8, 8, 0.6, 6.9, 9), paint: grain(STONE, "col2", 0.1) },
      jet(9, 12),
    );
    // Water falling from the bowl's lip.
    for (let k = 0; k < 8; k++) {
      const a = (k / 8) * Math.PI * 2;
      parts.push({
        solid: hcyl(8 + Math.cos(a) * 3.3, 8 + Math.sin(a) * 3.3, 0.3, 1.9, 6.2),
        paint: () => ({ color: mix(FOAM, WATER, 0.25), emissive: true }),
        noShadow: true,
      });
    }
  } else {
    parts.push(
      { solid: hcyl(8, 8, 1.8, 1.8, 7), paint: grain(STONE, "ped", 0.1) },
      { solid: hcyl(8, 8, 2.2, 7, 7.8), paint: grain(STONE, "ped2", 0.1) },
      ...figure(8, 8, 7.8, BRONZE),
    );
    for (let k = 0; k < 4; k++) {
      const a = (k / 4) * Math.PI * 2 + Math.PI / 4;
      const [cu, cv] = [8 + Math.cos(a) * 4.2, 8 + Math.sin(a) * 4.2];
      parts.push({
        solid: hcyl(cu, cv, 0.35, 1.8, 4.5 - Math.abs(Math.cos(a)) * 0.6),
        paint: () => ({ color: FOAM, emissive: true }),
        noShadow: true,
      });
    }
  }
  return render(parts, 24);
}

/** A standing figure in a long coat, about 7 units tall, one hand on a cane. */
function figure(u: number, v: number, z: number, c: RGB): HdPart[] {
  const paint = grain(c, "bronze", 0.22, 0.5);
  return [
    { solid: hbox(u - 0.6, v - 0.9, z, u + 0.6, v - 0.2, z + 2.2), paint },
    { solid: hbox(u - 0.6, v + 0.2, z, u + 0.6, v + 0.9, z + 2.2), paint },
    // The coat, wider at the hem, then the chest and shoulders.
    { solid: hbox(u - 0.9, v - 1.2, z + 1.6, u + 0.9, v + 1.2, z + 3.8), paint },
    { solid: hbox(u - 0.75, v - 1.35, z + 3.8, u + 0.75, v + 1.35, z + 5.2), paint },
    { solid: hcyl(u, v, 0.35, z + 5.2, z + 5.6), paint },
    { solid: hsphere(u, v, z + 6.15, 0.7), paint },
    { solid: hbox(u - 0.35, v - 1.75, z + 2.6, u + 0.35, v - 1.25, z + 5), paint },
    { solid: hbox(u - 0.35, v + 1.25, z + 2.8, u + 0.35, v + 1.75, z + 5), paint },
    { solid: hbox(u + 0.2, v + 1.5, z, u + 0.5, v + 1.8, z + 2.9), paint },
  ];
}

// ---------------------------------------------------------------------------
// Statues: a bronze figure on a pedestal, a column with a globe, a modern
// sculpture of red steel arcs.

function statue(variant: number): Canvas {
  const stone = grain(STONE, "pedestal", 0.1, 1.2);
  const parts: HdPart[] = [{ solid: hbox(3, 3, 0, 13, 13, 0.8), paint: stone }];
  if (variant === 0) {
    parts.push(
      { solid: hbox(4.5, 4.5, 0.8, 11.5, 11.5, 2), paint: stone },
      { solid: hbox(5.5, 5.5, 2, 10.5, 10.5, 8), paint: grain(DARK_STONE, "plinth", 0.08, 2) },
      { solid: hbox(5, 5, 8, 11, 11, 8.8), paint: stone },
      ...figure(8, 8, 8.8, BRONZE),
    );
  } else if (variant === 1) {
    parts.push(
      { solid: hbox(5, 5, 0.8, 11, 11, 3), paint: stone },
      { solid: hcyl(8, 8, 1.7, 3, 17), paint: grain(STONE, "column", 0.08, 1.5) },
      { solid: hbox(6, 6, 17, 10, 10, 18), paint: stone },
      { solid: hsphere(8, 8, 19.6, 1.7), paint: flat([204, 164, 64]) },
    );
  } else {
    const red: RGB = [196, 60, 48];
    parts.push({ solid: hbox(4, 4, 0.8, 12, 12, 1.4), paint: grain(DARK_STONE, "base", 0.1) });
    // Two interlocking arcs made of short segments.
    for (let k = 0; k <= 24; k++) {
      const a = (k / 24) * Math.PI;
      const u = 8 + Math.cos(a) * 4.4;
      const z = 1.4 + Math.sin(a) * 9;
      parts.push({
        solid: hbox(u - 0.55, 7.3, z - 0.55, u + 0.55, 8.7, z + 0.55),
        paint: flat(red),
      });
      const v = 8 + Math.cos(a) * 3.4;
      const z2 = 1.4 + Math.sin(a) * 6;
      parts.push({
        solid: hbox(7.4, v - 0.5, z2 - 0.5, 8.6, v + 0.5, z2 + 0.5),
        paint: flat(mul(red, 0.9)),
      });
    }
  }
  return render(parts, 24);
}

// ---------------------------------------------------------------------------
// Pavilions: a round white gazebo with a green copper dome, a bandstand with a
// red roof on a raised deck.

function pavilion(variant: number): Canvas {
  const parts: HdPart[] = [];
  if (variant === 0) {
    // A gazebo about 5 m across and 5 m to the finial.
    const R = m(2.5);
    const eave = mz(2.6);
    parts.push({ solid: hcyl(8, 8, R, 0, 0.8), paint: grain(STONE, "deck", 0.08, 1.5) });
    for (let k = 0; k < 6; k++) {
      const a = (k / 6) * Math.PI * 2 + 0.3;
      parts.push({
        solid: hcyl(8 + Math.cos(a) * (R - 0.8), 8 + Math.sin(a) * (R - 0.8), 0.35, 0.8, eave),
        paint: flat(WHITE),
      });
    }
    parts.push(
      { solid: hcyl(8, 8, R - 0.1, eave, eave + 0.8), paint: flat(WHITE) },
      {
        solid: hsphere(8, 8, eave - 0.4, R + 0.3, eave + 0.8),
        paint: grain([92, 156, 132], "copper", 0.12, 1),
      },
      { solid: hcyl(8, 8, 0.25, eave + R, eave + R + 1.2), paint: flat([204, 164, 64]) },
      { solid: hsphere(8, 8, eave + R + 1.4, 0.45), paint: flat([204, 164, 64]) },
    );
  } else {
    parts.push(
      { solid: hbox(1.5, 1.5, 0, 14.5, 14.5, 2.2), paint: grain([180, 166, 142], "band", 0.1, 2) },
      { solid: hbox(1.2, 1.2, 2.2, 14.8, 14.8, 2.6), paint: flat(WHITE) },
    );
    for (const [u, v] of [
      [2.2, 2.2],
      [13.8, 2.2],
      [2.2, 13.8],
      [13.8, 13.8],
    ] as const)
      parts.push({ solid: hbox(u - 0.5, v - 0.5, 2.6, u + 0.5, v + 0.5, 10), paint: flat(WHITE) });
    // A railing round the deck.
    for (const [u0, v0, u1, v1] of [
      [1.7, 1.7, 14.3, 2.1],
      [1.7, 13.9, 14.3, 14.3],
      [1.7, 1.7, 2.1, 14.3],
      [13.9, 1.7, 14.3, 14.3],
    ] as const)
      parts.push({ solid: hbox(u0, v0, 4.2, u1, v1, 4.6), paint: flat(WHITE) });
    parts.push(
      { solid: hbox(0.8, 0.8, 10, 15.2, 15.2, 10.8), paint: flat(WHITE) },
      {
        solid: hhip(0.4, 0.4, 15.6, 15.6, 10.8, 5),
        paint: grain([172, 60, 48], "tiles", 0.14, 0.8),
      },
    );
  }
  return render(parts, 28);
}

// ---------------------------------------------------------------------------
// Playground: swings, a slide, a climbing frame, a sandpit.

function playground(variant: number): Canvas {
  // Softer primaries than a toy box, and a shadow on the sand under each
  // piece so it stands on the ground (07.0 review, P2-05).
  const red: RGB = [188, 82, 66];
  const blue: RGB = [72, 116, 178];
  const yellow: RGB = [222, 184, 78];
  const SAND: RGB = [214, 196, 140];
  const parts: HdPart[] = [];
  const look = variant % 4;
  const turn = Math.floor(variant / 4);
  // Real sizes, a little larger as the people are: swings 2.4 m high on a
  // 3.5 m beam, a slide from a 1.5 m deck, a climbing frame 3 m square.
  if (look === 0) {
    // Two posts each end and a top bar, two seats on chains.
    const v0 = 8 - m(1.9);
    const v1 = 8 + m(1.9);
    const top = mz(2.5);
    const legs = [8 - m(0.8), 8 + m(0.8)];
    parts.push(shadowOn(SAND, legs[0]!, v0, legs[1]!, v1, 2));
    for (const v of [v0, v1])
      for (const u of legs)
        parts.push({ solid: hbox(u - 0.3, v - 0.3, 0, u + 0.3, v + 0.3, top), paint: flat(blue) });
    parts.push({ solid: hbox(7.7, v0 - 0.3, top - 0.5, 8.3, v1 + 0.3, top), paint: flat(red) });
    for (const v of [8 - m(0.8), 8 + m(0.8)]) {
      const seat = mz(0.45);
      parts.push({ solid: hbox(7.9, v - 0.5, seat, 8.1, v - 0.35, top - 0.5), paint: flat(IRON) });
      parts.push({ solid: hbox(7.9, v + 0.35, seat, 8.1, v + 0.5, top - 0.5), paint: flat(IRON) });
      parts.push({
        solid: hbox(7.5, v - 0.55, seat - 0.25, 8.5, v + 0.55, seat),
        paint: flat(yellow),
      });
    }
  } else if (look === 1) {
    // A tower with a ladder and a slide running down along +u.
    const u0 = 8 - m(2.2);
    const u1 = u0 + m(1.2);
    const v0 = 8 - m(0.6);
    const v1 = 8 + m(0.6);
    const deck = mz(1.5);
    parts.push(shadowOn(SAND, u0, v0, u1 + m(3.2), v1, 2));
    for (const u of [u0, u1])
      for (const v of [v0, v1])
        parts.push({
          solid: hbox(u - 0.3, v - 0.3, 0, u + 0.3, v + 0.3, mz(2.4)),
          paint: flat(yellow),
        });
    parts.push({
      solid: hbox(u0 - 0.2, v0 - 0.2, deck - 0.4, u1 + 0.2, v1 + 0.2, deck),
      paint: grain(WOOD, "deck", 0.1),
    });
    parts.push({
      solid: hpyramid(u0 - 0.5, v0 - 0.5, u1 + 0.5, v1 + 0.5, mz(2.4), mz(0.7)),
      paint: flat(red),
    });
    for (let k = 0; k < 4; k++)
      parts.push({
        solid: hbox(u0 - 0.3, 7.2, 0.8 + k * 0.75, u0, 8.8, 1 + k * 0.75),
        paint: flat(IRON),
      });
    const end = u1 + m(3.2);
    parts.push({ solid: ramp(u1, end, 7.4, 8.6, deck, 0.6, 0.4), paint: flat(blue) });
    parts.push({
      solid: ramp(u1, end, 7.2, 7.4, deck + 0.6, 1.2, 0.9),
      paint: flat(mul(blue, 0.85)),
    });
    parts.push({
      solid: ramp(u1, end, 8.6, 8.8, deck + 0.6, 1.2, 0.9),
      paint: flat(mul(blue, 0.85)),
    });
  } else if (look === 2) {
    // A climbing frame: a cube of bars with a little roof.
    // Corner posts, two rings of rails round the outside and one rung across
    // the middle: fewer bars, so it reads as a frame and not as a lattice.
    const bar = (s: HdSolid): HdPart => ({ solid: s, paint: flat(red) });
    const a = 8 - m(1.5);
    const b = 8 + m(1.5);
    const h = mz(2);
    parts.push(shadowOn(SAND, a, a, b, b, 2));
    for (const u of [a, b])
      for (const v of [a, b]) parts.push(bar(hbox(u - 0.3, v - 0.3, 0, u + 0.3, v + 0.3, h)));
    for (const z of [h / 2, h])
      for (const t of [a, b]) {
        parts.push(bar(hbox(a, t - 0.2, z - 0.4, b, t + 0.2, z)));
        parts.push(bar(hbox(t - 0.2, a, z - 0.4, t + 0.2, b, z)));
      }
    parts.push(bar(hbox(a, 7.8, h / 2 - 0.4, b, 8.2, h / 2)));
    parts.push({
      solid: hbox(a, a, h / 2 - 0.3, 8, b, h / 2),
      paint: grain(WOOD, "frame-deck", 0.1),
    });
    parts.push({ solid: hpyramid(a - 0.4, a - 0.4, 8.4, 8.4, h, mz(0.7)), paint: flat(blue) });
  } else {
    // A sandpit 4 m square in a timber frame with a bucket, beside a spring
    // rider a child can sit on.
    const a = 8 - m(2);
    const b = 8 + m(2);
    const f = 0.7;
    const rim = mz(0.3);
    parts.push(
      { solid: hbox(a, a, 0, b, a + f, rim), paint: grain(WOOD, "frame", 0.12, 2) },
      { solid: hbox(a, b - f, 0, b, b, rim), paint: grain(WOOD, "frame", 0.12, 2) },
      { solid: hbox(a, a, 0, a + f, b, rim), paint: grain(WOOD, "frame", 0.12, 2) },
      { solid: hbox(b - f, a, 0, b, b, rim), paint: grain(WOOD, "frame", 0.12, 2) },
      {
        solid: hbox(a + f, a + f, 0, b - f, b - f, rim - 0.2),
        paint: grain([222, 204, 150], "sand", 0.12, 0.6),
      },
      { solid: hcyl(6.5, 9.5, 0.35, rim - 0.2, rim + 0.5), paint: flat(red) },
      { solid: hcyl(10, 6, 0.2, rim - 0.2, mz(0.45)), paint: flat(IRON) },
      { solid: hbox(9.4, 5.6, mz(0.45), 10.8, 6.4, mz(0.7)), paint: flat(yellow) },
      { solid: hsphere(11, 6, mz(0.85), 0.45), paint: flat(yellow) },
    );
  }
  return render(parts, 16, 1, turn);
}

// ---------------------------------------------------------------------------
// Picnic tables: a timber table with two benches, either way round.

function picnic(variant: number): Canvas {
  // A table 1.9 m long and 0.8 m wide, its top 0.75 m up, with a bench 0.45 m
  // high along each side: about 1.9 × 1.6 m in all, drawn a little larger.
  const wood = grain(WOOD, "picnic", 0.14, 2);
  const u0 = 8 - m(1.05);
  const u1 = 8 + m(1.05);
  const w = m(0.45);
  const seatOff = m(0.85);
  const top = mz(0.8);
  const seat = mz(0.48);
  const parts: HdPart[] = [
    shadowOn(GRASS, u0, 8 - seatOff - 0.3, u1, 8 + seatOff + 0.3, 1),
    { solid: hbox(u0, 8 - w, top - 0.35, u1, 8 + w, top), paint: wood },
    { solid: hbox(u0, 8 - seatOff - 0.3, seat - 0.3, u1, 8 - seatOff + 0.3, seat), paint: wood },
    { solid: hbox(u0, 8 + seatOff - 0.3, seat - 0.3, u1, 8 + seatOff + 0.3, seat), paint: wood },
  ];
  for (const u of [u0 + 0.5, u1 - 0.9])
    parts.push(
      {
        solid: hbox(u, 8 - seatOff, 0, u + 0.4, 8 + seatOff, 0.35),
        paint: flat(mul(WOOD, 0.8)),
      },
      {
        solid: hbox(u, 7.7, 0, u + 0.4, 8.3, top - 0.35),
        paint: flat(mul(WOOD, 0.8)),
      },
    );
  return render(parts, 4, 1, variant % 2);
}

// ---------------------------------------------------------------------------
// Ball courts on 2 × 2 tiles, variant 2 × look + axis (the court's length along
// the map's x for axis 0): a tennis court, a basketball court. Each stands on
// its own hard surface inside a low mesh fence.

function court(variant: number): Canvas {
  const axis = variant % 2;
  const look = Math.floor(variant / 2);
  const S = 32;
  const [outer, inner]: RGB[] =
    look === 0
      ? [
          [170, 92, 66],
          [74, 132, 96],
        ]
      : [
          [64, 98, 150],
          [196, 116, 62],
        ];
  const line: RGB = [236, 236, 228];
  // Court in along-axis (a) / across (b) coordinates, built along u then turned.
  const paint = ({ p }: Pt): RGB => {
    const [a, b] = [p[0], p[1]];
    const inCourt = a > 4 && a < 28 && b > 7 && b < 25;
    const near = (x: number, y: number) => Math.abs(x - y) < 0.3;
    let isLine = false;
    if (look === 0) {
      isLine =
        (inCourt && (near(a, 4.3) || near(a, 27.7) || near(b, 7.3) || near(b, 24.7))) ||
        (a > 4 && a < 28 && (near(b, 9.5) || near(b, 22.5))) ||
        (b > 9.5 && b < 22.5 && (near(a, 10) || near(a, 22))) ||
        (a > 10 && a < 22 && near(b, 16));
    } else {
      const d1 = Math.hypot(a - 5, b - 16);
      const d2 = Math.hypot(a - 27, b - 16);
      isLine =
        (inCourt && (near(a, 4.3) || near(a, 27.7) || near(b, 7.3) || near(b, 24.7))) ||
        (b > 7 && b < 25 && near(a, 16)) ||
        Math.abs(Math.hypot(a - 16, b - 16) - 2.6) < 0.3 ||
        (a < 16 && Math.abs(d1 - 7) < 0.3) ||
        (a > 16 && Math.abs(d2 - 7) < 0.3) ||
        (b > 13.5 && b < 18.5 && (near(a, 10) || near(a, 22))) ||
        (a < 10 && (near(b, 13.5) || near(b, 18.5)) && a > 4) ||
        (a > 22 && (near(b, 13.5) || near(b, 18.5)) && a < 28);
    }
    if (isLine) return line;
    const base = inCourt ? inner! : outer!;
    return mul(base, 0.96 + noise("court", look, Math.floor(a), Math.floor(b)) * 0.06);
  };
  const parts: HdPart[] = [
    { solid: hbox(0.5, 0.5, 0, S - 0.5, S - 0.5, 0.2), paint, noShadow: true },
  ];
  const mesh: RGB = [70, 88, 80];
  // Posts and rails of a low fence round the court.
  // Gaps in the middle of both long sides are the way in (07.0 review, P1-02).
  const G0 = 12.96;
  const G1 = 19.04;
  for (let k = 0; k <= 5; k++) {
    const t = 0.8 + k * 6.08;
    for (const [u, v] of [
      [t, 0.8],
      [t, S - 0.8],
      [0.8, t],
      [S - 0.8, t],
    ] as const)
      parts.push({ solid: hbox(u - 0.2, v - 0.2, 0.2, u + 0.2, v + 0.2, 3.6), paint: flat(mesh) });
  }
  for (const z of [3.3])
    for (const [u0, v0, u1, v1] of [
      [0.6, 0.6, G0, 1],
      [G1, 0.6, S - 0.6, 1],
      [0.6, S - 1, G0, S - 0.6],
      [G1, S - 1, S - 0.6, S - 0.6],
      [0.6, 0.6, 1, S - 0.6],
      [S - 1, 0.6, S - 0.6, S - 0.6],
    ] as const)
      parts.push({
        solid: hbox(u0 + 0.1, v0 + 0.1, z, u1 - 0.1, v1 - 0.1, z + 0.25),
        paint: flat(mesh),
      });
  if (look === 0) {
    // The net across the middle.
    parts.push({ solid: hbox(15.85, 6.5, 0.2, 16.15, 25.5, 2), paint: flat(WHITE) });
    parts.push({ solid: hbox(15.7, 6.2, 0.2, 16.3, 6.8, 2.4), paint: flat(IRON) });
    parts.push({ solid: hbox(15.7, 25.2, 0.2, 16.3, 25.8, 2.4), paint: flat(IRON) });
  } else {
    // A hoop at each end.
    for (const [a, dir] of [
      [2.4, 1],
      [29.6, -1],
    ] as const) {
      // A post behind the end line, an arm out to a framed backboard, the
      // orange ring in front of it.
      const back = a - dir * 1.2;
      parts.push({ solid: hbox(back - 0.4, 15.6, 0.2, back + 0.4, 16.4, 9), paint: flat(IRON) });
      parts.push({
        solid: hbox(Math.min(back, a), 15.8, 8.2, Math.max(back, a), 16.2, 8.6),
        paint: flat(IRON),
      });
      parts.push({
        solid: hbox(a - 0.25, 13.6, 6.6, a + 0.25, 18.4, 10.4),
        paint: flat([60, 62, 64]),
      });
      parts.push({
        solid: hbox(a + dir * 0.15 - 0.2, 14, 7, a + dir * 0.15 + 0.2, 18, 10),
        paint: flat(WHITE),
      });
      parts.push({ solid: hcyl(a + dir * 1.6, 16, 1, 7.6, 7.9), paint: flat([220, 96, 40]) });
    }
  }
  return render(parts, 12, 2, axis);
}

// ---------------------------------------------------------------------------
// A small football pitch on 4 × 4 tiles, mown in stripes, with goals; variant
// = axis (its length along the map's x for 0).

function pitch(variant: number): Canvas {
  const S = 64;
  const line: RGB = [240, 240, 232];
  const paint = ({ p }: Pt): RGB => {
    const [a, b] = [p[0], p[1]];
    const near = (x: number, y: number) => Math.abs(x - y) < 0.35;
    const inField = a > 5 && a < 59 && b > 12 && b < 52;
    const isLine =
      (inField && (near(a, 5.4) || near(a, 58.6) || near(b, 12.4) || near(b, 51.6))) ||
      (b > 12 && b < 52 && near(a, 32)) ||
      Math.abs(Math.hypot(a - 32, b - 32) - 6) < 0.35 ||
      (b > 22 && b < 42 && (near(a, 15) || near(a, 49))) ||
      (((a > 5 && a < 15) || (a > 49 && a < 59)) && (near(b, 22) || near(b, 42))) ||
      Math.hypot(a - 32, b - 32) < 0.6;
    if (isLine) return line;
    const stripe = Math.floor(a / 5.4) % 2 === 0;
    const base: RGB = inField ? (stripe ? [96, 152, 56] : [84, 138, 48]) : [98, 146, 52];
    return mul(base, 0.97 + noise("pitch", Math.floor(a), Math.floor(b)) * 0.05);
  };
  const parts: HdPart[] = [
    { solid: hbox(0.5, 0.5, 0, S - 0.5, S - 0.5, 0.15), paint, noShadow: true },
  ];
  for (const [a, dir] of [
    [5.4, -1],
    [58.6, 1],
  ] as const) {
    // White posts and crossbar; behind them a net of thin grey strands on a
    // light frame, open so the grass shows through (07.0 review, P2-04).
    for (const b of [28, 36])
      parts.push({ solid: hbox(a - 0.35, b - 0.35, 0, a + 0.35, b + 0.35, 4), paint: flat(WHITE) });
    parts.push({ solid: hbox(a - 0.35, 28, 3.6, a + 0.35, 36, 4), paint: flat(WHITE) });
    const rear = a + dir * 2.4;
    const net: RGB = [176, 180, 178];
    const lo = Math.min(a, rear);
    const hi = Math.max(a, rear);
    for (const b of [28, 36]) {
      parts.push({
        solid: hbox(rear - 0.15, b - 0.15, 0, rear + 0.15, b + 0.15, 2),
        paint: flat(net),
      });
      parts.push({ solid: hbox(lo, b - 0.12, 3.7, hi, b + 0.12, 3.9), paint: flat(net) });
      for (let z = 0.8; z < 3.6; z += 1)
        parts.push({ solid: hbox(lo, b - 0.1, z, hi, b + 0.1, z + 0.15), paint: flat(net) });
    }
    for (let b = 28; b <= 36.01; b += 1.33)
      parts.push({ solid: hbox(rear - 0.1, b - 0.1, 0, rear + 0.1, b + 0.1, 2), paint: flat(net) });
    for (const z of [0.9, 1.9])
      parts.push({ solid: hbox(rear - 0.1, 28, z, rear + 0.1, 36, z + 0.15), paint: flat(net) });
    for (let b = 29.33; b < 36; b += 1.33)
      parts.push({ solid: hbox(lo, b - 0.1, 3.7, hi, b + 0.1, 3.85), paint: flat(net) });
  }
  // Two rows of benches for spectators along the far touchline.
  for (const x of [20, 38])
    parts.push(
      { solid: hbox(x, 6.5, 0, x + 8, 8.5, 1.6), paint: grain(WOOD, "stand", 0.12, 2) },
      { solid: hbox(x, 4.5, 0, x + 8, 6.5, 2.8), paint: grain(WOOD, "stand2", 0.12, 2) },
    );
  return render(parts, 12, 4, variant % 2);
}

// ---------------------------------------------------------------------------
// Town-square paving (ground "plaza"): pale limestone flags laid in a running
// bond with a darker band every four rows, so a square reads as a designed
// place and not as a wide pavement. Four variants shift the band and the wear.

function plazaGround(variant: number): Canvas {
  const stone: RGB = [206, 196, 176];
  const band: RGB = [160, 146, 128];
  const paint = ({ p }: Pt): RGB => {
    const [u, v] = p;
    const row = Math.floor(v / 4);
    const off = row % 2 ? 2.5 : 0;
    const col = Math.floor((u + off) / 5);
    const joint = v % 4 < 0.3 || (u + off) % 5 < 0.3;
    if (joint) return mul(stone, 0.8);
    const banded = (row + variant) % 4 === 0;
    const tone = 0.94 + noise("plaza", variant, row, col) * 0.1;
    return mul(banded ? band : stone, tone);
  };
  const img = renderHd([{ solid: hbox(0, 0, 0, 16, 16, 0.01), paint, noShadow: true }], {
    tiles: 1,
    density: D,
    samples: 2,
    height: 0,
  });
  const c = new Canvas(img.width, img.height);
  c.data.set(img.data);
  return c;
}

{
  const files: Record<string, Canvas> = {};
  for (let v = 0; v < 4; v++) files[`variant-${v}.png`] = plazaGround(v);
  writeFolder({
    dir: join("assets", "ground", "plaza"),
    manifest: { id: "plaza", kind: "ground", ...CREDITS, density: D },
    files,
  });
}

const root = join("assets", "vegetation");
const sets: [string, number, (v: number) => Canvas, number?][] = [
  ["footpath", 16 * FOOTPATH_LOOKS, footpath],
  ["flowerbed", 3, flowerbed],
  ["bench", 8, bench],
  ["lamp", 16, lamp],
  ["fountain", 3, fountain],
  ["statue", 3, statue],
  ["pavilion", 2, pavilion],
  ["playground", 8, playground],
  ["picnic", 2, picnic],
  ["court", 4, court, 2],
  ["pitch", 2, pitch, 4],
];
for (const [kind, count, draw, footprint] of sets) {
  const files: Record<string, Canvas> = {};
  for (let v = 0; v < count; v++) files[`variant-${v}.png`] = draw(v);
  writeFolder({
    dir: join(root, kind),
    manifest: {
      id: kind,
      kind: "vegetation",
      ...CREDITS,
      density: D,
      ...(footprint ? { footprint } : {}),
    },
    files,
  });
}
console.log("✓ Drew park and square furniture");
