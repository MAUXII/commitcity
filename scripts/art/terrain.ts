// Ground, road and vegetation art (ART_DIRECTION.md §10). Run: pnpm art
import { join } from "node:path";
import {
  DECORATION_VARIANT_COUNT,
  GROUND_VARIANT_COUNT,
  WATER_SHAPE_COUNT,
} from "../../src/core/assets";
import {
  COLORS,
  CREDITS,
  Canvas,
  type Hex,
  RAMPS,
  eachDiamondPixel,
  noise,
  writeFolder,
} from "./kit";
import { type HdPart, hbox, hcyl, hsphere, renderHd } from "./hd";
import { type Material, box, cylinder, dome, render } from "./solids";

const W = 32;
const H = 16;

type GroundArt = "grass" | "meadow" | "forest" | "dirt" | "sand" | "field" | "rocks" | "pavement";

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
  else if (kind === "meadow") {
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
    const ripple = smooth(`water:${mask & 15}`, x, y, 12);
    let color: Rgb;
    if (d < 0.02) color = LAND.sand;
    else if (d < 0.07) color = LAND.wetSand;
    else if (d < 0.36) color = mix(LAND.shallow, LAND.water, ((d - 0.07) / 0.29) ** 0.8);
    else {
      color = scale(LAND.water, 0.97 + ripple * 0.06);
      open.add(y * W2 + x);
    }
    c.set(x, y, hex(color));
  });
  // Ripples: two short, faint strokes along the 2:1 axis, inside open water.
  for (let i = 0; i < 2; i++) {
    const x = 16 + Math.floor(noise("ripple-x", mask & 15, i) * 28);
    const y = 9 + Math.floor(noise("ripple-y", mask & 15, i) * 12);
    for (let k = 0; k < 6; k++) {
      const [px, py] = [x + k, y + Math.floor(k / 2)];
      if (open.has(py * W2 + px)) c.set(px, py, hex(mix(LAND.water, LAND.wave, k % 5 ? 0.6 : 0.3)));
    }
  }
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
  const img = renderHd(parts, { tiles: 1, density: D, samples: 2, height: 8 });
  const full = new Canvas(img.width, img.height);
  full.data.set(img.data);
  // Drop empty rows from the top in whole 8 px steps (§4.4).
  let first = 0;
  while (first < full.height && ![...Array(full.width).keys()].some((x) => full.opaque(x, first)))
    first++;
  const drop = Math.min(Math.floor(first / 8) * 8, full.height - H2);
  const c = new Canvas(full.width, full.height - drop);
  c.data.set(full.data.subarray(drop * full.width * 4));
  return c;
}

/**
 * One road shape. Mask bits name the neighbors in view space: 1 = +x (lower right
 * edge), 2 = +y (lower left), 4 = -x (upper left), 8 = -y (upper right). Sides
 * without a neighbor get a sidewalk and a curb; lane dashes run toward the others
 * and line up across tiles (dashes sit at tile edges, gaps at tile centers).
 */
function road(mask: number, bridge = false): Canvas {
  const c = new Canvas(W, H);
  const has = (side: number) => (mask & (1 << side)) !== 0;
  const [, asphalt, speck] = RAMPS.asphalt;
  eachDiamondPixel(W, (x, y, { top, bottom }) => {
    const right = x >= W / 2;
    const fromTop = y - top;
    const fromBottom = bottom - y;
    const edge = (side: number, d: number) => !has(side) && d <= 2;
    const topSide = right ? 3 : 2;
    const bottomSide = right ? 0 : 1;
    const d = edge(topSide, fromTop) ? fromTop : edge(bottomSide, fromBottom) ? fromBottom : -1;
    if (d === -1) c.set(x, y, noise("road", x, y) < 0.08 ? speck : asphalt);
    // A bridge has a stone parapet where a road has its sidewalk.
    else if (bridge) c.set(x, y, ["3e3546", "7f708a", "c7dcd0"][d]!);
    else if (d === 2) c.set(x, y, COLORS.curb);
    else c.set(x, y, (x + y) % 6 === 0 ? COLORS.sidewalkJoint : COLORS.sidewalk);
  });
  const directions: [side: number, dx: number, dy: number][] = [
    [0, 1, 1],
    [1, -1, 1],
    [2, -1, -1],
    [3, 1, -1],
  ];
  for (const [side, dx, dy] of directions) {
    if (!has(side)) continue;
    for (let t = 4; t < 8; t++) {
      const x = dx > 0 ? W / 2 + t : W / 2 - 1 - t;
      const y = dy > 0 ? H / 2 + Math.floor(t / 2) : H / 2 - 1 - Math.floor(t / 2);
      c.set(x, y, COLORS.lane);
    }
  }
  return c;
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
  "meadow",
  "forest",
  "dirt",
  "sand",
  "field",
  "rocks",
  "pavement",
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
{
  const files: Record<string, Canvas> = {};
  for (let mask = 0; mask < 16; mask++) files[`mask-${mask}.png`] = road(mask);
  writeFolder({
    dir: join(root, "roads", "street"),
    manifest: { id: "street", kind: "road", ...CREDITS },
    files,
  });
}
{
  const files: Record<string, Canvas> = {};
  for (let mask = 0; mask < 16; mask++) files[`mask-${mask}.png`] = road(mask, true);
  writeFolder({
    dir: join(root, "roads", "bridge"),
    manifest: { id: "bridge", kind: "road", ...CREDITS },
    files,
  });
}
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
for (const kind of ["flowers", "weeds", "reeds", "hedge", "fountain", "bench", "lamp"]) {
  const files: Record<string, Canvas> = {};
  const low = kind === "flowers" || kind === "weeds" || kind === "reeds";
  const dense = low || kind === "hedge";
  for (let v = 0; v < DECORATION_VARIANT_COUNT; v++)
    files[`variant-${v}.png`] = low
      ? lowPlants(kind, v)
      : kind === "hedge"
        ? hedge(v)
        : prop(kind, v);
  writeFolder({
    dir: join(root, "vegetation", kind),
    manifest: { id: kind, kind: "vegetation", ...CREDITS, ...(dense ? { density: D } : {}) },
    files,
  });
}
console.log("✓ Drew ground, roads, water, vegetation and props");
