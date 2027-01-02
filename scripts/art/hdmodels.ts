// High-detail 1 × 1 buildings drawn with hd.ts in the look of the imported
// pak128 set: brick, render and siding walls, framed windows with glass and
// curtains, tiled roofs, shopfronts, balconies and small gardens. Each model is
// a shape with parameters (storeys, roof, wings, porches), not a recolour.
// Run: pnpm art (after models.ts) — writes assets/buildings/*-hd*-l*.
import { mkdirSync, rmSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { PNG } from "pngjs";
import { type Family, diamondTop } from "../../src/core/assets";
import { DOOR_TOP, OPENINGS } from "./openings";
import {
  type HdPart,
  type Paint,
  type RGB,
  type Surface,
  hbox,
  hcyl,
  hgable,
  hgableAt,
  hgambrel,
  hhip,
  hpyramid,
  hsphere,
  mix,
  mul,
  noise,
  PANE,
  renderHd,
  rgb,
} from "./hd";

const T = 16;
const STOREY = 7.5;

// Materials ---------------------------------------------------------------------

type Texture = "brick" | "render" | "siding" | "stone" | "concrete" | "timber" | "boards";

interface Wall {
  color: RGB;
  texture: Texture;
}

const WALLS = {
  redBrick: { color: rgb("9a4a36"), texture: "brick" },
  brownBrick: { color: rgb("7c4c3a"), texture: "brick" },
  yellowBrick: { color: rgb("c8a670"), texture: "brick" },
  cream: { color: rgb("e2d2ad"), texture: "render" },
  white: { color: rgb("e4e2da"), texture: "render" },
  grey: { color: rgb("b4b2aa"), texture: "render" },
  salmon: { color: rgb("d99a80"), texture: "render" },
  ochre: { color: rgb("d8b26a"), texture: "render" },
  sage: { color: rgb("aab894"), texture: "render" },
  blueGrey: { color: rgb("9fb0bd"), texture: "siding" },
  whiteSiding: { color: rgb("dcdcd4"), texture: "siding" },
  yellowSiding: { color: rgb("e0c98a"), texture: "siding" },
  stone: { color: rgb("a89c88"), texture: "stone" },
  concrete: { color: rgb("a6a6a2"), texture: "concrete" },
  darkConcrete: { color: rgb("6f7074"), texture: "concrete" },
  timber: { color: rgb("8a5e3c"), texture: "timber" },
  larch: { color: rgb("9a6a42"), texture: "boards" },
  charred: { color: rgb("44403c"), texture: "boards" },
} satisfies Record<string, Wall>;

const ROOFS = {
  terracotta: rgb("a8533a"),
  red: rgb("8e3a2e"),
  slate: rgb("4e535c"),
  brown: rgb("6b4a38"),
  green: rgb("5a7d64"),
  anthracite: rgb("3c3e44"),
};

const GLASS = rgb("3d4f63");
const GLASS_LIGHT = rgb("8fa8bc");
const FRAME = rgb("ecebe4");
const DARK_FRAME = rgb("3a3a3c");
const CURTAIN = rgb("d8ccb0");
const DOOR = rgb("5a3a28");
const GRAVEL = rgb("8a8884");
const LAWN = rgb("5e7f3e");
const PAVING = rgb("a3a19b");
const HEDGE = rgb("3f6a2c");
const LEAF = rgb("4c7a32");
const METAL = rgb("8d9196");

/** Wall texture: brick courses, render speckle, siding boards, stone blocks. */
function wallColor(w: Wall, s: Surface, seed: string): RGB {
  const { p } = s;
  const along = s.wall?.s ?? p[0] + p[1];
  const cell = (k: number) => noise(seed, Math.floor(along * k), Math.floor(p[2] * k));
  switch (w.texture) {
    case "brick": {
      const course = Math.floor(p[2] / 0.75);
      const joint = p[2] % 0.75 < 0.18 ? 0.86 : 1;
      const brick = noise(seed, course, Math.floor((along + (course % 2) * 0.75) / 1.5));
      return mul(w.color, joint * (0.9 + brick * 0.2) * (0.96 + cell(2) * 0.08));
    }
    case "siding":
      return mul(w.color, (p[2] % 1 < 0.22 ? 0.84 : 1) * (0.97 + cell(2) * 0.06));
    case "timber":
      return mul(w.color, (p[2] % 1.2 < 0.25 ? 0.75 : 1) * (0.9 + cell(1) * 0.2));
    case "boards": {
      // Vertical boards, each a slightly different tone, with dark joints.
      const board = Math.floor(along / 0.9);
      const joint = along % 0.9 < 0.2 ? 0.72 : 1;
      return mul(w.color, joint * (0.88 + noise(seed, "bd", board) * 0.24));
    }
    case "stone": {
      const row = Math.floor(p[2] / 1.5);
      const block = noise(seed, row, Math.floor((along + (row % 2)) / 2.5));
      return mul(w.color, (p[2] % 1.5 < 0.25 ? 0.82 : 1) * (0.88 + block * 0.24));
    }
    case "concrete":
      return mul(w.color, (p[2] % STOREY < 0.5 ? 0.9 : 1) * (0.95 + cell(2) * 0.1));
    default:
      return mul(w.color, 0.96 + cell(2) * 0.08);
  }
}

// Facades -----------------------------------------------------------------------

interface WindowRow {
  /** Window width and height, sill height above the floor, and spacing. */
  width: number;
  height: number;
  sill: number;
  period: number;
  frame?: RGB;
  shutters?: RGB;
  /** French windows with a small railing (balconettes). */
  railing?: boolean;
  /** Arched heads (old brick and stone). */
  arch?: boolean;
  /** Flower boxes under the ground-floor sills. */
  boxes?: boolean;
}

interface Facade {
  wall: Wall;
  seed: string;
  /** Box extent, to centre windows on each wall. */
  bounds: { u0: number; v0: number; u1: number; v1: number; z0: number; z1: number };
  storeys: number;
  storey: number;
  /** Bottom of the first windowed storey. */
  base?: number;
  windows: WindowRow;
  /** Ground floor: shop windows, a door, or windows like the rest. */
  ground?: "shop" | "door" | "windows" | "garage" | "none";
  /** Wall and position of the door, as a fraction along the wall. */
  door?: { side: "left" | "right"; at: number };
  /** Band between storeys (cornice lines). */
  bands?: RGB;
  /** Colour of the ground floor when it differs (shop plinth). */
  plinth?: Wall;
  shop?: RGB;
  lit?: number;
}

/** Index and position within the window slot a coordinate falls in, if any. */
function slotAt(s: number, s0: number, s1: number, width: number, period: number, margin = 1.5) {
  const len = s1 - s0;
  const n = Math.max(1, Math.floor((len - margin + (period - width)) / period));
  const start = s0 + (len - (n * period - (period - width))) / 2;
  const k = Math.floor((s - start) / period);
  if (k < 0 || k >= n) return null;
  const x = s - start - k * period;
  return x < width ? { k, x, n } : null;
}

function glassAt(seed: string, x: number, y: number, w: number, h: number, lit = 0.12): RGB {
  // One seed is one pane: the window of one room, lit as one at night.
  PANE.key = seed;
  // Reflection: lighter towards the upper left of each pane; some curtains.
  const r = noise(seed, "curtain");
  const reflect = Math.max(0, 1 - (x / w) * 0.8 - (1 - y / h) * 0.6);
  let c = mix(GLASS, GLASS_LIGHT, reflect * 0.4);
  if (r < 0.35 && x < w * 0.35) c = mix(CURTAIN, c, 0.25);
  if (noise(seed, "lit") < lit) c = mix(c, rgb("f2d48a"), 0.35);
  return mul(c, 0.82);
}

/** Glass `c` counted as pane `key` (a storey of a curtain wall, say) for the night lights. */
function inPane(c: RGB, key: string): RGB {
  PANE.key = key;
  return c;
}

/**
 * Trim of a wall material: the lintels, quoins and corner boards that frame
 * openings and corners (lighter stone on brick, white boards on siding).
 */
function trimOf(w: Wall): RGB {
  switch (w.texture) {
    case "brick":
      return mix(w.color, rgb("e4dccb"), 0.62);
    case "siding":
      return mix(w.color, FRAME, 0.7);
    case "stone":
      return mix(w.color, rgb("e8e0cc"), 0.45);
    case "timber":
    case "boards":
      return mul(w.color, 0.62);
    default:
      return mix(w.color, rgb("f4f0e6"), 0.5);
  }
}

const PLINTH = rgb("6e6a64");

/** A paint for a box that is a building storey stack. */
function facade(f: Facade): Paint {
  // A door must fit its storey (the proportion check holds the door itself
  // taller than the people: scripts/art/openings.ts).
  if (f.door && f.ground !== "windows" && f.ground !== "none") {
    const need =
      f.ground === "garage"
        ? OPENINGS.garage.height
        : f.ground === "shop"
          ? OPENINGS.shopDoor.height + OPENINGS.fascia.height
          : DOOR_TOP;
    if (f.storey < need)
      throw new Error(`${f.seed}: a storey of ${f.storey} units is too low for its door (${need})`);
  }
  const inner = facadeBase(f);
  const trim = trimOf(f.wall);
  return (s) => {
    const c = inner(s);
    if (!s.wall || s.wall.side === "back") return c;
    const z = s.p[2] - f.bounds.z0;
    const [s0, s1] =
      s.wall.side === "left" ? [f.bounds.u0, f.bounds.u1] : [f.bounds.v0, f.bounds.v1];
    const height = f.bounds.z1 - f.bounds.z0;
    // A darker foundation course, with a shadow line above it.
    const plain = c === WALL_MARK.last;
    if (f.ground !== "shop" && f.bounds.z0 <= 0.01 && plain) {
      if (z < 0.8) return mul(PLINTH, 0.92 + noise(f.seed, "pl", Math.floor(s.wall.s)) * 0.12);
      if (z < 1.05) return mul(c, 0.8);
    }
    // Shade under the eaves.
    if (z > height - 0.6 && height > 3) return mul(c, 0.78);
    // Quoins or corner boards at both ends of the wall.
    const edge = Math.min(s.wall.s - s0, s1 - s.wall.s);
    if (edge < 0.45 && edge >= 0 && height > 3 && plain) {
      if (f.wall.texture === "brick" || f.wall.texture === "stone")
        return Math.floor(z / 1.1) % 2 ? mul(trim, 0.94) : edge < 0.3 ? trim : c;
      return trim;
    }
    return c;
  };
}

/** The last plain wall colour facadeBase returned (so trim never covers windows). */
const WALL_MARK: { last: RGB | null } = { last: null };

function facadeBase(f: Facade): (s: Surface) => RGB {
  return (s) => {
    if (!s.wall || s.wall.side === "back") {
      if (s.n[2] > 0.9)
        return mul(
          GRAVEL,
          0.92 + noise(f.seed, Math.floor(s.p[0] * 2), Math.floor(s.p[1] * 2)) * 0.12,
        );
      return wallColor(f.wall, s, f.seed);
    }
    const { side } = s.wall;
    const sAlong = s.wall.s;
    const z = s.p[2] - f.bounds.z0;
    const [s0, s1] = side === "left" ? [f.bounds.u0, f.bounds.u1] : [f.bounds.v0, f.bounds.v1];
    const base = f.base ?? 0;
    const floor = Math.floor((z - base) / f.storey);
    const zf = z - base - floor * f.storey;
    const wallOf = (w: Wall) => (WALL_MARK.last = wallColor(w, s, f.seed));
    // Cornice bands between storeys.
    if (f.bands && zf < 0.5 && floor > 0 && floor <= f.storeys) return f.bands;
    // Ground floor.
    if (floor === 0 && f.ground && f.ground !== "windows") {
      const plinth = f.plinth ?? f.wall;
      if (f.ground === "shop") {
        const inset = 0.8;
        if (
          sAlong > s0 + inset &&
          sAlong < s1 - inset &&
          zf > 0.6 &&
          zf < f.storey - OPENINGS.fascia.height
        ) {
          const x = sAlong - s0 - inset;
          // Mullions every 2.5 units, a door on the door wall.
          if (f.door && f.door.side === side) {
            const d = s0 + (s1 - s0) * f.door.at;
            if (Math.abs(sAlong - d) < OPENINGS.shopDoor.halfWidth)
              return zf < OPENINGS.shopDoor.height ? mul(DOOR, 1.1) : DARK_FRAME;
          }
          if (x % 2.5 < 0.35) return DARK_FRAME;
          return glassAt(`${f.seed}${side}${Math.floor(x / 2.5)}`, x % 2.5, zf, 2.5, f.storey, 0.5);
        }
        // Awning band above the shop window.
        if (zf >= f.storey - OPENINGS.fascia.height && zf < f.storey - 0.3)
          return f.shop ?? rgb("7a2f2a");
        return wallOf(plinth);
      }
      if (f.ground === "garage" && f.door && f.door.side === side) {
        const d = s0 + (s1 - s0) * f.door.at;
        if (Math.abs(sAlong - d) < OPENINGS.garage.halfWidth && zf < OPENINGS.garage.height)
          return mul(rgb("d8d6ce"), zf % 0.8 < 0.15 ? 0.85 : 1);
      }
      if (f.door && f.door.side === side) {
        const d = s0 + (s1 - s0) * f.door.at;
        const { height, frame, halfWidth, frameWidth } = OPENINGS.door;
        if (Math.abs(sAlong - d) < halfWidth + frameWidth && zf < height + frame)
          return zf > height || Math.abs(sAlong - d) > halfWidth ? FRAME : DOOR;
      }
      if (f.ground === "none" || (f.ground === "garage" && f.door?.side === side))
        return wallOf(plinth);
      // "door", or a garage's other walls: windows like the floors above, laid
      // out either side of the door.
    }
    if (floor < 0 || floor >= f.storeys) return wallOf(f.wall);
    // On the door's wall the ground floor's windows keep clear of the door.
    const doorAt = f.door && f.door.side === side ? s0 + (s1 - s0) * f.door.at : null;
    const clear = f.ground === "garage" ? 2.6 : 1.2;
    const segs: [number, number][] =
      floor === 0 && doorAt !== null
        ? (
            [
              [s0, doorAt - clear],
              [doorAt + clear, s1],
            ] as [number, number][]
          ).filter(([a, b]) => b - a >= f.windows.width + 1)
        : [[s0, s1]];
    const slot = (at: number, a: number, b: number, width: number, period: number) => {
      const pad = (width - f.windows.width) / 2;
      for (const [p, q] of segs)
        if (at >= p - pad && at <= q + pad)
          return slotAt(at, p + a - s0, q + b - s1, width, period, segs.length > 1 ? 0.75 : 1.5);
      return null;
    };
    const w = slot(sAlong, s0, s1, f.windows.width, f.windows.period);
    if (w && zf > f.windows.sill && zf < f.windows.sill + f.windows.height)
      return windowPixel(f, side, floor, w, zf, s);
    // Lintel over each window, a little wider than it; a shadow under the sill.
    const top = f.windows.sill + f.windows.height;
    if (!f.windows.arch && zf >= top && zf < top + 0.55) {
      const wide = slot(sAlong, s0 - 0.35, s1 + 0.35, f.windows.width + 0.7, f.windows.period);
      if (wide) return mul(trimOf(f.wall), zf < top + 0.15 ? 0.82 : 1);
    }
    if (f.windows.boxes && floor === 0 && zf > f.windows.sill - 1.3 && zf <= f.windows.sill) {
      const box = slot(sAlong, s0 - 0.2, s1 + 0.2, f.windows.width + 0.4, f.windows.period);
      if (box) return bloom(`${f.seed}${side}`, sAlong, zf - f.windows.sill + 1.3);
    }
    if (w && zf > f.windows.sill - 0.85 && zf <= f.windows.sill - 0.5)
      return mul(wallColor(f.wall, s, f.seed), 0.72);
    // Shutters beside the windows.
    if (f.windows.shutters && zf > f.windows.sill && zf < f.windows.sill + f.windows.height) {
      const wider = slot(sAlong, s0 - 1, s1 + 1, f.windows.width + 2, f.windows.period);
      if (wider) return mul(f.windows.shutters, zf % 0.7 < 0.2 ? 0.8 : 1);
    }
    // Sills, a little wider than the window.
    if (zf > f.windows.sill - 0.5 && zf <= f.windows.sill) {
      const wide = slot(sAlong, s0 - 0.3, s1 + 0.3, f.windows.width + 0.6, f.windows.period);
      if (wide) return mul(FRAME, zf < f.windows.sill - 0.3 ? 0.78 : 0.95);
    }
    return wallOf(f.wall);
  };
}

function windowPixel(
  f: Facade,
  side: string,
  floor: number,
  w: { k: number; x: number; n: number },
  zf: number,
  s: Surface,
) {
  const { width, height, sill } = f.windows;
  const y = zf - sill;
  const frame = f.windows.frame ?? FRAME;
  if (
    f.windows.arch &&
    y > height - 1 &&
    Math.abs(w.x - width / 2) >
      (width / 2) * Math.sqrt(Math.max(0, 1 - ((y - (height - 1)) / 1) ** 2))
  )
    return wallColor(f.wall, s, f.seed);
  if (w.x < 0.5 || w.x > width - 0.5 || y < 0.5 || y > height - 0.5) return frame;
  // The pane sits back in the wall: the head of the opening shades its top.
  if (y > height - 1.1)
    return mul(glassAt(`${f.seed}${side}${floor}${w.k}`, w.x, y, width, height, f.lit), 0.62);
  if (width >= 3 && Math.abs(w.x - width / 2) < 0.25) return frame;
  if (height >= 4 && Math.abs(y - height * 0.62) < 0.25) return frame;
  if (f.windows.railing && y < 1.6)
    return y < 0.4 || w.x % 0.8 < 0.25
      ? DARK_FRAME
      : glassAt(`${f.seed}${side}${floor}${w.k}`, w.x, y, width, height, f.lit);
  return glassAt(`${f.seed}${side}${floor}${w.k}`, w.x, y, width, height, f.lit);
}

/** Roof paint: tile rows down the slope with a darker ridge and eaves. */
function roofPaint(color: RGB, seed: string, kind: "tiles" | "slate" | "metal" = "tiles"): Paint {
  return (s) => {
    const { p, n } = s;
    if (Math.abs(n[2]) < 0.05) return mul(color, 0.55); // the eaves' edge: a dark fascia line
    const row = kind === "metal" ? 0 : Math.floor(p[2] / (kind === "slate" ? 0.6 : 0.8));
    const seam =
      kind === "metal"
        ? (p[0] + p[1]) % 1.5 < 0.3
          ? 0.85
          : 1
        : p[2] % (kind === "slate" ? 0.6 : 0.8) < 0.2
          ? 0.8
          : 1;
    const tile = noise(seed, row, Math.floor((p[0] - p[1]) / 1.2 + row * 0.5));
    // Weathering in patches a few tiles across.
    const patch = noise(
      seed,
      "wx",
      Math.floor(p[0] / 3),
      Math.floor(p[1] / 3),
      Math.floor(p[2] / 2),
    );
    return mul(color, (seam === 1 ? 1 : 0.88) * seam * (0.86 + tile * 0.26) * (0.95 + patch * 0.1));
  };
}

const flat =
  (c: RGB, seed: string, vary = 0.1): Paint =>
  (s) =>
    mul(
      c,
      1 -
        vary / 2 +
        noise(seed, Math.floor(s.p[0] * 2), Math.floor(s.p[1] * 2), Math.floor(s.p[2] * 2)) * vary,
    );

const foliage =
  (seed: string): Paint =>
  (s) => {
    const k = noise(
      seed,
      Math.floor(s.p[0] * 1.5),
      Math.floor(s.p[1] * 1.5),
      Math.floor(s.p[2] * 1.5),
    );
    return mul(LEAF, 0.75 + k * 0.5 + s.n[2] * 0.1);
  };

const BLOOMS = [rgb("d8434a"), rgb("e8c04a"), rgb("f0eee6"), rgb("c86aa8"), rgb("e8803a")];

/** Leaves with flowers in them: a planter, a bed, a box under a window. */
function bloom(seed: string, a: number, b: number): RGB {
  const k = noise(seed, "bl", Math.floor(a * 1.6), Math.floor(b * 1.6));
  if (k < 0.34) return BLOOMS[Math.floor(noise(seed, "bc", Math.floor(a * 1.6)) * 5)]!;
  return mul(LEAF, 0.6 + k * 0.45);
}

// Lots --------------------------------------------------------------------------

function lawnLot(seed: string): HdPart {
  return {
    solid: hbox(0, 0, -1, T, T, 0),
    noShadow: true,
    paint: (s) => {
      const [u, v] = [s.p[0], s.p[1]];
      const k = noise(seed, "g", Math.floor(u * 2), Math.floor(v * 2));
      // Mown stripes, darker clumps and a few daisies.
      const stripe = Math.floor((u + v) / 2.2) % 2 ? 1.04 : 0.97;
      const clump = noise(seed, "c", Math.floor(u / 1.5), Math.floor(v / 1.5)) < 0.18 ? 0.86 : 1;
      if (noise(seed, "f", Math.floor(u * 2), Math.floor(v * 2)) < 0.015)
        return rgb(noise(seed, "fc", Math.floor(u * 2)) < 0.5 ? "e8e4d0" : "e0c850");
      const edge = u > T - 1 || v > T - 1 ? 0.92 : 1;
      return mul(LAWN, (0.88 + k * 0.2) * edge * stripe * clump);
    },
  };
}

/** A raised bed of flowers along a wall or path. */
function flowerBed(u0: number, v0: number, u1: number, v1: number, seed: string): HdPart[] {
  return [
    { solid: hbox(u0, v0, -1, u1, v1, 0.35), paint: () => rgb("5a4634") },
    {
      solid: hbox(u0 + 0.15, v0 + 0.15, 0.35, u1 - 0.15, v1 - 0.15, 0.9),
      paint: (s) => bloom(seed, s.p[0] + s.p[2], s.p[1] + s.p[2]),
    },
  ];
}

function pavedLot(seed: string, color = PAVING): HdPart {
  return {
    solid: hbox(0, 0, -1, T, T, 0),
    noShadow: true,
    paint: (s) => {
      const joint = s.p[0] % 2 < 0.2 || s.p[1] % 2 < 0.2 ? 0.86 : 1;
      return mul(
        color,
        joint * (0.95 + noise(seed, "p", Math.floor(s.p[0] * 2), Math.floor(s.p[1] * 2)) * 0.1),
      );
    },
  };
}

/** A path from the front of the lot to a door. */
function path(u0: number, v0: number, u1: number, v1: number, seed: string): HdPart {
  return {
    solid: hbox(u0, v0, -1, u1, v1, 0.05),
    noShadow: true,
    paint: flat(rgb("b8afa0"), seed, 0.12),
  };
}

const hedge = (
  u0: number,
  v0: number,
  u1: number,
  v1: number,
  h: number,
  seed: string,
): HdPart => ({
  solid: hbox(u0, v0, 0, u1, v1, h),
  paint: (s) =>
    mul(
      HEDGE,
      0.8 +
        noise(seed, Math.floor(s.p[0] * 1.5), Math.floor(s.p[1] * 1.5), Math.floor(s.p[2] * 1.5)) *
          0.4,
    ),
});

const bush = (u: number, v: number, r: number, seed: string): HdPart => ({
  solid: hsphere(u, v, r * 0.7, r, 0),
  paint: foliage(seed),
});

/** A small garden tree: trunk and a round crown. */
const tree = (u: number, v: number, h: number, r: number, seed: string): HdPart[] => [
  { solid: hcyl(u, v, 0.4, 0, h), paint: () => rgb("5a4030") },
  { solid: hsphere(u, v, h + r * 0.6, r), paint: foliage(seed) },
];

/** A slim garden conifer: a trunk and three stacked cones of dark needles. */
const conifer = (u: number, v: number, h: number, seed: string): HdPart[] => {
  const needles: Paint = (s) =>
    mul(
      rgb("2f5a2c"),
      0.75 +
        noise(seed, Math.floor(s.p[0] * 2), Math.floor(s.p[1] * 2), Math.floor(s.p[2] * 2)) * 0.45,
    );
  const parts: HdPart[] = [{ solid: hcyl(u, v, 0.3, 0, h * 0.3), paint: () => rgb("4a3628") }];
  for (let k = 0; k < 3; k++) {
    const r = 1.4 - k * 0.35;
    const z0 = h * (0.2 + k * 0.25);
    parts.push({ solid: hpyramid(u - r, v - r, u + r, v + r, z0, h * 0.42), paint: needles });
  }
  return parts;
};

// Building helpers --------------------------------------------------------------

interface Ctx {
  level: number;
  seed: string;
}

interface Model {
  name: string;
  family: Family;
  levels: number[];
  variants: string[];
  parts: (ctx: Ctx & { variant: string }) => HdPart[];
  /**
   * The side its front door faces when drawn unturned: 0 the right wall (+x), 1
   * the left wall (+y). Each view k turns the model so the front faces side k.
   */
  front?: (variant: string) => 0 | 1;
}

const chimney = (
  u: number,
  v: number,
  z0: number,
  h: number,
  wall: Wall,
  seed: string,
): HdPart[] => [
  { solid: hbox(u, v, z0, u + 1.4, v + 1.4, z0 + h), paint: (s) => wallColor(wall, s, seed) },
  {
    solid: hbox(u - 0.2, v - 0.2, z0 + h, u + 1.6, v + 1.6, z0 + h + 0.4),
    paint: () => rgb("5c5650"),
  },
];

const acUnit = (u: number, v: number, z: number): HdPart => ({
  solid: hbox(u, v, z, u + 1.8, v + 1.4, z + 1.1),
  paint: (s) => (s.n[2] > 0.9 ? mul(METAL, 1.1) : s.p[2] % 0.5 < 0.2 ? mul(METAL, 0.8) : METAL),
});

const parapet = (
  u0: number,
  v0: number,
  u1: number,
  v1: number,
  z: number,
  h: number,
  color: RGB,
): HdPart[] => [
  { solid: hbox(u0, v0, z, u1, v0 + 0.5, z + h), paint: () => color },
  { solid: hbox(u0, v1 - 0.5, z, u1, v1, z + h), paint: () => color },
  { solid: hbox(u0, v0, z, u0 + 0.5, v1, z + h), paint: () => color },
  { solid: hbox(u1 - 0.5, v0, z, u1, v1, z + h), paint: () => color },
];

const pick = <T>(seed: string, list: readonly T[]) => list[Math.floor(noise(seed) * list.length)]!;

// Models ------------------------------------------------------------------------

/** Detached house with a gable roof, porch, chimney and garden. */
const gableHouse: Model = {
  front: (v) => (v === "a" || v === "c" ? 1 : 0),
  name: "gablehouse",
  family: "residential",
  levels: [1, 2, 3],
  variants: ["a", "b", "c", "d"],
  parts: ({ level, seed, variant }) => {
    const wall = pick(`${seed}w`, [
      WALLS.cream,
      WALLS.white,
      WALLS.redBrick,
      WALLS.blueGrey,
      WALLS.yellowSiding,
      WALLS.salmon,
    ]);
    const roof = pick(`${seed}r`, [ROOFS.terracotta, ROOFS.slate, ROOFS.brown, ROOFS.red]);
    const axis = variant === "a" || variant === "c" ? "u" : "v";
    const storeys = level === 1 ? 1 : 2;
    const [u0, v0, u1, v1] = axis === "u" ? [3, 4, 13, 12] : [4, 3, 12, 13];
    const z1 = storeys * STOREY;
    const bounds = { u0, v0, u1, v1, z0: 0, z1 };
    const parts: HdPart[] = [
      lawnLot(seed),
      {
        solid: hbox(u0, v0, 0, u1, v1, z1),
        paint: facade({
          wall,
          seed,
          bounds,
          storeys,
          storey: STOREY,
          windows: {
            width: 2.2,
            height: 3.4,
            sill: 2,
            period: 4,
            shutters: variant === "c" ? rgb("40583e") : undefined,
          },
          ground: "door",
          door: { side: axis === "u" ? "left" : "right", at: 0.5 },
        }),
      },
      {
        solid: hgable(u0 - 0.6, v0 - 0.6, u1 + 0.6, v1 + 0.6, z1, level === 3 ? 6 : 5, axis),
        paint: roofPaint(roof, seed, roof === ROOFS.slate ? "slate" : "tiles"),
      },
      ...chimney(
        axis === "u" ? u0 + 2 : u0 + 4.5,
        axis === "u" ? v0 + 4.5 : v0 + 2,
        z1 + 1,
        4,
        WALLS.redBrick,
        seed,
      ),
    ];
    if (level === 3) {
      // Dormer on the lit slope.
      const [du, dv] = axis === "u" ? [7, v1 - 1.5] : [u1 - 1.5, 7];
      parts.push({
        solid: hbox(du - 1.5, dv - 1.5, z1 + 0.5, du + 1.5, dv + 1.5, z1 + 4),
        paint: facade({
          wall: WALLS.white,
          seed: seed + "d",
          bounds: {
            u0: du - 1.5,
            v0: dv - 1.5,
            u1: du + 1.5,
            v1: dv + 1.5,
            z0: z1 + 0.5,
            z1: z1 + 4,
          },
          storeys: 1,
          storey: 3.5,
          windows: { width: 1.8, height: 2.2, sill: 0.6, period: 3 },
        }),
      });
      parts.push({
        solid: hgable(
          du - 1.9,
          dv - 1.9,
          du + 1.9,
          dv + 1.9,
          z1 + 4,
          1.6,
          axis === "u" ? "v" : "u",
        ),
        paint: roofPaint(roof, seed),
      });
    }
    // Porch roof over the door, path and hedges.
    if (axis === "u") {
      parts.push({ solid: hbox(6.5, v1, 3.6, 9.5, v1 + 1.6, 4), paint: flat(roof, seed) });
      parts.push(path(7, v1, 9, T, seed));
    } else {
      parts.push({ solid: hbox(u1, 6.5, 3.6, u1 + 1.6, 9.5, 4), paint: flat(roof, seed) });
      parts.push(path(u1, 7, T, 9, seed));
    }
    parts.push(hedge(0.3, T - 1.3, axis === "u" ? 6 : T - 0.3, T - 0.3, 1.2, seed));
    parts.push(bush(axis === "u" ? 1.6 : 13.5, axis === "u" ? 2 : 1.8, 1.4, seed + "b"));
    if (variant === "b" || variant === "d")
      parts.push(...tree(1.8, axis === "u" ? 6 : 13, 4, 2.3, seed + "t"));
    return parts;
  },
};

/** Square villa with a hip roof and a bay. */
const villa: Model = {
  front: () => 1,
  name: "villa",
  family: "residential",
  levels: [1, 2, 3],
  variants: ["a", "b", "c"],
  parts: ({ level, seed, variant }) => {
    const wall = pick(`${seed}w`, [
      WALLS.white,
      WALLS.ochre,
      WALLS.sage,
      WALLS.yellowBrick,
      WALLS.grey,
    ]);
    const roof = pick(`${seed}r`, [ROOFS.slate, ROOFS.terracotta, ROOFS.anthracite, ROOFS.green]);
    const storeys = level >= 2 ? 2 : 1;
    const z1 = storeys * STOREY + 0.5;
    const b = { u0: 3, v0: 3, u1: 12.5, v1: 12.5, z0: 0, z1 };
    const parts: HdPart[] = [
      lawnLot(seed),
      {
        solid: hbox(b.u0, b.v0, 0, b.u1, b.v1, z1),
        paint: facade({
          wall,
          seed,
          bounds: b,
          storeys,
          storey: STOREY,
          windows: { width: 2, height: 3.8, sill: 1.6, period: 3.6, railing: level === 3 },
          ground: "door",
          door: { side: "left", at: 0.35 },
          bands: mul(wall.color, 1.08),
        }),
      },
      {
        solid: hhip(b.u0 - 0.7, b.v0 - 0.7, b.u1 + 0.7, b.v1 + 0.7, z1, level === 3 ? 5.5 : 4.2),
        paint: roofPaint(roof, seed, "slate"),
      },
      ...chimney(5, 5, z1 + 1, 4, wall, seed),
    ];
    // A bay window on the right wall.
    if (variant !== "c") {
      const bz = storeys * STOREY;
      parts.push({
        solid: hbox(b.u1, 5.5, 0, b.u1 + 1.6, 9.5, bz),
        paint: facade({
          wall,
          seed: seed + "bay",
          bounds: { u0: b.u1, v0: 5.5, u1: b.u1 + 1.6, v1: 9.5, z0: 0, z1: bz },
          storeys,
          storey: STOREY,
          windows: { width: 2.6, height: 3.8, sill: 1.6, period: 3.2 },
        }),
      });
      parts.push({
        solid: hhip(b.u1 - 0.2, 5.2, b.u1 + 1.9, 9.8, bz, 1.4),
        paint: roofPaint(roof, seed),
      });
    }
    // Entrance canopy with columns.
    const cz = OPENINGS.canopy.clearance;
    parts.push({
      solid: hbox(4.6, b.v1, cz, 8.4, b.v1 + 2, cz + 0.5),
      paint: () => mul(FRAME, 0.95),
    });
    parts.push({ solid: hcyl(4.9, b.v1 + 1.7, 0.25, 0, cz), paint: () => FRAME });
    parts.push({ solid: hcyl(8.1, b.v1 + 1.7, 0.25, 0, cz), paint: () => FRAME });
    parts.push(path(5.5, b.v1, 7.5, T, seed));
    parts.push(hedge(0.3, 0.3, 0.3 + 1.2, T - 0.3, 1.3, seed + "h"));
    parts.push(
      ...(variant === "b" ? tree(14.2, 2.5, 4.5, 2, seed + "t") : [bush(14, 2.2, 1.3, seed + "b")]),
    );
    return parts;
  },
};

/** L-shaped bungalow with a garage wing. */
const bungalow: Model = {
  front: () => 1,
  name: "bungalow",
  family: "residential",
  levels: [1, 2],
  variants: ["a", "b", "c"],
  parts: ({ level, seed, variant }) => {
    const wall = pick(`${seed}w`, [
      WALLS.whiteSiding,
      WALLS.cream,
      WALLS.brownBrick,
      WALLS.yellowBrick,
      WALLS.blueGrey,
    ]);
    const roof = pick(`${seed}r`, [ROOFS.brown, ROOFS.anthracite, ROOFS.terracotta]);
    const h = STOREY - 0.5 + (level - 1) * 1.5;
    const main = { u0: 2.5, v0: 2.5, u1: 13.5, v1: 8.5, z0: 0, z1: h };
    const wing = { u0: 8, v0: 8.5, u1: 13.5, v1: 13.5, z0: 0, z1: h - 1 };
    const win = { width: 2.6, height: 2.8, sill: 1.8, period: 4.2 };
    return [
      lawnLot(seed),
      {
        solid: hbox(main.u0, main.v0, 0, main.u1, main.v1, h),
        paint: facade({
          wall,
          seed,
          bounds: main,
          storeys: 1,
          storey: h,
          windows: win,
          ground: "windows",
        }),
      },
      {
        solid: hgable(main.u0 - 0.6, main.v0 - 0.6, main.u1 + 0.6, main.v1 + 0.6, h, 3, "u"),
        paint: roofPaint(roof, seed),
      },
      {
        solid: hbox(wing.u0, wing.v0, 0, wing.u1, wing.v1, h - 1),
        paint: facade({
          wall,
          seed: seed + "g",
          bounds: wing,
          storeys: 1,
          storey: h - 1,
          windows: win,
          ground: variant === "c" ? "door" : "garage",
          door: { side: "left", at: 0.5 },
        }),
      },
      {
        solid: hgable(wing.u0 - 0.5, wing.v0, wing.u1 + 0.5, wing.v1 + 0.6, h - 1, 2.6, "v"),
        paint: roofPaint(roof, seed),
      },
      {
        solid: hbox(9, wing.v1, -1, 12.5, T, 0.05),
        noShadow: true,
        paint: flat(rgb("8e8c86"), seed),
      },
      ...(variant === "b"
        ? tree(4, 12, 4, 2.4, seed + "t")
        : [bush(3.5, 11.5, 1.6, seed + "b"), bush(5.6, 13.6, 1.1, seed + "c")]),
      hedge(0.3, T - 1.2, 7.5, T - 0.3, 1, seed),
    ];
  },
};

/** Narrow townhouse with a mansard roof and dormers. */
const townhouse: Model = {
  front: () => 1,
  name: "townhouse",
  family: "brick",
  levels: [1, 2, 3],
  variants: ["a", "b", "c"],
  parts: ({ level, seed, variant }) => {
    const wall = pick(`${seed}w`, [
      WALLS.redBrick,
      WALLS.brownBrick,
      WALLS.cream,
      WALLS.salmon,
      WALLS.stone,
      WALLS.ochre,
    ]);
    const storeys = level + 1;
    const z1 = storeys * STOREY + 0.5;
    const b = { u0: 2, v0: 2, u1: 14, v1: 14, z0: 0, z1 };
    const shop = variant !== "c";
    const parts: HdPart[] = [
      pavedLot(seed),
      {
        solid: hbox(b.u0, b.v0, 0, b.u1, b.v1, z1),
        paint: facade({
          wall,
          seed,
          bounds: b,
          storeys,
          storey: STOREY,
          windows: {
            width: 2,
            height: 4,
            sill: 1.6,
            period: 3.4,
            arch: wall.texture !== "render",
            railing: variant === "b",
          },
          ground: shop ? "shop" : "door",
          door: { side: "left", at: 0.3 },
          bands: mul(wall.color, wall.texture === "render" ? 1.1 : 1.25),
          plinth: shop ? WALLS.darkConcrete : undefined,
          shop: pick(`${seed}s`, [rgb("7a2f2a"), rgb("2f5a3a"), rgb("2f3f6a"), rgb("8a6a2a")]),
          lit: 0.15,
        }),
      },
      // Cornice and a mansard roof.
      {
        solid: hbox(b.u0 - 0.4, b.v0 - 0.4, z1 - 0.6, b.u1 + 0.4, b.v1 + 0.4, z1),
        paint: () => mul(FRAME, 0.9),
      },
      {
        solid: hhip(b.u0 + 0.4, b.v0 + 0.4, b.u1 - 0.4, b.v1 - 0.4, z1, variant === "a" ? 5 : 3.5),
        paint: roofPaint(variant === "a" ? ROOFS.slate : ROOFS.anthracite, seed, "slate"),
      },
    ];
    for (const [u, v] of [
      [5, b.v1 - 1.4],
      [9.5, b.v1 - 1.4],
      [b.u1 - 1.4, 6],
      [b.u1 - 1.4, 10.5],
    ] as const) {
      const box = { u0: u - 1.1, v0: v - 1.1, u1: u + 1.1, v1: v + 1.1, z0: z1, z1: z1 + 2.8 };
      parts.push({
        solid: hbox(box.u0, box.v0, box.z0, box.u1, box.v1, box.z1),
        paint: facade({
          wall: WALLS.white,
          seed: `${seed}${u}${v}`,
          bounds: box,
          storeys: 1,
          storey: 2.8,
          windows: { width: 1.4, height: 1.8, sill: 0.5, period: 2.2 },
        }),
      });
      parts.push({
        solid: hhip(box.u0 - 0.2, box.v0 - 0.2, box.u1 + 0.2, box.v1 + 0.2, box.z1, 1),
        paint: roofPaint(ROOFS.slate, seed),
      });
    }
    parts.push(...chimney(4, 4, z1 + 1, 4, wall, seed));
    if (shop)
      parts.push({
        solid: hbox(
          b.u0,
          b.v1,
          OPENINGS.awning.clearance,
          b.u1,
          b.v1 + 1.4,
          OPENINGS.awning.clearance + 0.5,
        ),
        paint: flat(rgb("6a2a26"), seed),
      });
    return parts;
  },
};

/** Corner tenement: four to six storeys of render or brick with balconies. */
const tenement: Model = {
  name: "tenement",
  family: "brick",
  levels: [2, 3],
  variants: ["a", "b", "c"],
  parts: ({ level, seed, variant }) => {
    const wall = pick(`${seed}w`, [
      WALLS.cream,
      WALLS.ochre,
      WALLS.white,
      WALLS.yellowBrick,
      WALLS.redBrick,
      WALLS.sage,
    ]);
    const storeys = level === 2 ? 4 : 6;
    const z1 = storeys * STOREY + 0.5;
    const b = { u0: 1.5, v0: 1.5, u1: 14.5, v1: 14.5, z0: 0, z1 };
    const parts: HdPart[] = [
      pavedLot(seed),
      {
        solid: hbox(b.u0, b.v0, 0, b.u1, b.v1, z1),
        paint: facade({
          wall,
          seed,
          bounds: b,
          storeys,
          storey: STOREY,
          windows: {
            width: 2,
            height: 4.2,
            sill: 1.5,
            period: 3.3,
            shutters: variant === "c" ? rgb("5a6e4a") : undefined,
          },
          ground: "shop",
          door: { side: "right", at: 0.7 },
          bands: mul(wall.color, 0.88),
          plinth: WALLS.stone,
          shop: pick(`${seed}s`, [rgb("2f5a3a"), rgb("7a2f2a"), rgb("38406a")]),
        }),
      },
      ...parapet(b.u0, b.v0, b.u1, b.v1, z1, 1, mul(wall.color, 0.85)),
      acUnit(4, 4, z1),
      { solid: hbox(9, 8, z1, 12, 12, z1 + 2.6), paint: flat(mul(wall.color, 0.8), seed) },
    ];
    // Balconies on the left wall.
    if (variant !== "b")
      for (let f = 1; f < storeys; f++)
        for (const u of [4.2, 10.8]) {
          const z = f * STOREY;
          parts.push({
            solid: hbox(u - 1.6, b.v1, z, u + 1.6, b.v1 + 1.4, z + 0.5),
            paint: () => mul(FRAME, 0.85),
          });
          parts.push({
            solid: hbox(u - 1.6, b.v1 + 1.2, z + 0.5, u + 1.6, b.v1 + 1.4, z + 1.8),
            paint: (s) => ((s.p[0] * 2) % 1 < 0.4 ? DARK_FRAME : mul(DARK_FRAME, 1.4)),
          });
        }
    return parts;
  },
};

/** Small office: ribbon windows, a glass ground floor and roof plant. */
const office: Model = {
  name: "office",
  family: "modern",
  levels: [1, 2, 3],
  variants: ["a", "b", "c"],
  parts: ({ level, seed, variant }) => {
    const storeys = level === 1 ? 3 : level === 2 ? 5 : 8;
    const z1 = storeys * STOREY;
    const wall = pick(`${seed}w`, [
      WALLS.white,
      WALLS.concrete,
      WALLS.grey,
      WALLS.darkConcrete,
      WALLS.cream,
    ]);
    const b = { u0: 1.5, v0: 1.5, u1: 14.5, v1: 14.5, z0: 0, z1 };
    const ribbon: Paint = (s) => {
      if (!s.wall || s.wall.side === "back")
        return s.n[2] > 0.9 ? flat(GRAVEL, seed)(s) : wallColor(wall, s, seed);
      const zf = s.p[2] % STOREY;
      const floor = Math.floor(s.p[2] / STOREY);
      if (floor === 0) {
        if (zf > 0.5 && zf < STOREY - 1.2)
          return s.wall.s % 3 < 0.3
            ? DARK_FRAME
            : glassAt(seed + Math.floor(s.wall.s / 3), s.wall.s % 3, zf, 3, STOREY, 0.6);
        return wallColor(wall, s, seed);
      }
      if (variant === "c") {
        // Punched square windows on a grid.
        const w = slotAt(
          s.wall.s,
          s.wall.side === "left" ? b.u0 : b.v0,
          s.wall.side === "left" ? b.u1 : b.v1,
          2.2,
          3,
        );
        if (w && zf > 2 && zf < 5.6)
          return w.x < 0.4 || w.x > 1.8
            ? DARK_FRAME
            : glassAt(`${seed}${floor}${w.k}${s.wall.side}`, w.x, zf - 2, 2.2, 3.6, 0.15);
        return wallColor(wall, s, seed);
      }
      if (zf > 2.2 && zf < 6) {
        const pane = 2;
        if (s.wall.s % pane < 0.25) return variant === "b" ? mul(wall.color, 0.95) : DARK_FRAME;
        return glassAt(
          `${seed}${floor}${Math.floor(s.wall.s / pane)}${s.wall.side}`,
          s.wall.s % pane,
          zf - 2.2,
          pane,
          3.8,
          0.12,
        );
      }
      return wallColor(wall, s, seed);
    };
    const parts: HdPart[] = [
      pavedLot(seed, rgb("9a9892")),
      { solid: hbox(b.u0, b.v0, 0, b.u1, b.v1, z1), paint: ribbon },
      ...parapet(b.u0, b.v0, b.u1, b.v1, z1, 0.8, mul(wall.color, 0.9)),
      acUnit(3, 3, z1),
      acUnit(3, 6, z1),
      { solid: hbox(8, 8, z1, 12.5, 12.5, z1 + 3), paint: flat(mul(METAL, 0.9), seed) },
      // Entrance canopy.
      {
        solid: hbox(
          5,
          b.v1,
          OPENINGS.canopy.clearance,
          11,
          b.v1 + 1.8,
          OPENINGS.canopy.clearance + 0.5,
        ),
        paint: flat(DARK_FRAME, seed),
      },
    ];
    if (level === 3) parts.push({ solid: hcyl(10, 10, 0.2, z1 + 3, z1 + 9), paint: () => METAL });
    return parts;
  },
};

/** Slim glass tower with a stepped crown, for small downtown lots. */
const glassTower: Model = {
  name: "glasstower",
  family: "modern",
  levels: [2, 3],
  variants: ["a", "b"],
  parts: ({ level, seed, variant }) => {
    const storeys = level === 2 ? 9 : 14;
    const z1 = storeys * STOREY;
    const tint = pick(`${seed}g`, [rgb("3d5a78"), rgb("4a6a6a"), rgb("2f3e56"), rgb("5a6a7a")]);
    const frame = variant === "a" ? rgb("d0d4d6") : rgb("2c2e32");
    const curtain =
      (u0: number, v0: number, u1: number, v1: number): Paint =>
      (s) => {
        if (!s.wall || s.wall.side === "back") return s.n[2] > 0.9 ? flat(GRAVEL, seed)(s) : frame;
        const zf = s.p[2] % STOREY;
        const along = s.wall.s;
        const [s0, s1] = s.wall.side === "left" ? [u0, u1] : [v0, v1];
        if (along - s0 < 0.6 || s1 - along < 0.6) return frame;
        if (zf < 0.6) return mul(frame, 0.9);
        if ((along - s0) % 2 < 0.3) return frame;
        PANE.key = `${u0}:${Math.floor((along - s0) / 2)}:${Math.floor(s.p[2] / STOREY)}`;
        // Sky reflected higher up, darker low.
        const h = s.p[2] / z1;
        const c = mix(tint, rgb("a8c0d4"), 0.15 + h * 0.4 - ((along - s0) / (s1 - s0)) * 0.15);
        return noise(seed, Math.floor(along / 2), Math.floor(s.p[2] / STOREY), s.wall.side) < 0.08
          ? mix(c, rgb("f2d48a"), 0.3)
          : c;
      };
    const parts: HdPart[] = [
      pavedLot(seed, rgb("a8a69e")),
      { solid: hbox(2, 2, 0, 14, 14, STOREY), paint: curtain(2, 2, 14, 14) },
      { solid: hbox(3, 3, STOREY, 13, 13, z1), paint: curtain(3, 3, 13, 13) },
      {
        solid: hbox(4.5, 4.5, z1, 11.5, 11.5, z1 + STOREY * 1.5),
        paint: curtain(4.5, 4.5, 11.5, 11.5),
      },
      ...parapet(3, 3, 13, 13, z1, 0.6, frame),
      { solid: hcyl(8, 8, 0.25, z1 + STOREY * 1.5, z1 + STOREY * 1.5 + 8), paint: () => METAL },
    ];
    if (variant === "b")
      parts.push({
        solid: hpyramid(4.5, 4.5, 11.5, 11.5, z1 + STOREY * 1.5, 4),
        paint: flat(mul(tint, 0.8), seed),
      });
    return parts;
  },
};

/** Modern house: white cubes, a timber box and large glazing. */
const modernHouse: Model = {
  name: "cubehouse",
  family: "modern",
  levels: [1, 2],
  variants: ["a", "b"],
  parts: ({ level, seed, variant }) => {
    const glassWall: Paint = (s) => {
      if (!s.wall) return s.n[2] > 0.9 ? flat(GRAVEL, seed)(s) : WALLS.white.color;
      const zf = s.p[2] % STOREY;
      if (zf > 0.6 && zf < STOREY - 1 && s.wall.s % 3.5 > 0.3)
        return inPane(
          glassAt(seed + Math.floor(s.wall.s / 3.5), s.wall.s % 3.5, zf, 3.5, STOREY, 0.2),
          `${seed}${Math.floor(s.wall.s / 3.5)}f${Math.floor(s.p[2] / STOREY)}`,
        );
      return wallColor(WALLS.white, s, seed);
    };
    const parts: HdPart[] = [
      lawnLot(seed),
      { solid: hbox(2.5, 2.5, 0, 13, 9, STOREY), paint: glassWall },
      ...parapet(2.5, 2.5, 13, 9, STOREY, 0.5, WALLS.white.color),
      {
        solid: hbox(2.5, 9, 0, 8, 13.5, STOREY + 0.5),
        paint: (s) => wallColor(WALLS.timber, s, seed),
      },
      { solid: hbox(10, 11, -1, 14.5, 14.5, 0.2), noShadow: true, paint: () => rgb("6aa6c4") },
      bush(12, 2, 1.2, seed),
    ];
    if (level === 2)
      parts.push({
        solid: hbox(variant === "a" ? 6 : 3, 3, STOREY, 13, 8.5, 2 * STOREY),
        paint: (s) =>
          s.wall && s.p[2] % STOREY > 1 && s.p[2] % STOREY < 5.5 && s.wall.s % 3 > 0.4
            ? glassAt(
                seed + "u" + Math.floor(s.wall.s / 3),
                s.wall.s % 3,
                s.p[2] % STOREY,
                3,
                STOREY,
              )
            : s.n[2] > 0.9
              ? GRAVEL
              : wallColor(WALLS.darkConcrete, s, seed),
      });
    return parts;
  },
};

/** Corner café or kiosk: one storey, awning, outdoor tables. */
const cafe: Model = {
  front: () => 1,
  name: "cafe",
  family: "modern",
  levels: [1],
  variants: ["a", "b", "c"],
  parts: ({ seed }) => {
    const wall = pick(`${seed}w`, [WALLS.white, WALLS.cream, WALLS.redBrick]);
    const awning = pick(`${seed}a`, [rgb("2f6a4a"), rgb("a23a2e"), rgb("2f4a7a"), rgb("c88a2a")]);
    const b = { u0: 2, v0: 2, u1: 11, v1: 11, z0: 0, z1: STOREY + 0.8 };
    const parts: HdPart[] = [
      pavedLot(seed, rgb("b4aa98")),
      {
        solid: hbox(b.u0, b.v0, 0, b.u1, b.v1, b.z1),
        paint: facade({
          wall,
          seed,
          bounds: b,
          storeys: 1,
          storey: STOREY,
          windows: { width: 2, height: 3, sill: 1.5, period: 3 },
          ground: "shop",
          door: { side: "left", at: 0.5 },
          shop: awning,
        }),
      },
      ...parapet(b.u0, b.v0, b.u1, b.v1, b.z1, 0.7, mul(wall.color, 0.85)),
      acUnit(4, 4, b.z1),
      // Striped awnings over both street sides.
      {
        solid: hbox(
          b.u0,
          b.v1,
          OPENINGS.awning.clearance,
          b.u1,
          b.v1 + 2.2,
          OPENINGS.awning.clearance + 0.6,
        ),
        paint: (s) => (Math.floor(s.p[0]) % 2 ? awning : rgb("ece8dc")),
      },
      {
        solid: hbox(
          b.u1,
          b.v0,
          OPENINGS.awning.clearance,
          b.u1 + 2.2,
          b.v1,
          OPENINGS.awning.clearance + 0.6,
        ),
        paint: (s) => (Math.floor(s.p[1]) % 2 ? awning : rgb("ece8dc")),
      },
    ];
    for (const [u, v] of [
      [13.5, 4],
      [13.5, 8],
      [5, 13.8],
      [9, 13.8],
    ] as const) {
      parts.push({ solid: hcyl(u, v, 0.9, 1.6, 1.9), paint: () => rgb("e8e4da") });
      parts.push({ solid: hcyl(u, v, 0.15, 0, 1.6), paint: () => DARK_FRAME });
    }
    return parts;
  },
};

/** Workshop: brick hall with a sawtooth or gable roof and a roller door. */
const workshop: Model = {
  name: "workshop",
  family: "industrial",
  levels: [1, 2, 3],
  // a sawtooth, b gable, c flat roof with a parapet, d raised monitor roof.
  variants: ["a", "b", "c", "d"],
  parts: ({ level, seed, variant }) => {
    const wall = pick(`${seed}w`, [
      WALLS.redBrick,
      WALLS.brownBrick,
      WALLS.concrete,
      WALLS.yellowBrick,
    ]);
    const h = 6 + level * 1.5;
    const b = { u0: 1.5, v0: 2, u1: 14.5, v1: 12, z0: 0, z1: h };
    const parts: HdPart[] = [
      pavedLot(seed, rgb("8c8a84")),
      {
        solid: hbox(b.u0, b.v0, 0, b.u1, b.v1, h),
        paint: facade({
          wall,
          seed,
          bounds: b,
          storeys: 1,
          storey: h,
          windows: { width: 3, height: 2.4, sill: h - 3.4, period: 4, frame: DARK_FRAME },
          ground: "windows",
          lit: 0.05,
        }),
      },
      // Roller door on the left wall.
      {
        solid: hbox(4, b.v1, 0, 9, b.v1 + 0.2, 5),
        paint: (s) => mul(rgb("9aa0a4"), s.p[2] % 0.6 < 0.15 ? 0.82 : 1),
      },
    ];
    if (variant === "a") {
      for (let u = b.u0; u < b.u1 - 0.1; u += 13 / 4)
        parts.push({
          solid: hgable(u, b.v0, u + 13 / 4, b.v1, h, 2.4, "v"),
          paint: roofPaint(rgb("7c8288"), seed, "metal"),
        });
    } else if (variant === "b")
      parts.push({
        solid: hgable(b.u0 - 0.4, b.v0 - 0.4, b.u1 + 0.4, b.v1 + 0.4, h, 3, "u"),
        paint: roofPaint(rgb("6c7278"), seed, "metal"),
      });
    else if (variant === "c") {
      // Flat roof behind a parapet, with a vent box and a loading canopy.
      parts.push(
        { solid: hbox(b.u0, b.v0, h, b.u1, b.v1, h + 0.1), paint: flat(rgb("6e6c68"), seed) },
        {
          solid: hbox(b.u0, b.v0, h, b.u1, b.v0 + 0.5, h + 0.9),
          paint: (s) => wallColor(wall, s, seed),
        },
        {
          solid: hbox(b.u0, b.v1 - 0.5, h, b.u1, b.v1, h + 0.9),
          paint: (s) => wallColor(wall, s, seed),
        },
        {
          solid: hbox(b.u0, b.v0, h, b.u0 + 0.5, b.v1, h + 0.9),
          paint: (s) => wallColor(wall, s, seed),
        },
        {
          solid: hbox(b.u1 - 0.5, b.v0, h, b.u1, b.v1, h + 0.9),
          paint: (s) => wallColor(wall, s, seed),
        },
        { solid: hbox(4, 5, h, 7, 8, h + 2.2), paint: flat(rgb("9aa0a4"), seed) },
        { solid: hbox(3.5, b.v1, 5.4, 9.5, b.v1 + 1.8, 5.8), paint: flat(rgb("4a5058"), seed) },
      );
    } else {
      // Low gable with a raised monitor along the ridge, glazed at the sides.
      parts.push(
        {
          solid: hgable(b.u0 - 0.4, b.v0 - 0.4, b.u1 + 0.4, b.v1 + 0.4, h, 2, "u"),
          paint: roofPaint(rgb("7a6a5c"), seed, "metal"),
        },
        {
          solid: hbox(b.u0 + 1, 5.5, h + 1, b.u1 - 1, 8.5, h + 3),
          paint: (s) =>
            Math.abs(s.n[2]) > 0.9
              ? rgb("6c6258")
              : s.p[2] > h + 1.5 && s.p[2] < h + 2.6
                ? rgb("5a7890")
                : rgb("7a6a5c"),
        },
        {
          solid: hgable(b.u0 + 0.6, 5.1, b.u1 - 0.6, 8.9, h + 3, 1, "u"),
          paint: roofPaint(rgb("7a6a5c"), seed, "metal"),
        },
      );
    }
    if (variant !== "c")
      parts.push(...chimney(12, 3.5, 0, h + 6 + level * 2, WALLS.redBrick, seed));
    parts.push({
      solid: hbox(10.5, 12.6, 0, 14.5, 15, 2.4),
      paint: (s) => mul(rgb("4a6a8a"), 0.9 + noise(seed, Math.floor(s.p[2])) * 0.2),
    });
    return parts;
  },
};

/** Water tower or storage tanks on a yard. */
const tanks: Model = {
  name: "tankyard",
  family: "industrial",
  levels: [1, 2, 3],
  variants: ["tower", "tanks"],
  parts: ({ level, seed, variant }) => {
    const parts: HdPart[] = [pavedLot(seed, rgb("8c8a84"))];
    const steel = pick(`${seed}c`, [rgb("c8c8c4"), rgb("b8c4cc"), rgb("c4b8a0")]);
    const tank: Paint = (s) =>
      mul(
        steel,
        (s.p[2] % 2 < 0.2 ? 0.85 : 1) * (0.95 + noise(seed, Math.floor(s.p[2] * 2)) * 0.1),
      );
    if (variant === "tower") {
      const legs = 8 + level * 3;
      for (const [u, v] of [
        [5, 5],
        [11, 5],
        [5, 11],
        [11, 11],
      ] as const)
        parts.push({ solid: hcyl(u, v, 0.4, 0, legs), paint: () => mul(METAL, 0.8) });
      parts.push({
        solid: hbox(4.8, 4.8, legs * 0.5, 11.2, 11.2, legs * 0.5 + 0.3),
        paint: () => mul(METAL, 0.7),
      });
      parts.push({ solid: hcyl(8, 8, 4.6, legs, legs + 6), paint: tank });
      parts.push({ solid: hsphere(8, 8, legs + 6, 4.6, legs + 6), paint: tank });
    } else {
      const h = 6 + level * 3;
      parts.push({ solid: hcyl(5.5, 9.5, 3.6, 0, h), paint: tank });
      parts.push({ solid: hsphere(5.5, 9.5, h - 1.5, 3.8, h), paint: tank });
      parts.push({ solid: hcyl(10.8, 5, 3.2, 0, h - 2), paint: tank });
      parts.push({ solid: hsphere(10.8, 5, h - 3.2, 3.3, h - 2), paint: tank });
      parts.push({
        solid: hbox(5.5, 4.5, h - 3, 10.8, 5.2, h - 2.5),
        paint: () => mul(METAL, 0.7),
      });
    }
    parts.push({
      solid: hbox(12, 11, 0, 15, 15, 3),
      paint: (s) => wallColor(WALLS.concrete, s, seed),
    });
    return parts;
  },
};

/** Chapel with a bell tower and spire. */
const chapel: Model = {
  name: "chapel",
  family: "civic",
  levels: [1, 2, 3],
  variants: ["stone", "brick", "white"],
  parts: ({ level, seed, variant }) => {
    const wall =
      variant === "stone" ? WALLS.stone : variant === "brick" ? WALLS.redBrick : WALLS.white;
    const roof = variant === "white" ? ROOFS.terracotta : ROOFS.slate;
    const h = 7 + level;
    const nave = { u0: 2, v0: 4.5, u1: 11, v1: 11.5, z0: 0, z1: h };
    const tower = { u0: 11, v0: 5.5, u1: 15, v1: 10.5, z0: 0, z1: h + 6 + level * 2 };
    return [
      lawnLot(seed),
      {
        solid: hbox(nave.u0, nave.v0, 0, nave.u1, nave.v1, h),
        paint: facade({
          wall,
          seed,
          bounds: nave,
          storeys: 1,
          storey: h,
          windows: {
            width: 1.6,
            height: 5,
            sill: 1.5,
            period: 2.8,
            arch: true,
            frame: rgb("6a6058"),
          },
        }),
      },
      {
        solid: hgable(nave.u0 - 0.5, nave.v0 - 0.5, nave.u1, nave.v1 + 0.5, h, 4.5, "u"),
        paint: roofPaint(roof, seed, "slate"),
      },
      {
        solid: hbox(tower.u0, tower.v0, 0, tower.u1, tower.v1, tower.z1),
        paint: facade({
          wall,
          seed: seed + "t",
          bounds: tower,
          storeys: 1,
          storey: tower.z1,
          base: tower.z1 - 4,
          windows: {
            width: 1.4,
            height: 2.6,
            sill: 0.4,
            period: 2.4,
            arch: true,
            frame: rgb("6a6058"),
          },
          ground: "door",
          door: { side: "right", at: 0.5 },
        }),
      },
      {
        solid: hhip(
          tower.u0 - 0.3,
          tower.v0 - 0.3,
          tower.u1 + 0.3,
          tower.v1 + 0.3,
          tower.z1,
          7 + level,
        ),
        paint: roofPaint(variant === "white" ? ROOFS.green : roof, seed, "slate"),
      },
      {
        solid: hcyl(13, 8, 0.15, tower.z1 + 7 + level, tower.z1 + 9 + level),
        paint: () => rgb("c8a040"),
      },
      path(13, 10.5, 14, T, seed),
      bush(2.5, 13, 1.4, seed),
      ...tree(3, 2.5, 4, 2.2, seed + "t"),
    ];
  },
};

/** Monument on a small square: obelisk or a clock tower. */
const clockTower: Model = {
  name: "clocktower",
  family: "civic",
  levels: [1, 2, 3],
  variants: ["clock", "obelisk"],
  parts: ({ level, seed, variant }) => {
    const parts: HdPart[] = [pavedLot(seed, rgb("b8ae9c"))];
    parts.push({ solid: hbox(4, 4, 0, 12, 12, 0.8), paint: flat(rgb("9a948a"), seed) });
    if (variant === "obelisk") {
      const h = 14 + level * 5;
      parts.push({
        solid: hbox(6, 6, 0.8, 10, 10, 3),
        paint: (s) => wallColor(WALLS.stone, s, seed),
      });
      parts.push({
        solid: hbox(6.9, 6.9, 3, 9.1, 9.1, h),
        paint: (s) => wallColor({ color: rgb("d4ccbc"), texture: "render" }, s, seed),
      });
      parts.push({ solid: hpyramid(6.9, 6.9, 9.1, 9.1, h, 1.8), paint: () => rgb("c8a040") });
    } else {
      const h = 12 + level * 4;
      const b = { u0: 5.5, v0: 5.5, u1: 10.5, v1: 10.5, z0: 0.8, z1: h };
      parts.push({
        solid: hbox(b.u0, b.v0, 0.8, b.u1, b.v1, h),
        paint: (s) => {
          const top = h - s.p[2];
          if (s.wall && top > 1 && top < 4.4) {
            const c = s.wall.s - 8;
            const r = Math.hypot(c, top - 2.7);
            if (r < 1.6)
              return r > 1.3
                ? rgb("c8a040")
                : Math.abs(c) < 0.15 && top > 2.7
                  ? DARK_FRAME
                  : rgb("f0ece0");
          }
          return wallColor(WALLS.redBrick, s, seed);
        },
      });
      parts.push({
        solid: hhip(b.u0 - 0.4, b.v0 - 0.4, b.u1 + 0.4, b.v1 + 0.4, h, 5),
        paint: roofPaint(ROOFS.green, seed, "slate"),
      });
    }
    for (const [u, v] of [
      [2.5, 2.5],
      [13.5, 13.5],
      [2.5, 13.5],
      [13.5, 2.5],
    ] as const)
      parts.push(bush(u, v, 1.3, seed + u + v));
    return parts;
  },
};

/** Narrow shophouse with a stepped gable facing the street and a shop below. */
const shophouse: Model = {
  name: "shophouse",
  family: "brick",
  levels: [1, 2, 3],
  // a-c stepped gables; d flat roof with a cornice and an awning; e hipped
  // slate roof with dormers; f eaves to the street with a shop bay.
  variants: ["a", "b", "c", "d", "e", "f"],
  parts: ({ level, seed, variant }) => {
    const wall = pick(`${seed}w`, [
      WALLS.redBrick,
      WALLS.brownBrick,
      WALLS.yellowBrick,
      WALLS.white,
      WALLS.ochre,
    ]);
    const storeys = level + 1;
    const z1 = storeys * STOREY;
    const b = { u0: 2, v0: 3.5, u1: 14, v1: 12.5, z0: 0, z1 };
    const roof = variant === "c" ? ROOFS.slate : ROOFS.terracotta;
    const parts: HdPart[] = [
      pavedLot(seed),
      {
        solid: hbox(b.u0, b.v0, 0, b.u1, b.v1, z1),
        paint: facade({
          wall,
          seed,
          bounds: b,
          storeys,
          storey: STOREY,
          windows: { width: 2.2, height: 3.8, sill: 1.6, period: 3.6, arch: variant === "a" },
          ground: "shop",
          door: { side: "right", at: 0.5 },
          plinth: WALLS.stone,
          shop: pick(`${seed}s`, [rgb("2f4a7a"), rgb("7a2f2a"), rgb("2f6a4a"), rgb("6a4a2a")]),
          bands: mul(wall.color, 1.2),
          lit: 0.2,
        }),
      },
      {
        solid: hbox(
          b.u1,
          b.v0,
          OPENINGS.awning.clearance,
          b.u1 + 1.6,
          b.v1,
          OPENINGS.awning.clearance + 0.5,
        ),
        paint: flat(rgb("5a2a24"), seed),
      },
    ];
    if (variant !== "d") parts.push(...chimney(5, 5, z1 + 2, 4, wall, seed));
    if (variant === "d") {
      // Flat roof behind a cornice, and a striped awning over the shop.
      parts.push(
        {
          solid: hbox(b.u0 - 0.4, b.v0 - 0.4, z1, b.u1 + 0.4, b.v1 + 0.4, z1 + 0.8),
          paint: (s) => (s.n[2] > 0.9 ? rgb("7a7670") : mul(wall.color, 1.15)),
        },
        {
          solid: hbox(
            b.u1,
            b.v0 + 0.5,
            OPENINGS.awning.clearance,
            b.u1 + 2.2,
            b.v1 - 0.5,
            OPENINGS.awning.clearance + 0.5,
          ),
          paint: (s) =>
            Math.floor(s.p[1] / 1.2) % 2
              ? rgb("e8e0d0")
              : pick(`${seed}aw`, [rgb("2f6a4a"), rgb("8a2f2a"), rgb("2f4a7a")]),
        },
      );
      return parts;
    }
    if (variant === "e") {
      parts.push(
        {
          solid: hhip(b.u0 - 0.3, b.v0 - 0.4, b.u1 + 0.4, b.v1 + 0.4, z1, 4),
          paint: roofPaint(ROOFS.slate, seed, "tiles"),
        },
        {
          solid: hbox(b.u1 - 2.6, 6.5, z1 + 0.5, b.u1 - 1, 9.5, z1 + 2.4),
          paint: (s) =>
            s.n[0] > 0.9 && Math.abs(s.p[1] - 8) < 0.8 && s.p[2] < z1 + 2.1
              ? rgb("2e3a48")
              : mul(wall.color, 1.05),
        },
        {
          solid: hgable(b.u1 - 2.9, 6.2, b.u1 - 0.8, 9.8, z1 + 2.4, 1.2, "u"),
          paint: roofPaint(ROOFS.slate, seed, "tiles"),
        },
      );
      return parts;
    }
    if (variant === "f") {
      // The ridge runs along the street; a bay window above the shop.
      parts.push(
        {
          solid: hgable(b.u0 - 0.4, b.v0 - 0.3, b.u1 + 0.4, b.v1 + 0.3, z1, 4.5, "v"),
          paint: roofPaint(ROOFS.terracotta, seed, "tiles"),
        },
        {
          solid: hbox(b.u1, 6, STOREY, b.u1 + 1.2, 10, STOREY * 2 - 0.6),
          paint: (s) =>
            s.n[0] > 0.9 && s.p[2] > STOREY + 1 && s.p[2] < STOREY * 2 - 1.4
              ? rgb("3a4a5a")
              : mul(wall.color, 1.1),
        },
      );
      return parts;
    }
    // The roof ridge runs away from the right-hand street, so the gable faces it.
    parts.push({
      solid: hgable(b.u0 - 0.3, b.v0 - 0.4, b.u1 + 0.6, b.v1 + 0.4, z1, 6, "u"),
      paint: roofPaint(roof, seed, "tiles"),
    });
    // Stepped gable: three brick steps up the street end.
    for (let k = 0; k < 3; k++) {
      const inset = 1 + k * 1.4;
      parts.push({
        solid: hbox(b.u1 - 0.8, b.v0 + inset, z1, b.u1 + 0.4, b.v1 - inset, z1 + 1.8 + k * 1.8),
        paint: facade({
          wall,
          seed: `${seed}g${k}`,
          bounds: {
            u0: b.u1 - 0.8,
            v0: b.v0 + inset,
            u1: b.u1 + 0.4,
            v1: b.v1 - inset,
            z0: z1,
            z1: z1 + 1.8 + k * 1.8,
          },
          storeys: k === 0 ? 1 : 0,
          storey: 3,
          base: 0.2,
          windows: { width: 1.4, height: 1.6, sill: 0.2, period: 2.4 },
        }),
      });
    }
    return parts;
  },
};

/** Row of two narrow houses of different heights, with stoops. */
const rowhouses: Model = {
  name: "rowhouses",
  family: "brick",
  levels: [1, 2, 3],
  variants: ["a", "b", "c"],
  parts: ({ level, seed }) => {
    const parts: HdPart[] = [pavedLot(seed)];
    const halves = [
      { v0: 1.5, v1: 8, extra: 0 },
      { v0: 8, v1: 14.5, extra: 1 },
    ];
    halves.forEach(({ v0, v1, extra }, i) => {
      const wall = pick(`${seed}w${i}`, [
        WALLS.redBrick,
        WALLS.cream,
        WALLS.salmon,
        WALLS.sage,
        WALLS.brownBrick,
        WALLS.white,
        WALLS.ochre,
      ]);
      const storeys = level + 1 + ((extra + level) % 2);
      const z1 = storeys * STOREY;
      const b = { u0: 2.5, v0, u1: 13.5, v1, z0: 0, z1 };
      parts.push({
        solid: hbox(b.u0, v0, 0, b.u1, v1, z1),
        paint: facade({
          wall,
          seed: `${seed}${i}`,
          bounds: b,
          storeys,
          storey: STOREY,
          windows: {
            width: 1.8,
            height: 3.8,
            sill: 1.6,
            period: 3,
            shutters: i === 1 ? rgb("3e4e5e") : undefined,
          },
          ground: "door",
          door: { side: "right", at: 0.5 },
          bands: mul(wall.color, 0.9),
        }),
      });
      parts.push({
        solid: hgable(b.u0 - 0.4, v0, b.u1 + 0.4, v1, z1, 3.5, "v"),
        paint: roofPaint(i ? ROOFS.slate : ROOFS.red, seed + i, i ? "slate" : "tiles"),
      });
      // Stoop and a dormer.
      const mid = (v0 + v1) / 2;
      parts.push({
        solid: hbox(b.u1, mid - 1, 0, b.u1 + 1.6, mid + 1, 1),
        paint: flat(rgb("9a948a"), seed),
      });
      parts.push(...chimney(4, v0 + 0.5, z1 + 1, 3.5, WALLS.brownBrick, seed + i));
    });
    return parts;
  },
};

/** Brick apartment block with balconies and a flat roof. */
const flats: Model = {
  name: "flats",
  family: "brick",
  levels: [2, 3],
  variants: ["a", "b", "c"],
  parts: ({ level, seed, variant }) => {
    const wall = pick(`${seed}w`, [
      WALLS.redBrick,
      WALLS.yellowBrick,
      WALLS.brownBrick,
      WALLS.grey,
    ]);
    const storeys = level === 2 ? 4 : 5;
    const z1 = storeys * STOREY;
    const b = { u0: 2, v0: 2, u1: 14, v1: 14, z0: 0, z1 };
    const rail = pick(`${seed}r`, [rgb("e8e6de"), rgb("4a6a8a"), rgb("8a3a2a")]);
    const parts: HdPart[] = [
      lawnLot(seed),
      {
        solid: hbox(b.u0, b.v0, 0, b.u1, b.v1, z1),
        paint: facade({
          wall,
          seed,
          bounds: b,
          storeys,
          storey: STOREY,
          windows: { width: 2.6, height: 3.6, sill: 1.6, period: 4, railing: variant === "b" },
          ground: "door",
          door: { side: "right", at: 0.5 },
        }),
      },
      ...parapet(b.u0, b.v0, b.u1, b.v1, z1, 0.8, mul(wall.color, 0.8)),
      { solid: hbox(6, 6, z1, 10, 10, z1 + 2.4), paint: (s) => wallColor(wall, s, seed) },
      acUnit(11, 3, z1),
      hedge(0.4, 0.4, 1.4, 15.6, 1.1, seed),
    ];
    // Balconies with coloured railings on both street walls.
    if (variant !== "b")
      for (let f = 1; f < storeys; f++) {
        const z = f * STOREY;
        for (const c of [5, 11]) {
          parts.push({
            solid: hbox(c - 1.8, b.v1, z, c + 1.8, b.v1 + 1.6, z + 0.4),
            paint: () => mul(FRAME, 0.9),
          });
          parts.push({
            solid: hbox(c - 1.8, b.v1 + 1.4, z + 0.4, c + 1.8, b.v1 + 1.6, z + 1.8),
            paint: () => rail,
          });
          parts.push({
            solid: hbox(b.u1, c - 1.8, z, b.u1 + 1.6, c + 1.8, z + 0.4),
            paint: () => mul(FRAME, 0.9),
          });
          parts.push({
            solid: hbox(b.u1 + 1.4, c - 1.8, z + 0.4, b.u1 + 1.6, c + 1.8, z + 1.8),
            paint: () => rail,
          });
        }
      }
    return parts;
  },
};

// More house shapes (06.0, building variety): each one a different silhouette
// at a glance, not a recolour, so a street of 1 × 1 houses stops repeating.
// All face the street on their left wall (+v) when drawn unturned.

/** A small porch roof on two posts in front of a door on the +v wall. */
function porch(u: number, v: number, w: number, depth: number, z: number, roof: RGB, seed: string) {
  return [
    {
      solid: hgable(u - w / 2, v, u + w / 2, v + depth, z, 1.2, "v"),
      paint: roofPaint(roof, seed),
    },
    { solid: hcyl(u - w / 2 + 0.4, v + depth - 0.4, 0.22, 0, z), paint: () => FRAME },
    { solid: hcyl(u + w / 2 - 0.4, v + depth - 0.4, 0.22, 0, z), paint: () => FRAME },
  ] satisfies HdPart[];
}

/** A white picket fence along v from u0 to u1, with a gap for a path. */
function picketFence(u0: number, u1: number, v: number, gap: [number, number]): HdPart[] {
  const parts: HdPart[] = [];
  const white = rgb("ece9e0");
  for (const [a, b] of [
    [u0, gap[0]],
    [gap[1], u1],
  ] as const) {
    if (b - a < 0.5) continue;
    parts.push({ solid: hbox(a, v, 1.1, b, v + 0.25, 1.4), paint: () => white });
    for (let u = a + 0.2; u < b; u += 1)
      parts.push({ solid: hbox(u, v, 0, u + 0.35, v + 0.3, 1.8), paint: () => white });
  }
  return parts;
}

/** A low stone garden wall. */
const stoneWall = (u0: number, v0: number, u1: number, v1: number, seed: string): HdPart => ({
  solid: hbox(u0, v0, 0, u1, v1, 1.3),
  paint: (s) => wallColor(WALLS.stone, s, seed),
});

/** A front-gabled wing on a T-plan house: gable end towards the street. */
const crossGable: Model = {
  front: () => 1,
  name: "crossgable",
  family: "residential",
  levels: [1, 2],
  variants: ["a", "b", "c"],
  parts: ({ level, seed, variant }) => {
    const wall = pick(`${seed}w`, [
      WALLS.white,
      WALLS.yellowSiding,
      WALLS.redBrick,
      WALLS.sage,
      WALLS.whiteSiding,
    ]);
    const roof = pick(`${seed}r`, [ROOFS.slate, ROOFS.brown, ROOFS.terracotta, ROOFS.anthracite]);
    const storeys = level;
    const z1 = storeys * STOREY;
    const flip = variant === "c";
    const main = { u0: 2.5, v0: 3, u1: 13.5, v1: 9, z0: 0, z1 };
    const wing = flip
      ? { u0: 2.5, v0: 9, u1: 7.5, v1: 13.5, z0: 0, z1 }
      : { u0: 8.5, v0: 9, u1: 13.5, v1: 13.5, z0: 0, z1 };
    const door = flip ? 10.5 : 5;
    const win = { width: 2, height: 3.4, sill: 1.8, period: 3.6 };
    const parts: HdPart[] = [
      lawnLot(seed),
      {
        solid: hbox(main.u0, main.v0, 0, main.u1, main.v1, z1),
        paint: facade({
          wall,
          seed,
          bounds: main,
          storeys,
          storey: STOREY,
          windows: win,
          ground: "door",
          door: { side: "left", at: (door - main.u0) / (main.u1 - main.u0) },
        }),
      },
      {
        solid: hgable(main.u0 - 0.5, main.v0 - 0.5, main.u1 + 0.5, main.v1 + 0.3, z1, 3.8, "u"),
        paint: roofPaint(roof, seed, roof === ROOFS.slate ? "slate" : "tiles"),
      },
      {
        solid: hbox(wing.u0, wing.v0, 0, wing.u1, wing.v1, z1),
        paint: facade({
          wall,
          seed: seed + "w",
          bounds: wing,
          storeys,
          storey: STOREY,
          windows: { ...win, width: 2.4, period: 5 },
        }),
      },
      {
        solid: hgable(wing.u0 - 0.5, wing.v0 - 1, wing.u1 + 0.5, wing.v1 + 0.6, z1, 3.8, "v"),
        paint: roofPaint(roof, seed, roof === ROOFS.slate ? "slate" : "tiles"),
      },
      ...chimney(flip ? 11 : 3.5, 4.5, z1 + 1.5, 3.5, WALLS.brownBrick, seed),
      ...porch(door, main.v1, 3, 1.8, 3.8, roof, seed),
      path(door - 1, main.v1, door + 1, T, seed),
      hedge(flip ? 9 : 0.3, T - 1.2, flip ? T - 0.3 : 3.8, T - 0.3, 1, seed),
    ];
    if (variant === "b") parts.push(bush(flip ? 3 : 13.8, 2.2, 1.4, seed + "b"));
    parts.push(...flowerBed(flip ? 11.8 : 0.8, 9.4, flip ? 15.2 : 3.8, 10.6, seed + "fb"));
    if (variant === "a") parts.push(...conifer(14.4, 14.2, 6, seed + "cf"));
    return parts;
  },
};

/** A storey-and-a-half cottage: steep roof, two dormers, shutters, picket fence. */
const capeCottage: Model = {
  front: () => 1,
  name: "capecottage",
  family: "residential",
  levels: [1, 2],
  variants: ["a", "b", "c"],
  parts: ({ level, seed, variant }) => {
    const wall = pick(`${seed}w`, [
      WALLS.whiteSiding,
      WALLS.blueGrey,
      WALLS.yellowSiding,
      WALLS.cream,
      WALLS.sage,
    ]);
    const roof = pick(`${seed}r`, [ROOFS.slate, ROOFS.anthracite, ROOFS.brown, ROOFS.green]);
    const h = 6; // a 2.4 m wall: the door (2.05 m) and its frame fit under the eaves
    const b = { u0: 2.5, v0: 4, u1: 13.5, v1: 11, z0: 0, z1: h };
    const rise = level === 2 ? 6.8 : 5.6;
    const shutters = pick(`${seed}s`, [rgb("2f4a3a"), rgb("3a3f5a"), rgb("6a2e2a"), rgb("2f2f33")]);
    const parts: HdPart[] = [
      lawnLot(seed),
      {
        solid: hbox(b.u0, b.v0, 0, b.u1, b.v1, h),
        paint: facade({
          wall,
          seed,
          bounds: b,
          storeys: 1,
          storey: h,
          windows: { width: 1.8, height: 2.8, sill: 1.2, period: 3.6, shutters },
          ground: "door",
          door: { side: "left", at: 0.5 },
        }),
      },
      {
        solid: hgable(b.u0 - 0.4, b.v0 - 0.6, b.u1 + 0.4, b.v1 + 0.6, h, rise, "u"),
        paint: roofPaint(roof, seed, "slate"),
      },
      ...chimney(variant === "b" ? 7.3 : b.u1 - 2.4, 6.8, h + 2, rise - 0.5, WALLS.redBrick, seed),
    ];
    // Dormers on the street slope.
    const dormers = level === 2 ? [5, 8, 11] : [5.2, 10.8];
    for (const du of dormers) {
      const dv = b.v1 - 1.6;
      const zb = h + 1.2;
      parts.push(
        {
          solid: hbox(du - 1.1, dv - 1.6, zb, du + 1.1, dv + 0.4, zb + 2.6),
          paint: (s) =>
            s.n[1] > 0.9 && Math.abs(s.p[0] - du) < 0.6 && s.p[2] > zb + 0.5 && s.p[2] < zb + 2.1
              ? glassAt(seed + du, s.p[0] - du + 0.6, s.p[2] - zb, 1.2, 2)
              : wallColor(WALLS.whiteSiding, s, seed),
        },
        {
          solid: hgable(du - 1.4, dv - 1.6, du + 1.4, dv + 0.7, zb + 2.6, 1.2, "v"),
          paint: roofPaint(roof, seed, "slate"),
        },
      );
    }
    parts.push(path(7, b.v1, 9, T, seed));
    parts.push({
      solid: hbox(6.8, b.v1, 0, 9.2, b.v1 + 1, 0.6),
      paint: (s) => wallColor(WALLS.stone, s, seed),
    });
    parts.push(...picketFence(0.4, T - 0.4, T - 0.8, [6.8, 9.2]));
    parts.push(bush(variant === "c" ? 13.5 : 2.5, 2.4, 1.5, seed + "b"));
    if (variant !== "a")
      parts.push(bush(4, b.v1 + 1.8, 1, seed + "c"), bush(12, b.v1 + 1.8, 1, seed + "d"));
    else
      parts.push(
        ...flowerBed(2.8, b.v1 + 0.2, 6.6, b.v1 + 1.3, seed + "fa"),
        ...flowerBed(9.4, b.v1 + 0.2, 13.2, b.v1 + 1.3, seed + "fb"),
      );
    return parts;
  },
};

/** A square house with a pyramid roof, a front dormer and a porch across its front. */
const foursquare: Model = {
  front: () => 1,
  name: "foursquare",
  family: "residential",
  levels: [1, 2],
  variants: ["a", "b", "c"],
  parts: ({ level, seed, variant }) => {
    const wall = pick(`${seed}w`, [
      WALLS.yellowSiding,
      WALLS.whiteSiding,
      WALLS.blueGrey,
      WALLS.brownBrick,
      WALLS.cream,
    ]);
    const roof = pick(`${seed}r`, [ROOFS.anthracite, ROOFS.slate, ROOFS.brown, ROOFS.red]);
    const storeys = level === 2 ? 2 : 1;
    const z1 = storeys * STOREY + 0.3;
    const b = { u0: 3, v0: 2.5, u1: 13, v1: 11.5, z0: 0, z1 };
    const parts: HdPart[] = [
      lawnLot(seed),
      {
        solid: hbox(b.u0, b.v0, 0, b.u1, b.v1, z1),
        paint: facade({
          wall,
          seed,
          bounds: b,
          storeys,
          storey: STOREY,
          windows: { width: 2.2, height: 3.6, sill: 1.6, period: 4 },
          ground: "door",
          door: { side: "left", at: variant === "c" ? 0.3 : 0.5 },
        }),
      },
      {
        solid: hhip(b.u0 - 0.8, b.v0 - 0.8, b.u1 + 0.8, b.v1 + 0.8, z1, 4.6),
        paint: roofPaint(roof, seed, "slate"),
      },
    ];
    // Dormer on the street slope.
    const dz = z1 + 1.2;
    parts.push(
      {
        solid: hbox(6.6, b.v1 - 2.4, dz, 9.4, b.v1 - 0.4, dz + 2.4),
        paint: (s) =>
          s.n[1] > 0.9 && Math.abs(s.p[0] - 8) < 0.9 && s.p[2] > dz + 0.5 && s.p[2] < dz + 2
            ? glassAt(seed + "d", s.p[0] - 7.1, s.p[2] - dz, 1.8, 1.8)
            : wallColor(wall, s, seed),
      },
      {
        solid: hhip(6.3, b.v1 - 2.6, 9.7, b.v1 + 0, dz + 2.4, 1.1),
        paint: roofPaint(roof, seed, "slate"),
      },
    );
    // Porch across the front: a deck, posts and a low hip roof.
    const pz = 4.4;
    parts.push(
      { solid: hbox(b.u0, b.v1, 0, b.u1, b.v1 + 2.4, 0.6), paint: flat(rgb("b8b0a0"), seed) },
      {
        solid: hhip(b.u0 - 0.4, b.v1 - 0.2, b.u1 + 0.4, b.v1 + 2.8, pz, 1.1),
        paint: roofPaint(roof, seed),
      },
    );
    for (const u of [b.u0 + 0.3, 6.4, 9.6, b.u1 - 0.3])
      parts.push({ solid: hcyl(u, b.v1 + 2.1, 0.25, 0.6, pz), paint: () => FRAME });
    const du = variant === "c" ? 6 : 8;
    parts.push(path(du - 1, b.v1 + 2.4, du + 1, T, seed));
    parts.push(
      hedge(0.3, T - 1.2, du - 1.6, T - 0.3, 0.9, seed),
      hedge(du + 1.6, T - 1.2, T - 0.3, T - 0.3, 0.9, seed + "h"),
    );
    if (variant === "b") parts.push(...tree(14.3, 3, 4.5, 1.8, seed + "t"));
    if (variant === "a") parts.push(...conifer(1.5, 3.2, 6.5, seed + "cf"));
    parts.push(...flowerBed(b.u1 + 0.4, 6, T - 0.4, 10.5, seed + "fb"));
    return parts;
  },
};

/** A Dutch-colonial house: a barn-like gambrel roof with dormers, gable end to the side. */
const gambrelHouse: Model = {
  front: () => 1,
  name: "gambrelhouse",
  family: "residential",
  levels: [1, 2],
  variants: ["a", "b", "c"],
  parts: ({ level, seed, variant }) => {
    const wall = pick(`${seed}w`, [
      WALLS.whiteSiding,
      WALLS.cream,
      WALLS.redBrick,
      WALLS.yellowSiding,
      WALLS.stone,
    ]);
    const roof = pick(`${seed}r`, [ROOFS.slate, ROOFS.brown, ROOFS.green, ROOFS.anthracite]);
    const h = level === 2 ? STOREY + 0.5 : STOREY - 1;
    const b = { u0: 2.5, v0: 3.5, u1: 13.5, v1: 11.5, z0: 0, z1: h };
    const [lower, upper] = hgambrel(
      b.u0 - 0.4,
      b.v0 - 0.6,
      b.u1 + 0.4,
      b.v1 + 0.6,
      h,
      4.6,
      1.8,
      "u",
    );
    const parts: HdPart[] = [
      lawnLot(seed),
      {
        solid: hbox(b.u0, b.v0, 0, b.u1, b.v1, h),
        paint: facade({
          wall,
          seed,
          bounds: b,
          storeys: 1,
          storey: h,
          windows: { width: 2, height: 3.2, sill: 1.6, period: 3.8 },
          ground: "door",
          door: { side: "left", at: 0.5 },
        }),
      },
      { solid: lower, paint: roofPaint(roof, seed, "slate") },
      { solid: upper, paint: roofPaint(roof, seed, "slate") },
      // The gable end: siding up into the barn roof, with a small window.
      {
        solid: hbox(b.u1 - 0.1, b.v0 + 0.6, h, b.u1 + 0.1, b.v1 - 0.6, h + 4.4),
        paint: (s) =>
          Math.abs(s.p[1] - (b.v0 + b.v1) / 2) < 1 && s.p[2] > h + 1.2 && s.p[2] < h + 3.4
            ? glassAt(seed + "g", s.p[1] - 6.5, s.p[2] - h - 1.2, 2, 2.2)
            : wallColor(WALLS.whiteSiding, s, seed),
      },
      ...chimney(4, 6.8, h + 3, 4.6, WALLS.redBrick, seed),
    ];
    // A long shed dormer on the street slope.
    const dz = h + 1.6;
    parts.push(
      {
        solid: hbox(4.5, b.v1 - 1.6, dz, 11.5, b.v1 - 0.2, dz + 2.6),
        paint: (s) =>
          s.n[1] > 0.9 &&
          (s.p[0] - 4.5) % 3.5 > 1 &&
          (s.p[0] - 4.5) % 3.5 < 2.8 &&
          s.p[2] > dz + 0.5 &&
          s.p[2] < dz + 2.2
            ? glassAt(seed + Math.floor(s.p[0] / 3.5), (s.p[0] - 4.5) % 3.5, s.p[2] - dz, 3.5, 2)
            : wallColor(WALLS.whiteSiding, s, seed),
      },
      {
        solid: hgableAt(4.2, b.v1 - 3.2, 11.8, b.v1 + 0.3, dz + 2.6, 0.8, "u", 0),
        paint: roofPaint(roof, seed, "slate"),
      },
    );
    parts.push(...porch(8, b.v1, 3.4, 1.6, 3.6, roof, seed));
    parts.push(path(7, b.v1, 9, T, seed));
    if (variant !== "c")
      parts.push(
        hedge(0.3, T - 1.2, 6.4, T - 0.3, 1.1, seed),
        hedge(9.6, T - 1.2, T - 0.3, T - 0.3, 1.1, seed + "h"),
      );
    else parts.push(...picketFence(0.4, T - 0.4, T - 0.8, [6.8, 9.2]));
    if (variant === "b") parts.push(bush(14, 2.4, 1.4, seed + "b"));
    parts.push(
      ...flowerBed(3, b.v1 + 0.3, 6.4, b.v1 + 1.4, seed + "fa"),
      ...flowerBed(9.6, b.v1 + 0.3, 13, b.v1 + 1.4, seed + "fb"),
    );
    return parts;
  },
};

/** A long farmhouse with a veranda along its front and a lower kitchen wing. */
const farmhouse: Model = {
  front: () => 1,
  name: "farmhouse",
  family: "residential",
  levels: [1, 2],
  variants: ["a", "b", "c"],
  parts: ({ level, seed, variant }) => {
    const wall = pick(`${seed}w`, [
      WALLS.whiteSiding,
      WALLS.cream,
      WALLS.yellowSiding,
      WALLS.stone,
      WALLS.salmon,
    ]);
    const roof = pick(`${seed}r`, [ROOFS.red, ROOFS.slate, ROOFS.brown, ROOFS.terracotta]);
    const storeys = level;
    const z1 = storeys * STOREY;
    const b = { u0: 1.5, v0: 3.5, u1: 11.5, v1: 9.5, z0: 0, z1 };
    const k = { u0: 11.5, v0: 4.5, u1: 14.8, v1: 9.5, z0: 0, z1: STOREY - 1.5 };
    const parts: HdPart[] = [
      lawnLot(seed),
      {
        solid: hbox(b.u0, b.v0, 0, b.u1, b.v1, z1),
        paint: facade({
          wall,
          seed,
          bounds: b,
          storeys,
          storey: STOREY,
          windows: { width: 1.8, height: 3.4, sill: 1.6, period: 3.3 },
          ground: "door",
          door: { side: "left", at: 0.45 },
        }),
      },
      {
        solid: hgable(b.u0 - 0.5, b.v0 - 0.5, b.u1 + 0.5, b.v1 + 0.5, z1, 4.2, "u"),
        paint: roofPaint(roof, seed, "tiles"),
      },
      {
        solid: hbox(k.u0, k.v0, 0, k.u1, k.v1, k.z1),
        paint: facade({
          wall,
          seed: seed + "k",
          bounds: k,
          storeys: 1,
          storey: k.z1,
          windows: { width: 1.6, height: 2.6, sill: 1.6, period: 3 },
        }),
      },
      // The kitchen wing's lean-to roof falls away from the house.
      {
        solid: hgableAt(k.u0, k.v0 - 0.4, k.u1 + 0.5, k.v1 + 0.4, k.z1, 2.4, "v", 0),
        paint: roofPaint(roof, seed, "tiles"),
      },
      ...chimney(b.u0 + 1, 6, z1 + 1.8, 3.5, WALLS.stone, seed),
      ...chimney(b.u1 - 2.4, 6, z1 + 1.8, 3.5, WALLS.stone, seed + "c"),
    ];
    // Veranda: a deck and a shed roof on posts along the whole front.
    const vz = 4.3;
    parts.push(
      { solid: hbox(b.u0, b.v1, 0, b.u1, b.v1 + 2.6, 0.5), paint: flat(rgb("9a8a74"), seed) },
      {
        solid: hgableAt(b.u0 - 0.3, b.v1 - 0.1, b.u1 + 0.3, b.v1 + 3, vz - 0.8, 0.8, "u", 0),
        paint: roofPaint(roof, seed, "metal"),
      },
    );
    for (let u = b.u0 + 0.3; u <= b.u1; u += 3.3)
      parts.push({ solid: hcyl(u, b.v1 + 2.3, 0.22, 0.5, vz - 0.8), paint: () => FRAME });
    parts.push(path(5, b.v1 + 2.6, 7, T, seed));
    if (variant === "a") parts.push(...picketFence(0.4, T - 0.4, T - 0.8, [4.8, 7.2]));
    if (variant === "b") parts.push(...tree(14, 13, 4.2, 2, seed + "t"));
    if (variant === "c")
      parts.push(
        stoneWall(0.3, T - 1, 4.6, T - 0.3, seed),
        stoneWall(7.4, T - 1, T - 0.3, T - 0.3, seed),
      );
    // A kitchen garden beside the house: dug soil and rows of vegetables.
    if (variant !== "b") {
      parts.push({
        solid: hbox(11.8, 10.4, -1, 15.4, 14.6, 0.1),
        noShadow: true,
        paint: flat(rgb("6a5038"), seed + "soil", 0.16),
      });
      for (let v = 10.8; v < 14.4; v += 1.1)
        parts.push({ solid: hbox(12.1, v, 0.1, 15.1, v + 0.55, 0.7), paint: foliage(seed + v) });
    }
    return parts;
  },
};

/** A pair of semi-detached houses under one roof, each half in its own colour. */
const semiDetached: Model = {
  front: () => 1,
  name: "semidetached",
  family: "residential",
  levels: [1, 2],
  variants: ["a", "b", "c"],
  parts: ({ level, seed, variant }) => {
    const walls = [
      pick(`${seed}w0`, [WALLS.cream, WALLS.white, WALLS.redBrick, WALLS.salmon]),
      pick(`${seed}w1`, [WALLS.sage, WALLS.ochre, WALLS.brownBrick, WALLS.blueGrey]),
    ];
    const roof = pick(`${seed}r`, [ROOFS.terracotta, ROOFS.slate, ROOFS.brown]);
    const storeys = level === 2 ? 2 : 1;
    const z1 = storeys * STOREY;
    const mid = 8;
    const parts: HdPart[] = [lawnLot(seed)];
    [
      { u0: 1.5, u1: mid, door: 0.25 },
      { u0: mid, u1: 14.5, door: 0.75 },
    ].forEach(({ u0, u1, door }, i) => {
      const b = { u0, v0: 3.5, u1, v1: 10.5, z0: 0, z1 };
      parts.push({
        solid: hbox(u0, b.v0, 0, u1, b.v1, z1),
        paint: facade({
          wall: walls[i]!,
          seed: seed + i,
          bounds: b,
          storeys,
          storey: STOREY,
          windows: { width: 2, height: 3.4, sill: 1.6, period: 3.2 },
          ground: "door",
          door: { side: "left", at: door },
        }),
      });
      const du = u0 + (u1 - u0) * door;
      parts.push(path(du - 0.9, b.v1, du + 0.9, T, seed + i));
      parts.push({
        solid: hbox(du - 1.6, b.v1, 3.8, du + 1.6, b.v1 + 1.4, 4.2),
        paint: flat(roof, seed),
      });
    });
    if (variant === "c")
      parts.push({
        solid: hgable(1, 3, 15, 11, z1, 4, "u"),
        paint: roofPaint(roof, seed, "tiles"),
      });
    else parts.push({ solid: hhip(1, 3, 15, 11, z1, 4), paint: roofPaint(roof, seed, "tiles") });
    parts.push(...chimney(mid - 0.7, 6.3, z1 + 2, 3.6, WALLS.brownBrick, seed));
    // Bay windows on the ground floor, one per half.
    if (variant !== "b")
      for (const u of [4.5, 11.5]) {
        parts.push(
          {
            solid: hbox(u - 1.6, 10.5, 0, u + 1.6, 11.8, STOREY - 1.5),
            paint: (s) =>
              s.n[1] > 0.9 && s.p[2] > 1.4 && s.p[2] < STOREY - 2.4 && Math.abs(s.p[0] - u) < 1.3
                ? glassAt(seed + u, s.p[0] - u + 1.3, s.p[2] - 1.4, 2.6, 3)
                : mul(FRAME, 0.94),
          },
          {
            solid: hhip(u - 1.8, 10.3, u + 1.8, 12, STOREY - 1.5, 0.9),
            paint: roofPaint(roof, seed),
          },
        );
      }
    // A hedge between the two front gardens, a flower bed in each.
    parts.push(hedge(mid - 0.4, 10.5, mid + 0.4, T - 0.3, 1.1, seed));
    parts.push(
      ...flowerBed(4.4, 12.4, 7.2, 13.6, seed + "fa"),
      ...flowerBed(8.8, 12.4, 11.6, 13.6, seed + "fb"),
    );
    return parts;
  },
};

/** A modern house: a mono-pitch roof, timber and dark cladding, big glazing. */
const shedHouse: Model = {
  front: () => 1,
  name: "shedhouse",
  family: "residential",
  levels: [1, 2],
  variants: ["a", "b", "c"],
  parts: ({ level, seed, variant }) => {
    const clad = pick(`${seed}w`, [WALLS.larch, WALLS.white, WALLS.charred, WALLS.cream]);
    const h = level === 2 ? 2 * STOREY - 1 : STOREY;
    const b = { u0: 2.5, v0: 3, u1: 10.5, v1: 12, z0: 0, z1: h };
    const glassy: Paint = (s) => {
      if (!s.wall) return wallColor(clad, s, seed);
      // A dark concrete plinth and a shadow line under the roof.
      if (s.p[2] < 0.6) return mul(rgb("5a5a5c"), 0.95 + noise(seed, Math.floor(s.wall.s)) * 0.1);
      if (s.p[2] > h - 0.5) return mul(wallColor(clad, s, seed), 0.7);
      const zf = s.p[2] % STOREY;
      // Tall glazing on the street wall, slit windows on the side.
      if (
        s.wall.side === "left" &&
        s.wall.s > b.u0 + 2 &&
        s.wall.s < b.u1 - 1 &&
        zf > 0.5 &&
        zf < STOREY - 1.2
      )
        return (s.wall.s - b.u0) % 2.4 < 0.25
          ? DARK_FRAME
          : inPane(
              glassAt(
                seed + Math.floor(s.wall.s / 2.4),
                (s.wall.s - b.u0) % 2.4,
                zf,
                2.4,
                STOREY,
                0.25,
              ),
              `${seed}${Math.floor(s.wall.s / 2.4)}f${Math.floor(s.p[2] / STOREY)}`,
            );
      if (
        s.wall.side === "right" &&
        (s.wall.s - b.v0) % 3 > 1.2 &&
        (s.wall.s - b.v0) % 3 < 1.9 &&
        zf > 1.2 &&
        zf < STOREY - 1.5
      )
        return inPane(
          glassAt(seed + "s" + Math.floor(s.wall.s / 3), 0.3, zf, 0.7, STOREY),
          `${seed}s${Math.floor(s.wall.s / 3)}f${Math.floor(s.p[2] / STOREY)}`,
        );
      return wallColor(clad, s, seed);
    };
    const side = variant === "b" ? WALLS.white : clad === WALLS.larch ? WALLS.grey : WALLS.larch;
    const parts: HdPart[] = [
      lawnLot(seed),
      { solid: hbox(b.u0, b.v0, 0, b.u1, b.v1, h), paint: glassy },
      // The roof rises towards the street.
      {
        solid: hgableAt(b.u0 - 0.4, b.v0 - 0.5, b.u1 + 0.4, b.v1 + 0.8, h, 2.2, "u", 1),
        paint: roofPaint(mul(METAL, 0.8), seed, "metal"),
      },
      // A flat-roofed side block: garage or studio.
      {
        solid: hbox(b.u1, 6, 0, 14.5, 12, STOREY - 1),
        paint: (s) =>
          s.wall?.side === "left" && s.p[0] > b.u1 + 0.6 && s.p[0] < 14 && s.p[2] < 4.4
            ? mul(rgb("4a4c50"), s.p[2] % 0.7 < 0.12 ? 0.85 : 1)
            : s.n[2] > 0.9
              ? GRAVEL
              : wallColor(side, s, seed),
      },
      {
        solid: hbox(b.u1 + 0.4, 12, -1, 14.2, T, 0.05),
        noShadow: true,
        paint: flat(rgb("9a9890"), seed),
      },
      path(5, b.v1, 6.6, T, seed),
      // A thin steel canopy over the front door.
      { solid: hbox(4.4, b.v1, 4.8, 7.2, b.v1 + 1.6, 5.05), paint: () => rgb("3a3c40") },
    ];
    // Ornamental grasses in a gravel bed by the door.
    parts.push({
      solid: hbox(7, 12.6, -1, 10.2, 15, 0.12),
      noShadow: true,
      paint: flat(rgb("a8a49a"), seed + "gv", 0.2),
    });
    for (const [u, v] of [
      [7.8, 13.3],
      [9.3, 13.8],
      [8.2, 14.5],
    ] as const)
      parts.push({ solid: hsphere(u, v, 0.4, 0.6, 0), paint: () => rgb("b8a868") });
    if (variant === "c")
      parts.push(
        { solid: hbox(2.2, 12.5, 0, 4.2, 15.5, 0.9), paint: flat(rgb("8a8a86"), seed) },
        bush(3.2, 14, 0.9, seed + "p"),
      );
    parts.push(
      ...(variant === "a"
        ? tree(1.6, 2, 4.5, 1.6, seed + "t")
        : [bush(1.6, 13.8, 1.2, seed + "b")]),
    );
    return parts;
  },
};

/** A one-storey stone cottage with a big end chimney and a walled garden. */
const stoneCottage: Model = {
  front: () => 1,
  name: "stonecottage",
  family: "residential",
  levels: [1, 2],
  variants: ["a", "b", "c"],
  parts: ({ level, seed, variant }) => {
    const wall = variant === "b" ? WALLS.white : variant === "c" ? WALLS.yellowBrick : WALLS.stone;
    const roof = pick(`${seed}r`, [ROOFS.slate, ROOFS.brown, ROOFS.terracotta]);
    const h = level === 2 ? STOREY : 6;
    const b = { u0: 2, v0: 4.5, u1: 12, v1: 10.5, z0: 0, z1: h };
    const shutters = pick(`${seed}s`, [rgb("3f5a3a"), rgb("5a3a2a"), rgb("6a2e2a")]);
    const parts: HdPart[] = [
      lawnLot(seed),
      {
        solid: hbox(b.u0, b.v0, 0, b.u1, b.v1, h),
        paint: facade({
          wall,
          seed,
          bounds: b,
          storeys: 1,
          storey: h,
          windows: {
            width: 2,
            height: 2.8,
            sill: 1.2,
            period: 3,
            frame: rgb("e4ded0"),
            shutters,
            boxes: true,
          },
          ground: "door",
          door: { side: "left", at: 0.47 },
        }),
      },
      {
        solid: hgable(b.u0 - 0.5, b.v0 - 0.6, b.u1 + 0.3, b.v1 + 0.6, h, 5.6, "u"),
        paint: roofPaint(roof, seed, roof === ROOFS.slate ? "slate" : "tiles"),
      },
      // The big chimney stack on the gable end.
      {
        solid: hbox(b.u1, 6.4, 0, b.u1 + 1.4, 8.6, h + 6.6),
        paint: (s) => wallColor(WALLS.stone, s, seed + "c"),
      },
      {
        solid: hbox(b.u1 + 0.1, 6.8, h + 6.6, b.u1 + 1.1, 7.5, h + 7.4),
        paint: () => rgb("7a5a48"),
      },
      // A lean-to porch.
      {
        solid: hgableAt(5.4, b.v1, 8.4, b.v1 + 1.6, 3.8, 0.8, "u", 0),
        paint: roofPaint(roof, seed),
      },
      path(6, b.v1, 7.8, T, seed),
      stoneWall(0.3, T - 1, 5.8, T - 0.3, seed),
      stoneWall(8.4, T - 1, T - 0.3, T - 0.3, seed),
      stoneWall(0.3, 0.3, 1.1, T - 1, seed),
    ];
    // Small gabled dormers in the roof, front and back, with windows like the walls'.
    for (const [du, dv] of [
      [4.4, b.v1 - 1.2],
      [9.4, b.v1 - 1.2],
      [4.4, b.v0 + 1.2],
      [9.4, b.v0 + 1.2],
    ] as const) {
      const zb = h + 0.6;
      const db = { u0: du - 1.3, v0: dv - 1.3, u1: du + 1.3, v1: dv + 1.3, z0: zb, z1: zb + 3.6 };
      parts.push(
        {
          solid: hbox(db.u0, db.v0, db.z0, db.u1, db.v1, db.z1),
          paint: facade({
            wall,
            seed: seed + du + dv,
            bounds: db,
            storeys: 1,
            storey: 3.6,
            windows: { width: 2, height: 2.6, sill: 0.5, period: 3, frame: rgb("e4ded0") },
          }),
        },
        {
          solid: hgable(db.u0 - 0.2, db.v0 - 0.2, db.u1 + 0.2, db.v1 + 0.2, db.z1, 1.1, "v"),
          paint: roofPaint(roof, seed, roof === ROOFS.slate ? "slate" : "tiles"),
        },
      );
    }
    // Vegetable rows behind the wall.
    for (let u = 9; u < 14.5; u += 1.4)
      parts.push({ solid: hbox(u, 11.8, 0, u + 0.7, 14.2, 0.5), paint: foliage(seed + u) });
    if (variant !== "c") parts.push(bush(2.4, 2.6, 1.6, seed + "b"));
    return parts;
  },
};

/** A corner shop: shopfronts and awnings on both streets, a corner turret, flats above. */
const cornerShop: Model = {
  front: () => 1,
  name: "cornershop",
  family: "brick",
  levels: [1, 2, 3],
  variants: ["a", "b", "c"],
  parts: ({ level, seed, variant }) => {
    const wall = pick(`${seed}w`, [
      WALLS.redBrick,
      WALLS.cream,
      WALLS.yellowBrick,
      WALLS.white,
      WALLS.brownBrick,
    ]);
    const awning = pick(`${seed}a`, [rgb("2f6a4a"), rgb("8a2f2a"), rgb("2f4a7a"), rgb("6a4a2a")]);
    const storeys = level + 1;
    const z1 = storeys * STOREY;
    const b = { u0: 2, v0: 2, u1: 13.5, v1: 13.5, z0: 0, z1 };
    const parts: HdPart[] = [
      pavedLot(seed),
      {
        solid: hbox(b.u0, b.v0, 0, b.u1, b.v1, z1),
        paint: facade({
          wall,
          seed,
          bounds: b,
          storeys,
          storey: STOREY,
          windows: { width: 2, height: 3.6, sill: 1.6, period: 3.4 },
          ground: "shop",
          door: { side: "left", at: 0.4 },
          plinth: WALLS.darkConcrete,
          shop: awning,
          bands: mul(wall.color, 1.15),
          lit: 0.25,
        }),
      },
      // Cornice and flat roof.
      {
        solid: hbox(b.u0 - 0.3, b.v0 - 0.3, z1, b.u1 + 0.3, b.v1 + 0.3, z1 + 0.9),
        paint: (s) => (s.n[2] > 0.9 ? rgb("77736c") : mul(wall.color, 1.18)),
      },
      acUnit(4, 4, z1 + 0.9),
      // Awnings on both streets.
      {
        solid: hbox(
          b.u0 + 0.6,
          b.v1,
          OPENINGS.awning.clearance,
          b.u1 - 2.8,
          b.v1 + 1.8,
          OPENINGS.awning.clearance + 0.5,
        ),
        paint: (s) => (Math.floor(s.p[0] / 1.2) % 2 ? awning : rgb("ece6d8")),
      },
      {
        solid: hbox(
          b.u1,
          b.v0 + 0.6,
          OPENINGS.awning.clearance,
          b.u1 + 1.8,
          b.v1 - 2.8,
          OPENINGS.awning.clearance + 0.5,
        ),
        paint: (s) => (Math.floor(s.p[1] / 1.2) % 2 ? awning : rgb("ece6d8")),
      },
    ];
    // The corner turret, rising above the cornice under a pointed roof.
    const t = { u0: b.u1 - 3.2, v0: b.v1 - 3.2, u1: b.u1 + 0.4, v1: b.v1 + 0.4 };
    if (variant !== "c") {
      parts.push(
        {
          solid: hbox(t.u0, t.v0, STOREY, t.u1, t.v1, z1 + 2.5),
          paint: facade({
            wall,
            seed: seed + "t",
            bounds: { ...t, z0: STOREY, z1: z1 + 2.5 },
            storeys: storeys - 1,
            storey: STOREY,
            base: 0,
            windows: { width: 1.6, height: 3.6, sill: 1.6, period: 3.6 },
          }),
        },
        {
          solid: hpyramid(
            t.u0 - 0.3,
            t.v0 - 0.3,
            t.u1 + 0.3,
            t.v1 + 0.3,
            z1 + 2.5,
            variant === "a" ? 4.5 : 2.5,
          ),
          paint: roofPaint(variant === "a" ? ROOFS.green : ROOFS.slate, seed, "slate"),
        },
      );
    } else {
      // A sign board above the corner instead.
      parts.push({
        solid: hbox(b.u1 - 6, b.v1 + 0.3, z1 + 0.9, b.u1 - 1, b.v1 + 0.6, z1 + 2.6),
        paint: (s) => (s.p[2] % 0.9 < 0.4 ? rgb("e8dcb8") : awning),
      });
    }
    // Crates of fruit out front.
    for (const u of [4, 5.6])
      parts.push({
        solid: hbox(u, b.v1 + 0.3, 0, u + 1.2, b.v1 + 1.3, 0.9),
        paint: (s) =>
          s.n[2] > 0.9
            ? pick(`${seed}${u}`, [rgb("c84a2a"), rgb("e0b030"), rgb("6a9a3a")])
            : rgb("8a6a48"),
      });
    return parts;
  },
};

/** A pub or inn: brick below, a jettied timber-framed storey, a steep gable to the street. */
const pub: Model = {
  front: () => 1,
  name: "pub",
  family: "brick",
  levels: [1, 2],
  variants: ["a", "b", "c"],
  parts: ({ level, seed, variant }) => {
    const brick = pick(`${seed}w`, [WALLS.redBrick, WALLS.brownBrick, WALLS.stone]);
    const infill = pick(`${seed}i`, [WALLS.cream, WALLS.white, WALLS.ochre]);
    const beam = rgb("3e2c22");
    const roof = pick(`${seed}r`, [ROOFS.brown, ROOFS.slate, ROOFS.red]);
    const b = { u0: 3, v0: 2.5, u1: 13, v1: 12, z0: 0, z1: STOREY };
    const upperStoreys = level;
    const j = 0.6;
    const u = {
      u0: b.u0 - j,
      v0: b.v0 - j,
      u1: b.u1 + j,
      v1: b.v1 + j,
      z0: STOREY,
      z1: STOREY * (1 + upperStoreys),
    };
    const timber: Paint = (s) => {
      if (!s.wall) return wallColor(infill, s, seed);
      const zf = (s.p[2] - STOREY) % STOREY;
      const along = s.wall.side === "left" ? s.p[0] - u.u0 : s.p[1] - u.v0;
      const len = s.wall.side === "left" ? u.u1 - u.u0 : u.v1 - u.v0;
      // Windows in every second bay.
      const bay = Math.floor(along / 2.2);
      const x = along % 2.2;
      if (zf < 0.5 || zf > STOREY - 0.5 || x < 0.4) return beam;
      if (bay % 2 === 1 && bay * 2.2 + 2.2 < len && zf > 1.8 && zf < 5.4)
        return x > 0.7 && x < 2
          ? inPane(
              glassAt(seed + bay + zf, x, zf, 2.2, 3.6, 0.3),
              `${seed}b${bay}f${Math.floor((s.p[2] - STOREY) / STOREY)}`,
            )
          : beam;
      // Diagonal braces in the other bays.
      if (bay % 2 === 0 && Math.abs(x - 0.4 - (zf / STOREY) * 1.8) < 0.3) return beam;
      return wallColor(infill, s, seed);
    };
    const parts: HdPart[] = [
      pavedLot(seed, rgb("aaa294")),
      {
        solid: hbox(b.u0, b.v0, 0, b.u1, b.v1, STOREY),
        paint: facade({
          wall: brick,
          seed,
          bounds: b,
          storeys: 1,
          storey: STOREY,
          windows: { width: 2.8, height: 3.4, sill: 1.4, period: 4, frame: rgb("2e4a38") },
          ground: "door",
          door: { side: "left", at: 0.5 },
        }),
      },
      { solid: hbox(u.u0, u.v0, u.z0, u.u1, u.v1, u.z1), paint: timber },
      // The gable faces the street the door is on.
      {
        solid: hgable(u.u0 - 0.4, u.v0 - 0.5, u.u1 + 0.4, u.v1 + 0.7, u.z1, 6.4, "v"),
        paint: roofPaint(roof, seed, roof === ROOFS.slate ? "slate" : "tiles"),
      },
      ...chimney(4.5, 4, u.z1 + 2, 4.5, brick, seed),
      // Hanging sign on a bracket by the door.
      { solid: hbox(10.4, b.v1, 5.2, 10.6, b.v1 + 2, 5.4), paint: () => beam },
      {
        solid: hbox(10.4, b.v1 + 1, 2.8, 10.55, b.v1 + 2.2, 5.2),
        paint: (s) =>
          s.p[2] > 4.8 || s.p[2] < 3.2
            ? rgb("c8a040")
            : pick(`${seed}sg`, [rgb("7a2a24"), rgb("2a4a6a"), rgb("2e5a36")]),
      },
    ];
    // Benches and barrels out front.
    for (const [x, kind] of [
      [4.5, "table"],
      [7, "barrel"],
      [11.5, "table"],
    ] as const) {
      if (variant === "c" && kind === "barrel") continue;
      if (kind === "barrel")
        parts.push({
          solid: hcyl(x, b.v1 + 1.6, 0.7, 0, 1.6),
          paint: (s) => (s.p[2] % 0.6 < 0.15 ? DARK_FRAME : rgb("7a5232")),
        });
      else
        parts.push(
          {
            solid: hbox(x - 1, b.v1 + 1.2, 1.4, x + 1, b.v1 + 2.6, 1.7),
            paint: () => rgb("8a6440"),
          },
          {
            solid: hbox(x - 0.2, b.v1 + 1.7, 0, x + 0.2, b.v1 + 2.1, 1.4),
            paint: () => rgb("5a4030"),
          },
        );
    }
    if (variant === "b") parts.push(bush(14, 3, 1.3, seed + "b"), bush(14, 6, 1.1, seed + "c"));
    return parts;
  },
};

/** Three narrow terraced houses, each with its own gable to the street. */
const gableTerrace: Model = {
  front: () => 1,
  name: "gableterrace",
  family: "brick",
  levels: [1, 2, 3],
  variants: ["a", "b", "c"],
  parts: ({ level, seed, variant }) => {
    const storeys = level + 1;
    const z1 = storeys * STOREY;
    const roof = pick(`${seed}r`, [ROOFS.slate, ROOFS.terracotta, ROOFS.anthracite]);
    const parts: HdPart[] = [pavedLot(seed)];
    const width = 13.2 / 3;
    for (let i = 0; i < 3; i++) {
      const u0 = 1.4 + i * width;
      const u1 = u0 + width;
      const wall = pick(`${seed}w${i}`, [
        WALLS.redBrick,
        WALLS.white,
        WALLS.ochre,
        WALLS.brownBrick,
        WALLS.cream,
        WALLS.salmon,
      ]);
      // Variant b steps the houses down a little from one end to the other.
      const top = z1 + (variant === "b" ? (2 - i) * 1.2 : 0);
      const b = { u0, v0: 2.5, u1, v1: 11.5, z0: 0, z1: top };
      parts.push(
        {
          solid: hbox(u0, b.v0, 0, u1, b.v1, top),
          paint: facade({
            wall,
            seed: seed + i,
            bounds: b,
            storeys,
            storey: STOREY,
            base: 0.8,
            windows: { width: 1.6, height: 3.6, sill: 1.6, period: 2.6, arch: variant === "c" },
            ground: "door",
            door: { side: "left", at: 0.3 },
            bands: variant === "a" ? mul(wall.color, 1.2) : trimOf(wall),
          }),
        },
        {
          solid: hgable(u0 - 0.05, b.v0 - 0.4, u1 + 0.05, b.v1 + 0.3, top, 3.4, "v"),
          paint: roofPaint(roof, seed + i, "slate"),
        },
        // A stoop to each door.
        {
          solid: hbox(u0 + 0.4, b.v1, 0, u0 + 2.2, b.v1 + 1.4, 0.8),
          paint: (s) => wallColor(WALLS.stone, s, seed),
        },
      );
      // A round window in each gable.
      parts.push({
        solid: hbox(
          u0 + width / 2 - 0.6,
          b.v1 + 0.25,
          top + 0.6,
          u0 + width / 2 + 0.6,
          b.v1 + 0.35,
          top + 1.8,
        ),
        paint: (s) => glassAt(seed + "o" + i, s.p[0] - u0, s.p[2] - top, 1.2, 1.2),
      });
    }
    // Railings in front.
    parts.push({
      solid: hbox(1.4, 14.5, 0, 14.6, 14.7, 1.2),
      paint: (s) => (s.p[0] % 0.6 < 0.2 || s.p[2] > 1 ? DARK_FRAME : rgb("a3a19b")),
    });
    return parts;
  },
};

/** A long, low ranch house under a shallow hip roof, its garage stepped forward. */
const ranchHouse: Model = {
  front: () => 1,
  name: "ranchhouse",
  family: "residential",
  levels: [1, 2],
  variants: ["a", "b", "c"],
  parts: ({ level, seed, variant }) => {
    const wall = pick(`${seed}w`, [
      WALLS.cream,
      WALLS.whiteSiding,
      WALLS.yellowBrick,
      WALLS.blueGrey,
      WALLS.grey,
    ]);
    const roof = pick(`${seed}r`, [ROOFS.brown, ROOFS.anthracite, ROOFS.slate]);
    const h = STOREY - 1.4 + (level - 1) * 1.2;
    const b = { u0: 0.5, v0: 3, u1: 11, v1: 10, z0: 0, z1: h };
    const g = { u0: 11, v0: 4, u1: 15.5, v1: 12.5, z0: 0, z1: h - 0.6 };
    const parts: HdPart[] = [
      lawnLot(seed),
      {
        solid: hbox(b.u0, b.v0, 0, b.u1, b.v1, h),
        paint: facade({
          wall,
          seed,
          bounds: b,
          storeys: 1,
          storey: h,
          windows: {
            width: 2.2,
            height: 3,
            sill: 1.3,
            period: 2.7,
            shutters: pick(`${seed}s`, [rgb("6a2e2a"), rgb("5a3a2a"), rgb("3f5a3a")]),
          },
          ground: "door",
          door: { side: "left", at: 0.905 },
        }),
      },
      {
        solid: hhip(b.u0 - 0.3, b.v0 - 0.8, b.u1 + 0.4, b.v1 + 0.9, h, 2.4),
        paint: roofPaint(roof, seed, "slate"),
      },
      {
        solid: hbox(g.u0, g.v0, 0, g.u1, g.v1, g.z1),
        paint: facade({
          wall: variant === "c" ? WALLS.stone : wall,
          seed: seed + "g",
          bounds: g,
          storeys: 1,
          storey: g.z1,
          windows: { width: 2.2, height: 3, sill: 1.3, period: 3.6 },
          ground: "garage",
          door: { side: "left", at: 0.5 },
        }),
      },
      {
        solid: hhip(g.u0 - 0.2, g.v0 - 0.6, g.u1 + 0.5, g.v1 + 0.6, g.z1, 2),
        paint: roofPaint(roof, seed, "slate"),
      },
      {
        solid: hbox(g.u0 + 0.6, g.v1, -1, g.u1 - 0.4, T, 0.05),
        noShadow: true,
        paint: flat(rgb("8e8c86"), seed),
      },
      path(9.2, b.v1, 10.8, T, seed),
      ...chimney(3.4, 5.4, h + 1, 2.8, variant === "a" ? WALLS.stone : WALLS.brownBrick, seed),
    ];
    // Planting along the front wall.
    parts.push(...flowerBed(b.u0 + 0.3, b.v1 + 0.2, 8.6, b.v1 + 1.3, seed + "fb"));
    if (variant === "b") parts.push(...tree(3, 13.5, 4, 1.8, seed + "t"));
    else parts.push(bush(2.6, 13.6, 1.2, seed + "b"));
    return parts;
  },
};

/** A walk-up block of small flats: stair tower with glass, balconies stacked on the street side. */
const walkup: Model = {
  front: () => 1,
  name: "walkup",
  family: "brick",
  levels: [1, 2, 3],
  variants: ["a", "b", "c"],
  parts: ({ level, seed, variant }) => {
    const wall = pick(`${seed}w`, [
      WALLS.yellowBrick,
      WALLS.redBrick,
      WALLS.white,
      WALLS.salmon,
      WALLS.grey,
    ]);
    const rail = pick(`${seed}r`, [rgb("e8e6de"), rgb("3f5f7f"), rgb("4a4a4a")]);
    const storeys = level + 1;
    const z1 = storeys * STOREY;
    const b = { u0: 2.5, v0: 2.5, u1: 13.5, v1: 11.5, z0: 0, z1 };
    const parts: HdPart[] = [
      lawnLot(seed),
      {
        solid: hbox(b.u0, b.v0, 0, b.u1, b.v1, z1),
        paint: facade({
          wall,
          seed,
          bounds: b,
          storeys,
          storey: STOREY,
          windows: { width: 2.4, height: 3.4, sill: 1.6, period: 3.6 },
          ground: "windows",
          bands: trimOf(wall),
        }),
      },
      // Low-pitched roof, or a flat roof behind a parapet (c).
      variant === "c"
        ? {
            solid: hbox(b.u0 - 0.2, b.v0 - 0.2, z1, b.u1 + 0.2, b.v1 + 0.2, z1 + 0.7),
            paint: (s) => (s.n[2] > 0.9 ? GRAVEL : mul(wall.color, 0.9)),
          }
        : {
            solid: hhip(b.u0 - 0.6, b.v0 - 0.6, b.u1 + 0.6, b.v1 + 0.6, z1, 2.6),
            paint: roofPaint(variant === "a" ? ROOFS.terracotta : ROOFS.slate, seed),
          },
      // Stair tower on the street side: a glazed slot from the door up.
      {
        solid: hbox(6.8, b.v1, 0, 9.2, b.v1 + 1.2, z1 + 1),
        paint: (s) =>
          s.n[1] > 0.9 && Math.abs(s.p[0] - 8) < 0.7 && s.p[2] > (s.p[2] < 4.6 ? 0 : 1)
            ? s.p[2] < 4.6
              ? DOOR
              : glassAt(
                  seed + Math.floor(s.p[2] / STOREY),
                  s.p[0] - 7.3,
                  s.p[2] % STOREY,
                  1.4,
                  STOREY,
                  0.3,
                )
            : wallColor(variant === "b" ? WALLS.white : wall, s, seed + "s"),
      },
    ];
    // Balconies either side of the stair, one per upper storey.
    for (let k = 1; k < storeys; k++) {
      const z = k * STOREY;
      for (const [u0, u1] of [
        [3, 6.4],
        [9.6, 13],
      ] as const)
        parts.push(
          { solid: hbox(u0, b.v1, z - 0.2, u1, b.v1 + 1.4, z + 0.2), paint: () => mul(FRAME, 0.9) },
          {
            solid: hbox(u0, b.v1 + 1.2, z + 0.2, u1, b.v1 + 1.4, z + 1.7),
            paint: (s) => (s.p[0] % 0.7 < 0.25 || s.p[2] > z + 1.5 ? rail : mul(rail, 0.75)),
          },
        );
    }
    parts.push(path(7.2, b.v1 + 1.2, 8.8, T, seed));
    // A flat canopy over the entrance, a plinth course, beds along the front.
    parts.push(
      { solid: hbox(6.4, b.v1 + 1.2, 4.6, 9.6, b.v1 + 2.6, 5), paint: () => rgb("4a4c52") },
      ...flowerBed(3, b.v1 + 0.3, 6.4, b.v1 + 1.5, seed + "fa"),
      ...flowerBed(9.6, b.v1 + 0.3, 13, b.v1 + 1.5, seed + "fb"),
    );
    parts.push(
      hedge(0.3, T - 1.1, 6.6, T - 0.3, 0.9, seed),
      hedge(9.4, T - 1.1, T - 0.3, T - 0.3, 0.9, seed + "h"),
    );
    return parts;
  },
};

/** A storage shed and yard: metal shed with a sliding door, pallets and a fence. */
const storeShed: Model = {
  front: () => 1,
  name: "storeshed",
  family: "industrial",
  levels: [1, 2],
  variants: ["a", "b", "c"],
  parts: ({ level, seed, variant }) => {
    const clad = pick(`${seed}w`, [rgb("8e969c"), rgb("a8a28e"), rgb("7a8a7e"), rgb("9a8a7a")]);
    const h = 5 + level * 1.5;
    const b = { u0: 1.5, v0: 1.5, u1: 10, v1: 10.5 };
    const metal: Paint = (s) =>
      mul(
        clad,
        ((s.wall?.s ?? s.p[0]) % 0.8 < 0.15 ? 0.84 : 1) *
          (0.96 + noise(seed, Math.floor(s.p[2])) * 0.08),
      );
    const parts: HdPart[] = [
      pavedLot(seed, rgb("8c8a84")),
      { solid: hbox(b.u0, b.v0, 0, b.u1, b.v1, h), paint: metal },
      {
        solid: hgable(
          b.u0 - 0.4,
          b.v0 - 0.4,
          b.u1 + 0.4,
          b.v1 + 0.4,
          h,
          2.2,
          variant === "b" ? "u" : "v",
        ),
        paint: roofPaint(mul(clad, 0.85), seed, "metal"),
      },
      // Sliding door on the street wall.
      {
        solid: hbox(3, b.v1, 0, 8, b.v1 + 0.25, h - 1.5),
        paint: (s) => mul(rgb("5a6066"), s.p[0] % 1.2 < 0.15 ? 0.8 : 1),
      },
      // A lean-to canopy over stacked goods on the side.
      {
        solid: hgableAt(b.u1, 2, 14.5, 9.5, h - 2.4, 0.9, "v", 0),
        paint: roofPaint(mul(clad, 0.8), seed, "metal"),
      },
      { solid: hcyl(14, 2.5, 0.2, 0, h - 2.4), paint: () => DARK_FRAME },
      { solid: hcyl(14, 9, 0.2, 0, h - 2.4), paint: () => DARK_FRAME },
    ];
    // Pallets of goods in the yard.
    for (const [u, v] of [
      [11, 3],
      [11, 6],
      [12, 12.2],
      [9.6, 12.6],
    ] as const)
      parts.push(
        { solid: hbox(u, v, 0, u + 2, v + 2, 0.4), paint: () => rgb("9a7a52") },
        {
          solid: hbox(u + 0.2, v + 0.2, 0.4, u + 1.8, v + 1.8, variant === "c" ? 1.4 : 2),
          paint: (s) =>
            s.n[2] > 0.9
              ? rgb("c8b48a")
              : pick(`${seed}${u}${v}`, [rgb("b89a6a"), rgb("6a7a8a"), rgb("a85a3a")]),
        },
      );
    // A chain-link fence along the street.
    parts.push({
      solid: hbox(0.3, T - 0.7, 0, 2.6, T - 0.5, 2.4),
      paint: (s) => ((s.p[0] + s.p[2]) % 0.6 < 0.15 ? DARK_FRAME : rgb("9a9ea2")),
    });
    parts.push({
      solid: hbox(8.6, T - 0.7, 0, T - 0.3, T - 0.5, 2.4),
      paint: (s) => ((s.p[0] + s.p[2]) % 0.6 < 0.15 ? DARK_FRAME : rgb("9a9ea2")),
    });
    return parts;
  },
};

export const HD_MODELS: Model[] = [
  gableHouse,
  villa,
  bungalow,
  townhouse,
  tenement,
  shophouse,
  rowhouses,
  flats,
  office,
  glassTower,
  modernHouse,
  cafe,
  workshop,
  tanks,
  chapel,
  clockTower,
  crossGable,
  capeCottage,
  foursquare,
  gambrelHouse,
  farmhouse,
  semiDetached,
  shedHouse,
  stoneCottage,
  cornerShop,
  pub,
  gableTerrace,
  ranchHouse,
  walkup,
  storeShed,
];

// Writing -----------------------------------------------------------------------

const DENSITY = 2;

type Rgba = { width: number; height: number; data: Uint8Array };

/** Crops `img` like `like` (the sprite, for its lights overlay); `like` defaults to `img`. */
function fit(img: Rgba, like: Rgba = img) {
  // Crop empty rows above to the height step (4 world px × density).
  let first = img.height;
  for (let y = 0; y < like.height && first === img.height; y++)
    for (let x = 0; x < like.width; x++)
      if (like.data[(y * like.width + x) * 4 + 3]) {
        first = y;
        break;
      }
  const diamond = 16 * DENSITY;
  const step = 4 * DENSITY;
  const height = diamond + Math.ceil(Math.max(img.height - first - diamond, step) / step) * step;
  const out = new PNG({ width: img.width, height });
  out.data.fill(0);
  Buffer.from(img.data.buffer, (img.height - height) * img.width * 4, height * img.width * 4).copy(
    out.data,
  );
  // Nothing below the footprint's lower edges beyond the overhang.
  for (let y = 0; y < height; y++)
    for (let x = 0; x < img.width; x++) {
      const top = diamondTop(x, img.width);
      if (y > height - 1 - top + 2 * DENSITY)
        out.data.fill(0, (y * img.width + x) * 4, (y * img.width + x) * 4 + 4);
    }
  return out;
}

function fade(png: PNG): PNG {
  const out = new PNG({ width: png.width, height: png.height });
  for (let i = 0; i < png.data.length; i += 4) {
    const [r, g, b, a] = [png.data[i]!, png.data[i + 1]!, png.data[i + 2]!, png.data[i + 3]!];
    const grey = 0.299 * r + 0.587 * g + 0.114 * b;
    const f = (c: number) => Math.round((grey + (c - grey) * 0.35) * 0.78);
    out.data.set([f(r), f(g), f(b), a], i);
  }
  return out;
}

const root = join("assets", "buildings");
const VIEWS = [0, 1, 2, 3] as const;
let count = 0;
// HD_ONLY=name,name redraws just those models (while iterating on art).
const only = process.env.HD_ONLY?.split(",");
for (const model of HD_MODELS.filter((m) => !only || only.includes(m.name))) {
  for (const level of model.levels) {
    for (const variant of model.variants) {
      const id = `${model.family}-hd${model.name}${variant}-l${level}`;
      const seed = `${model.name}:${variant}:${level}`;
      const parts = model.parts({ level, seed, variant });
      const front = model.front?.(variant) ?? 0;
      const dir = join(root, id);
      rmSync(dir, { recursive: true, force: true });
      mkdirSync(dir, { recursive: true });
      // Four views, each with the front door towards its side of the street.
      for (const view of VIEWS) {
        const img = renderHd(parts, {
          tiles: 1,
          density: DENSITY,
          samples: 2,
          height: 150,
          turn: (view - front + 4) % 4,
          edges: 0.78,
        });
        const png = fit(img);
        writeFileSync(join(dir, `view-${view}.png`), PNG.sync.write(png));
        writeFileSync(join(dir, `view-${view}.abandoned.png`), PNG.sync.write(fade(png)));
        // Night lights: the renderer knows its panes (ART_DIRECTION.md §11).
        const lights = fit({ width: img.width, height: img.height, data: img.lights }, img);
        if (lights.data.some((v, i) => i % 4 === 3 && v > 0))
          writeFileSync(join(dir, `view-${view}.lights.png`), PNG.sync.write(lights));
      }
      const manifest = {
        id,
        family: model.family,
        footprint: 1,
        levels: [level],
        views: VIEWS,
        symmetric: false,
        variants: ["default", "abandoned"],
        authors: ["CommitCity contributors"],
        license: "CC-BY-SA-4.0",
        aiAssisted: true,
        density: DENSITY,
      };
      writeFileSync(join(dir, "manifest.json"), JSON.stringify(manifest, null, 2) + "\n");
      count++;
    }
  }
}
console.log(`✓ Drew ${count} high-detail 1 × 1 buildings from ${HD_MODELS.length} models`);
