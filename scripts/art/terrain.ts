// Ground, road and vegetation art (ART_DIRECTION.md §10). Run: pnpm art
import { join } from "node:path";
import { DECORATION_VARIANT_COUNT, GROUND_VARIANT_COUNT } from "../../src/core/assets";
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
import { type Material, box, cylinder, dome, render } from "./solids";

const W = 32;
const H = 16;

type GroundArt = "grass" | "meadow" | "forest" | "dirt" | "pavement" | "sand" | "field" | "rocks";

/**
 * The landscape's own ramps, outline first: calm sage grass, and trees in a few
 * flat tones each so their silhouettes read at a glance (ART_DIRECTION §10).
 */
const NATURE = {
  grass: ["4e6a3c", "5f7a48", "718e55", "7d8b63"],
  leaf: ["2c4420", "40700c", "578715", "63a034", "a2a947"],
  pine: ["103418", "2c4420", "3c5830", "547e64", "7d8b63"],
  poplar: ["40700c", "63a034", "a2a947", "cddf6c", "fbff86"],
  orange: ["4f2a0e", "a86b14", "e0a513", "f9c22b", "fbff86"],
  red: ["48160b", "9e4539", "cd683d", "e6904e", "fbb954"],
  sand: ["ab947a", "b2ba90", "c7dcd0"],
  stone: ["3e3546", "625565", "9babb2", "c7dcd0"],
  /** Crop rows per field variant: furrow, row, highlight. Plowed, green, wheat, young. */
  crops: [
    ["4c3e24", "75571f", "8c633e"],
    ["4c3e24", "40700c", "578715"],
    ["75571f", "e0a513", "f9c22b"],
    ["75571f", "718e55", "a2a947"],
  ],
} as const;

/** Every texture variant of a ground kind shares its base color, so tiles meet without seams. */
function ground(kind: GroundArt, variant: number): Canvas {
  const c = new Canvas(W, H);
  const n = (...p: (string | number)[]) => noise("ground", kind, variant, ...p);
  if (kind === "grass" || kind === "meadow" || kind === "forest") {
    // Calm ground: one base tone with a few tufts, so trees and buildings read
    // against it. Meadow and forest floor fade from the grass tone at the tile
    // edge into their own, so patches blend instead of meeting at a hard step.
    const [shade, base, light, pale] = NATURE.grass;
    const tone = kind === "meadow" ? light : kind === "forest" ? shade : base;
    eachDiamondPixel(W, (x, y, { top, bottom }) => {
      const d = Math.min(y - top, bottom - y);
      const p = kind === "grass" ? 0 : 0.85 * Math.min(1, d / 3);
      c.set(x, y, n("tone", x, y) < p ? tone : base);
    });
    for (let i = 0; i < 5; i++) {
      const x = 5 + Math.floor(n("tuft-x", i) * 22);
      const y = 3 + Math.floor(n("tuft-y", i) * 10);
      c.paint(x, y, kind === "forest" ? "3c5830" : light);
      c.paint(x + 1, y - 1, kind === "forest" ? base : pale);
    }
    if (kind === "meadow") {
      // Wild flowers, as in the reference meadows.
      const petals: Hex[] = ["fbff86", "eaaded", "a884f3", "ffffff"];
      for (let i = 0; i < 3; i++)
        c.paint(
          6 + Math.floor(n("flower-x", i) * 20),
          4 + Math.floor(n("flower-y", i) * 8),
          petals[(variant + i) % petals.length]!,
        );
    }
  } else if (kind === "field") {
    // Crop rows along one axis of the tile, so neighbouring tiles of a field
    // continue each other's rows.
    const [furrow, row, glint] = NATURE.crops[variant % NATURE.crops.length]!;
    eachDiamondPixel(W, (x, y) => {
      const stripe = Math.floor((x + 2 * y) / 3) % 2;
      c.set(x, y, stripe ? row : furrow);
    });
    for (let i = 0; i < 6; i++) {
      const x = 4 + Math.floor(n("glint-x", i) * 24);
      const y = 3 + Math.floor(n("glint-y", i) * 10);
      if (c.get(x, y) === row) c.paint(x, y, glint);
    }
  } else if (kind === "rocks") {
    // Grass with grey boulders, lit on the upper left.
    const [, base, light] = NATURE.grass;
    eachDiamondPixel(W, (x, y) => c.set(x, y, base));
    for (let i = 0; i < 4; i++)
      c.paint(5 + Math.floor(n("tuft-x", i) * 22), 3 + Math.floor(n("tuft-y", i) * 10), light);
    const [outline, shade, face, top] = NATURE.stone;
    for (let i = 0; i < 3; i++) {
      const bx = 8 + Math.floor(n("rock-x", i) * 14);
      const by = 5 + Math.floor(n("rock-y", i) * 6);
      const w = 2 + Math.floor(n("rock-w", i) * 3);
      for (let dx = -w; dx <= w; dx++) {
        c.paint(bx + dx, by + 1, outline);
        c.paint(bx + dx, by, dx < 0 ? face : shade);
        if (Math.abs(dx) < w) c.paint(bx + dx, by - 1, dx < 0 ? top : face);
      }
    }
  } else if (kind === "sand") {
    const [dark, base, light] = NATURE.sand;
    eachDiamondPixel(W, (x, y) => c.set(x, y, base));
    for (let i = 0; i < 6; i++) {
      c.paint(4 + Math.floor(n("speck-x", i) * 24), 3 + Math.floor(n("speck-y", i) * 10), dark);
      c.paint(5 + Math.floor(n("glint-x", i) * 22), 4 + Math.floor(n("glint-y", i) * 8), light);
    }
  } else if (kind === "dirt") {
    const [dark, shadow, base, light] = RAMPS.dirt;
    eachDiamondPixel(W, (x, y) => c.set(x, y, base));
    for (let i = 0; i < 10; i++) {
      const x = 3 + Math.floor(n("speck-x", i) * 26);
      const y = 2 + Math.floor(n("speck-y", i) * 12);
      c.paint(x, y, shadow);
      c.paint(x + 1, y, shadow);
    }
    for (let i = 0; i < 3; i++) {
      const x = 5 + Math.floor(n("pebble-x", i) * 22);
      const y = 4 + Math.floor(n("pebble-y", i) * 8);
      c.paint(x, y, light);
      c.paint(x, y + 1, dark);
    }
  } else {
    // Paving slabs: joints on the 2:1 grid repeat every half tile, so they line up across tiles.
    eachDiamondPixel(W, (x, y) => {
      const joint = (x + 2 * y) % 16 === 0 || (((x - 2 * y) % 16) + 16) % 16 === 0;
      c.set(x, y, joint ? COLORS.sidewalkJoint : COLORS.sidewalk);
    });
    for (let i = 0; i < 4; i++)
      c.paint(4 + Math.floor(n("x", i) * 24), 3 + Math.floor(n("y", i) * 10), COLORS.curb);
  }
  return c;
}

/**
 * One road shape. Mask bits name the neighbors in view space: 1 = +x (lower right
 * edge), 2 = +y (lower left), 4 = -x (upper left), 8 = -y (upper right). Sides
 * without a neighbor get a sidewalk and a curb; lane dashes run toward the others
 * and line up across tiles (dashes sit at tile edges, gaps at tile centers).
 */
function road(mask: number): Canvas {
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

/**
 * One water shape. Mask bits as for roads: sides without water get a shore that
 * fades from the grass at the tile edge through wet sand to deep water; the open
 * water carries a few ripples that never touch the edges, so tiles join cleanly.
 */
function water(mask: number): Canvas {
  const c = new Canvas(W, H);
  const has = (side: number) => (mask & (1 << side)) !== 0;
  // Deep slate-blue water with light ripples, as in the reference coasts.
  const [deep, body, ripple, sparkle] = ["323353", "484a77", "4d65b4", "8fd3ff"];
  eachDiamondPixel(W, (x, y, { top, bottom }) => {
    const right = x >= W / 2;
    const fromTop = y - top;
    const fromBottom = bottom - y;
    const shore = (side: number, d: number) => (has(side) ? Infinity : d);
    const d = Math.min(shore(right ? 3 : 2, fromTop), shore(right ? 0 : 1, fromBottom));
    let color: Hex;
    // The grass tone at the edge, then a thin sandy rim, then the water.
    if (d === 0) color = NATURE.grass[1];
    else if (d === 1) color = NATURE.sand[1];
    else if (d === 2) color = NATURE.sand[0];
    else if (d === 1) color = RAMPS.sand[3];
    else if (d === 2) color = RAMPS.sand[2];
    else if (d === 3) color = deep;
    else {
      const n = noise("water", mask, x, y);
      color = n < 0.05 && x % 2 === 0 ? ripple : n < 0.06 ? sparkle : body;
    }
    c.set(x, y, color);
  });
  // A ripple line or two, well inside the tile.
  for (let i = 0; i < 2; i++) {
    const x = 10 + Math.floor(noise("ripple-x", mask, i) * 10);
    const y = 6 + Math.floor(noise("ripple-y", mask, i) * 4);
    for (let k = 0; k < 3; k++) if (c.get(x + k, y) === body) c.set(x + k, y, ripple);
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

/** A shaded ellipse lit from the upper left, with a darkest-tone outline. */
function blob(
  c: Canvas,
  cx: number,
  cy: number,
  rx: number,
  ry: number,
  ramp: readonly Hex[],
  seed: string,
) {
  const [outline, shadow, base, light, highlight] = ramp;
  const inside = (x: number, y: number) =>
    ((x + 0.5 - cx) / rx) ** 2 + ((y + 0.5 - cy) / ry) ** 2 <= 1;
  for (let y = Math.floor(cy - ry); y <= cy + ry; y++) {
    for (let x = Math.floor(cx - rx); x <= cx + rx; x++) {
      if (!inside(x, y)) continue;
      const edge = !inside(x - 1, y) || !inside(x + 1, y) || !inside(x, y - 1) || !inside(x, y + 1);
      const lit = -(x + 0.5 - cx) / rx - (y + 0.5 - cy) / ry + (noise(seed, x, y) - 0.5) * 0.5;
      let color =
        lit > 0.7 && highlight ? highlight : lit > 0.25 ? light! : lit > -0.45 ? base! : shadow!;
      if (edge) color = lit > 0.6 ? shadow! : outline!;
      c.set(x, y, color);
    }
  }
}

/**
 * A crown made of overlapping ellipses, shaded as one shape lit from the upper
 * left, with the outline only on its outer edge so the lobes do not read as
 * stacked pieces.
 */
function crown(
  c: Canvas,
  lobes: readonly (readonly [number, number, number, number])[],
  ramp: readonly Hex[],
  seed: string,
) {
  const [outline, shadow, base, light, highlight] = ramp;
  const inside = (x: number, y: number) =>
    lobes.some(([cx, cy, rx, ry]) => ((x + 0.5 - cx) / rx) ** 2 + ((y + 0.5 - cy) / ry) ** 2 <= 1);
  const x0 = Math.min(...lobes.map(([cx, , rx]) => cx - rx));
  const x1 = Math.max(...lobes.map(([cx, , rx]) => cx + rx));
  const y0 = Math.min(...lobes.map(([, cy, , ry]) => cy - ry));
  const y1 = Math.max(...lobes.map(([, cy, , ry]) => cy + ry));
  const mx = (x0 + x1) / 2;
  const my = (y0 + y1) / 2;
  for (let y = Math.floor(y0); y <= y1; y++) {
    for (let x = Math.floor(x0); x <= x1; x++) {
      if (!inside(x, y)) continue;
      const edge = !inside(x - 1, y) || !inside(x + 1, y) || !inside(x, y - 1) || !inside(x, y + 1);
      // Each lobe is lit on its own upper left, and the whole crown darkens to the lower right.
      const lobe = lobes.find(
        ([cx, cy, rx, ry]) => ((x + 0.5 - cx) / rx) ** 2 + ((y + 0.5 - cy) / ry) ** 2 <= 1,
      )!;
      const own = -(x + 0.5 - lobe[0]) / lobe[2] - (y + 0.5 - lobe[1]) / lobe[3];
      const whole = (-(x + 0.5 - mx) / (x1 - x0) - (y + 0.5 - my) / (y1 - y0)) * 2;
      const lit = own * 0.45 + whole * 0.75 + (noise(seed, x, y) - 0.5) * 0.5;
      let color =
        lit > 0.75 && highlight ? highlight : lit > 0.25 ? light! : lit > -0.4 ? base! : shadow!;
      if (edge) color = lit > 0.6 ? shadow! : outline!;
      c.set(x, y, color);
    }
  }
}

/** A small flat shadow on the ground under a plant, inside its tile. */
function groundShadow(c: Canvas, cx: number, groundY: number, rx: number) {
  for (let x = -rx; x < rx; x++) {
    const h = Math.abs(x + 0.5) < rx - 2 ? 1 : 0;
    for (let y = -h; y <= h; y++) c.set(cx + x, groundY + y, NATURE.grass[0]);
  }
}

function trunk(c: Canvas, cx: number, groundY: number, height: number, light: Hex, dark: Hex) {
  for (let y = groundY - height; y <= groundY; y++) {
    c.set(cx - 1, y, light);
    c.set(cx, y, dark);
  }
}

/** A round broadleaf tree: short trunk, one crown lit from the upper left. */
function roundTree(
  c: Canvas,
  cx: number,
  groundY: number,
  r: number,
  ramp: readonly Hex[],
  seed: string,
) {
  groundShadow(c, cx, groundY, r);
  trunk(c, cx, groundY, r + 1, COLORS.barkLight, COLORS.bark);
  blob(c, cx, groundY - r - 4, r + 1, r, ramp, seed);
  leaves(c, cx, groundY - r - 4, r + 1, r, ramp, seed);
}

/** Leaf clumps: a few lighter and darker pixels inside a crown, for texture without noise. */
function leaves(
  c: Canvas,
  cx: number,
  cy: number,
  rx: number,
  ry: number,
  ramp: readonly Hex[],
  seed: string,
) {
  const [, shadow, base, light] = ramp;
  for (let i = 0; i < Math.round(rx * ry * 0.35); i++) {
    const x = Math.round(cx - rx + 1 + noise(seed, "leaf-x", i) * (2 * rx - 2));
    const y = Math.round(cy - ry + 1 + noise(seed, "leaf-y", i) * (2 * ry - 2));
    const here = c.get(x, y);
    if (!here || here === ramp[0]) continue;
    // Clumps catch the light on the upper left and fall into shade lower right.
    const lit = x - cx + (y - cy) < 0;
    c.set(x, y, here === base ? (lit ? light! : shadow!) : base!);
  }
}

/** A slender poplar or birch: pale trunk, tall narrow crown. */
function poplar(
  c: Canvas,
  cx: number,
  groundY: number,
  rx: number,
  ry: number,
  ramp: readonly Hex[],
  seed: string,
) {
  groundShadow(c, cx, groundY, rx + 1);
  trunk(c, cx, groundY, 4, COLORS.birch, RAMPS.concrete[3]);
  blob(c, cx, groundY - ry - 3, rx, ry, ramp, seed);
  leaves(c, cx, groundY - ry - 3, rx, ry, ramp, seed);
}

/** A conifer: a stepped cone, light on the left, dark on the right. */
function cone(
  c: Canvas,
  cx: number,
  groundY: number,
  half: number,
  height: number,
  ramp: readonly Hex[],
) {
  const [outline, shadow, base, light] = ramp;
  groundShadow(c, cx, groundY, half);
  trunk(c, cx, groundY, 2, COLORS.barkLight, COLORS.bark);
  const top = groundY - 2 - height;
  for (let r = 0; r < height; r++) {
    // Three tiers: the width grows down each tier and steps back at the next.
    const tier = Math.floor((r * 3) / height);
    const within = (r * 3) / height - tier;
    const span = Math.max(1, Math.round(half * (0.45 + 0.2 * tier + 0.35 * within)));
    for (let x = -span; x < span; x++) {
      const edge = x === -span || x === span - 1;
      c.set(
        cx + x,
        top + r,
        edge ? outline! : x < -span / 3 ? light! : x < span / 3 ? base! : shadow!,
      );
    }
  }
}

/** Blossom ramps, outline first: pink ipê, jacaranda, yellow ipê. */
const BLOSSOMS: readonly (readonly Hex[])[] = [
  ["753c54", "a24b6f", "cf657f", "ed8099", "eaaded"],
  ["45293f", "6b3e75", "905ea9", "a884f3", "eaaded"],
  ["9e4539", "f79617", "f9c22b", "fbff86"],
];

function vegetation(kind: string, variant: number): Canvas {
  const c = new Canvas(W, 80);
  const cx = W / 2;
  const groundY = c.height - H / 2;
  const seed = `${kind}:${variant}`;
  switch (kind) {
    case "tree":
      // Round broadleaf; the third variant is a small group, for woods.
      if (variant < 2) roundTree(c, cx, groundY, 6 + variant, NATURE.leaf, seed);
      else {
        roundTree(c, cx + 6, groundY - 3, 5, NATURE.leaf, seed + "a");
        roundTree(c, cx - 6, groundY - 2, 5, NATURE.leaf, seed + "b");
        roundTree(c, cx, groundY + 2, 6, NATURE.leaf, seed + "c");
      }
      break;
    case "pine":
      if (variant < 2) cone(c, cx, groundY, 6 + variant, 20 + variant * 5, NATURE.pine);
      else {
        cone(c, cx + 6, groundY - 3, 5, 19, NATURE.pine);
        cone(c, cx - 6, groundY - 2, 5, 16, NATURE.pine);
        cone(c, cx, groundY + 2, 6, 23, NATURE.pine);
      }
      break;
    case "birch":
      // Slender poplars and birches in light yellow-green.
      if (variant < 2) poplar(c, cx, groundY, 4, 10 + variant * 2, NATURE.poplar, seed);
      else {
        poplar(c, cx - 5, groundY - 1, 4, 10, NATURE.poplar, seed + "a");
        poplar(c, cx + 5, groundY + 1, 4, 11, NATURE.poplar, seed + "b");
      }
      break;
    case "autumn":
      if (variant === 0) roundTree(c, cx, groundY, 6, NATURE.orange, seed);
      else if (variant === 1) roundTree(c, cx, groundY, 6, NATURE.red, seed);
      else poplar(c, cx, groundY, 4, 11, NATURE.orange, seed);
      break;
    case "blossom": {
      // A flowering tree (ipê, jacaranda, cherry): a wide, airy crown of
      // blossoms over a forked trunk, with a few leaves showing in the shade.
      const ramp = BLOSSOMS[variant]!;
      groundShadow(c, cx, groundY, 8);
      trunk(c, cx, groundY, 8, COLORS.barkLight, COLORS.bark);
      for (let t = 1; t <= 3; t++) {
        c.set(cx - 1 - t, groundY - 7 - t, COLORS.barkLight);
        c.set(cx + t, groundY - 7 - t, COLORS.bark);
      }
      crown(
        c,
        [
          [cx - 5, groundY - 13, 5, 4],
          [cx + 5, groundY - 13, 5, 4],
          [cx - 2, groundY - 18, 6, 4],
          [cx + 3, groundY - 19, 4, 3],
          [cx, groundY - 14, 6, 4],
        ],
        ramp,
        seed,
      );
      for (let i = 0; i < 6; i++) {
        const x = cx - 7 + Math.floor(noise(seed, "leaf-x", i) * 14);
        const y = groundY - 16 + Math.floor(noise(seed, "leaf-y", i) * 7);
        if (c.get(x, y) && x >= cx - 2) c.set(x, y, RAMPS.foliage[1]);
      }
      // Fallen petals around the trunk.
      for (let i = 0; i < 5; i++)
        c.set(
          cx - 6 + Math.floor(noise(seed, "petal-x", i) * 12),
          groundY - 1 + Math.floor(noise(seed, "petal-y", i) * 3),
          ramp[3]!,
        );
      break;
    }
    case "bush": {
      const r = 3 + variant;
      groundShadow(c, cx, groundY, r + 1);
      blob(c, cx, groundY - r + 1, r + 1, r, NATURE.leaf.slice(0, 4), seed);
      break;
    }
    case "flowers": {
      const colors = [COLORS.flowerPink, COLORS.flowerYellow, COLORS.flowerViolet];
      for (let i = 0; i < 7; i++) {
        const x = cx - 7 + Math.floor(noise(seed, "x", i) * 14);
        const y = groundY - 2 + Math.floor(noise(seed, "y", i) * 5);
        c.set(x, y + 1, RAMPS.foliage[0]);
        c.set(x, y, RAMPS.foliage[2]);
        c.set(x, y - 1, i % 3 === 0 ? COLORS.flowerWhite : colors[variant]!);
      }
      break;
    }
    case "weeds":
      for (let i = 0; i < 5; i++) {
        const x = cx - 6 + Math.floor(noise(seed, "x", i) * 12);
        const y = groundY - 1 + Math.floor(noise(seed, "y", i) * 4);
        const h = 2 + Math.floor(noise(seed, "h", i) * 3);
        for (let j = 0; j < h; j++)
          c.set(
            x + (j === h - 1 ? (i % 2 ? 1 : -1) : 0),
            y - j,
            j === 0 ? RAMPS.dry[1] : RAMPS.dry[2],
          );
      }
      break;
    case "dead-tree": {
      trunk(c, cx, groundY, 14, COLORS.deadWood, COLORS.deadWoodDark);
      const branches = [
        [-1, 10, -1],
        [0, 7, 1],
        [-1, 13, 1],
      ];
      branches.forEach(([offset, at, dir], i) => {
        const length = 3 + ((variant + i) % 3);
        for (let t = 1; t <= length; t++)
          c.set(
            cx + offset! + dir! * t,
            groundY - at! - Math.floor(t / 2),
            i % 2 ? COLORS.deadWoodDark : COLORS.deadWood,
          );
      });
      break;
    }
  }
  return c.cropTop(H);
}

const root = "assets";
// Dirt comes from a third-party tile (pnpm import-assets).
for (const kind of ["grass", "meadow", "forest", "sand", "field", "rocks", "pavement"] as const) {
  const files: Record<string, Canvas> = {};
  for (let v = 0; v < GROUND_VARIANT_COUNT; v++) files[`variant-${v}.png`] = ground(kind, v);
  writeFolder({
    dir: join(root, "ground", kind),
    manifest: { id: kind, kind: "ground", ...CREDITS },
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
  for (let mask = 0; mask < 16; mask++) files[`mask-${mask}.png`] = water(mask);
  writeFolder({
    dir: join(root, "water", "water"),
    manifest: { id: "water", kind: "water", ...CREDITS },
    files,
  });
}
// Trees and bushes come from OpenGFX (pnpm import-assets).
for (const kind of [
  "tree",
  "pine",
  "birch",
  "autumn",
  "bush",
  "blossom",
  "flowers",
  "weeds",
  "dead-tree",
  "fountain",
  "bench",
  "lamp",
]) {
  const files: Record<string, Canvas> = {};
  const props = ["fountain", "bench", "lamp"];
  for (let v = 0; v < DECORATION_VARIANT_COUNT; v++)
    files[`variant-${v}.png`] = props.includes(kind) ? prop(kind, v) : vegetation(kind, v);
  writeFolder({
    dir: join(root, "vegetation", kind),
    manifest: { id: kind, kind: "vegetation", ...CREDITS },
    files,
  });
}
console.log("✓ Drew ground, roads, water, vegetation and props");
