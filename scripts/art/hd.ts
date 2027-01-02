// A small path-free renderer for high-detail building sprites (density 2,
// ART_DIRECTION.md §4.4), in the look of the pre-rendered pak128 buildings the
// city imports: materials in free colours with texture, soft light from the
// upper left, cast shadows on the lot, ambient darkening near the ground, and
// 2 × 2 supersampled edges kept to hard alpha.
//
// World axes are those of solids.ts: u to the lower right, v to the lower left,
// z up, 16 units per tile side. Screen x = W/2 + u − v, y = top + (u + v)/2 − z,
// times the density.
import { overlayColor } from "../../src/core/assets/lights";
import { hash53 } from "../../src/core/random";

export type Vec = readonly [number, number, number];
export type RGB = readonly [number, number, number];

export type HdSolid =
  | { kind: "convex"; planes: { n: Vec; d: number }[] }
  | { kind: "cylinder"; cu: number; cv: number; r: number; z0: number; z1: number }
  | { kind: "sphere"; cu: number; cv: number; cz: number; r: number; zMin: number };

export interface Surface {
  /** World point and unit normal. */
  p: Vec;
  n: Vec;
  /** For vertical walls: position along the wall from its back end, and which wall. */
  wall: { s: number; side: "left" | "right" | "back" } | null;
}

/** Albedo of a surface point; may also mark the point as glowing (no shading). */
export type Paint = (s: Surface) => RGB | { color: RGB; emissive?: boolean; gloss?: number };

export interface HdPart {
  solid: HdSolid;
  paint: Paint;
  /** Does not cast shadows (ground, glass panes). */
  noShadow?: boolean;
}

/**
 * The window pane a paint is drawing, if any: a paint that draws glass sets
 * `key` to name the pane (one room's window), so renderHd can hand back exactly
 * which pixels are which window and the city can light them at night. Reset
 * before every sample.
 */
export const PANE: { key: string | null } = { key: null };

export const noise = (...parts: (string | number)[]) => hash53(parts.join(":")) / 2 ** 53;

const dot = (a: Vec, b: Vec) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
const norm = (a: Vec): Vec => {
  const l = Math.hypot(a[0], a[1], a[2]);
  return [a[0] / l, a[1] / l, a[2] / l];
};

/** Nearest hit of the ray o + t·d (t > eps) with a solid, with its outward normal. */
function hit(solid: HdSolid, o: Vec, d: Vec): { t: number; n: Vec } | null {
  const EPS = 1e-4;
  if (solid.kind === "convex") {
    let t0 = -Infinity;
    let t1 = Infinity;
    let n0: Vec | null = null;
    for (const { n, d: k } of solid.planes) {
      const denom = dot(n, d);
      const dist = k - dot(n, o);
      if (Math.abs(denom) < 1e-12) {
        if (dist < 0) return null;
        continue;
      }
      const t = dist / denom;
      if (denom < 0) {
        if (t > t0) {
          t0 = t;
          n0 = n;
        }
      } else if (t < t1) t1 = t;
      if (t0 > t1) return null;
    }
    if (n0 === null || t0 <= EPS) return null;
    return { t: t0, n: norm(n0) };
  }
  if (solid.kind === "cylinder") {
    const { cu, cv, r, z0, z1 } = solid;
    let best: { t: number; n: Vec } | null = null;
    const a = d[0] * d[0] + d[1] * d[1];
    if (a > 1e-12) {
      const ou = o[0] - cu;
      const ov = o[1] - cv;
      const b = 2 * (ou * d[0] + ov * d[1]);
      const c = ou * ou + ov * ov - r * r;
      const disc = b * b - 4 * a * c;
      if (disc >= 0) {
        const t = (-b - Math.sqrt(disc)) / (2 * a);
        const z = o[2] + t * d[2];
        if (t > EPS && z >= z0 && z <= z1) best = { t, n: norm([ou + t * d[0], ov + t * d[1], 0]) };
      }
    }
    // Top cap (seen from above) and bottom cap.
    for (const [zc, nz] of [
      [z1, 1],
      [z0, -1],
    ] as const) {
      if (Math.abs(d[2]) < 1e-12) continue;
      const t = (zc - o[2]) / d[2];
      if (t <= EPS || (best && t >= best.t) || d[2] * nz > 0) continue;
      const u = o[0] + t * d[0] - cu;
      const v = o[1] + t * d[1] - cv;
      if (u * u + v * v <= r * r) best = { t, n: [0, 0, nz] };
    }
    return best;
  }
  const { cu, cv, cz, r, zMin } = solid;
  const oc: Vec = [o[0] - cu, o[1] - cv, o[2] - cz];
  const b = 2 * dot(oc, d);
  const c = dot(oc, oc) - r * r;
  const a = dot(d, d);
  const disc = b * b - 4 * a * c;
  if (disc < 0) return null;
  for (const t of [(-b - Math.sqrt(disc)) / (2 * a), (-b + Math.sqrt(disc)) / (2 * a)]) {
    if (t <= EPS) continue;
    const z = o[2] + t * d[2];
    if (z < zMin) continue;
    return { t, n: norm([oc[0] + t * d[0], oc[1] + t * d[1], oc[2] + t * d[2]]) };
  }
  return null;
}

/** Direction towards the light: from the upper left of the screen (+v, up). */
export const TO_LIGHT: Vec = norm([-0.3, 0.75, 0.95]);
const VIEW: Vec = norm([-1, -1, -1]);

export interface RenderOptions {
  tiles: number;
  /** Sprite pixels per world unit (2). */
  density: number;
  /** Supersampling per sprite pixel side. */
  samples: number;
  /** World units of height to leave room for. */
  height: number;
  /**
   * Quarter turns of the model about the footprint's centre, each taking its +x
   * side to +y (view 0 → 1). Camera and light stay fixed, so every view keeps the
   * light from the upper left (ART_DIRECTION.md §5, §8).
   */
  turn?: number;
  /**
   * Darkening of pixels just behind a nearer edge (eaves over a wall, a post
   * before a porch, a chimney against its roof): 1 keeps them, 0.8 draws a
   * crisp contact line like the pre-rendered set's. Default 1.
   */
  edges?: number;
}

/**
 * Renders parts into RGBA at `density`, the footprint diamond on the bottom rows
 * of a canvas `tiles × 32 × density` wide. Pixels covered by at least half their
 * samples are opaque, with the samples' average colour.
 */
export function renderHd(parts: readonly HdPart[], opt: RenderOptions) {
  const { tiles, density, samples } = opt;
  const width = tiles * 32 * density;
  const diamondTop = opt.height; // world units above the footprint's top vertex
  const height = Math.ceil((tiles * 16 + diamondTop) * density);
  const data = new Uint8Array(width * height * 4);
  const shadowParts = parts.filter((p) => !p.noShadow);
  // World to model: undo the turn about the footprint's centre.
  const turn = (((opt.turn ?? 0) % 4) + 4) % 4;
  const centre = tiles * 8;
  const toModel = (v: Vec, point: boolean): Vec => {
    let [x, y] = point ? [v[0] - centre, v[1] - centre] : [v[0], v[1]];
    for (let i = 0; i < turn; i++) [x, y] = [y, -x];
    return point ? [x + centre, y + centre, v[2]] : [x, y, v[2]];
  };
  const view = toModel(VIEW, false);
  const light = toModel(TO_LIGHT, false);

  let lastDepth = 0;
  let lastPane: string | null = null;
  const trace = (x: number, y: number): RGB | null => {
    // Screen offset in world units from the footprint's top vertex.
    const o: Vec = toModel([x / 2 + 500, -x / 2 + 500, -y + 500], true);
    let best: { t: number; n: Vec; part: HdPart } | null = null;
    for (const part of parts) {
      const h = hit(part.solid, o, view);
      if (h && (!best || h.t < best.t - 1e-6)) best = { ...h, part };
    }
    if (!best) return null;
    lastDepth = best.t;
    lastPane = null;
    const p: Vec = [o[0] + best.t * view[0], o[1] + best.t * view[1], o[2] + best.t * view[2]];
    const n = best.n;
    // Walls facing ±x are painted like the right wall, ±y like the left one, so a
    // turned model shows windows (and a back door) on its far walls too.
    const wall =
      Math.abs(n[2]) < 0.05
        ? Math.abs(n[0]) > 0.9
          ? { s: p[1], side: "right" as const }
          : Math.abs(n[1]) > 0.9
            ? { s: p[0], side: "left" as const }
            : null
        : null;
    PANE.key = null;
    const painted = best.part.paint({ p, n, wall });
    // Walls on two sides may reuse a pane name: keep them apart.
    lastPane = PANE.key === null ? null : `${PANE.key}|${wall?.side ?? "-"}`;
    const { color, emissive, gloss } = Array.isArray(painted)
      ? { color: painted as RGB, emissive: false, gloss: 0 }
      : (painted as { color: RGB; emissive?: boolean; gloss?: number });
    if (emissive) return color;
    const lambert = Math.max(0, dot(n, light));
    let lit = 1;
    if (lambert > 0) {
      const from: Vec = [p[0] + n[0] * 0.02, p[1] + n[1] * 0.02, p[2] + n[2] * 0.02];
      for (const part of shadowParts)
        if (part !== best.part || part.solid.kind !== "convex")
          if (hit(part.solid, from, light)) {
            lit = 0;
            break;
          }
    }
    // Ambient darkening near the ground and on lower walls.
    const ao = n[2] > 0.9 ? 1 : 1 - 0.22 * Math.exp(-Math.max(0, p[2]) / 2.5);
    const sky = 0.08 * (n[2] + 1);
    let k = (0.5 + 0.55 * lambert * lit + sky) * ao;
    if (lit === 0 && n[2] > 0.9) k *= 0.92;
    const spec = gloss ? gloss * Math.max(0, n[2] * 0.3 + dot(n, light)) ** 8 * 120 : 0;
    return [color[0] * k + spec, color[1] * k + spec, color[2] * k + spec];
  };

  const depth = new Float32Array(width * height).fill(Infinity);
  // The lights overlay: each pane's pixels in its own colour (overlayColor), where
  // at least half the pixel's samples saw that pane.
  const lights = new Uint8Array(width * height * 4);
  const paneIds = new Map<string, number>();
  const seen = new Map<string, number>();
  for (let py = 0; py < height; py++)
    for (let px = 0; px < width; px++) {
      let r = 0;
      let g = 0;
      let b = 0;
      let n = 0;
      let t = 0;
      seen.clear();
      for (let sy = 0; sy < samples; sy++)
        for (let sx = 0; sx < samples; sx++) {
          const x = (px + (sx + 0.5) / samples) / density - tiles * 16;
          const y = (py + (sy + 0.5) / samples) / density - diamondTop;
          const c = trace(x, y);
          if (!c) continue;
          t += lastDepth;
          if (lastPane !== null) seen.set(lastPane, (seen.get(lastPane) ?? 0) + 1);
          r += c[0];
          g += c[1];
          b += c[2];
          n++;
        }
      if (n * 2 < samples * samples) continue;
      const i = (py * width + px) * 4;
      data[i] = clamp(r / n);
      data[i + 1] = clamp(g / n);
      data[i + 2] = clamp(b / n);
      data[i + 3] = 255;
      depth[py * width + px] = t / n;
      for (const [key, count] of seen)
        if (count * 2 >= samples * samples) {
          let id = paneIds.get(key);
          if (id === undefined) paneIds.set(key, (id = paneIds.size + 1));
          lights.set([...overlayColor(id), 255], i);
          break;
        }
    }
  const edges = opt.edges ?? 1;
  if (edges < 1) {
    // A pixel whose neighbour above or to the left is clearly nearer lies just
    // behind an edge: shade it, reading the edge out like a drawn line.
    const GAP = 1.5 * Math.sqrt(3);
    const dark = new Uint8Array(width * height);
    for (let py = 1; py < height; py++)
      for (let px = 1; px < width - 1; px++) {
        const k = py * width + px;
        if (depth[k] === Infinity) continue;
        const d = depth[k]!;
        if (depth[k - width]! < d - GAP || depth[k - 1]! < d - GAP || depth[k + 1]! < d - GAP)
          dark[k] = 1;
      }
    for (let k = 0; k < width * height; k++)
      if (dark[k])
        for (let c = 0; c < 3; c++) data[k * 4 + c] = Math.round(data[k * 4 + c]! * edges);
  }
  return { width, height, data, lights, panes: paneIds.size };
}

const clamp = (v: number) => Math.max(0, Math.min(255, Math.round(v)));

// Shapes, in world units (16 per tile) -------------------------------------------

export function hbox(
  u0: number,
  v0: number,
  z0: number,
  u1: number,
  v1: number,
  z1: number,
): HdSolid {
  return {
    kind: "convex",
    planes: [
      { n: [1, 0, 0], d: u1 },
      { n: [-1, 0, 0], d: -u0 },
      { n: [0, 1, 0], d: v1 },
      { n: [0, -1, 0], d: -v0 },
      { n: [0, 0, 1], d: z1 },
      { n: [0, 0, -1], d: -z0 },
    ],
  };
}

/** A gable roof over (u0, v0)–(u1, v1) from z0, rising `rise`; the ridge runs along `axis`. */
export function hgable(
  u0: number,
  v0: number,
  u1: number,
  v1: number,
  z0: number,
  rise: number,
  axis: "u" | "v",
): HdSolid {
  const planes = [
    ...(hbox(u0, v0, z0, u1, v1, z0 + rise) as { planes: { n: Vec; d: number }[] }).planes,
  ];
  if (axis === "u") {
    const half = (v1 - v0) / 2;
    const mid = v0 + half;
    planes.push(plane([0, rise / half, 1], [u0, mid, z0 + rise]));
    planes.push(plane([0, -rise / half, 1], [u0, mid, z0 + rise]));
  } else {
    const half = (u1 - u0) / 2;
    const mid = u0 + half;
    planes.push(plane([rise / half, 0, 1], [mid, v0, z0 + rise]));
    planes.push(plane([-rise / half, 0, 1], [mid, v0, z0 + rise]));
  }
  return { kind: "convex", planes };
}

/** A hip roof: slopes on all four sides, rising `rise`; `ridge` is the inset of the hips. */
export function hhip(
  u0: number,
  v0: number,
  u1: number,
  v1: number,
  z0: number,
  rise: number,
): HdSolid {
  const planes = [
    ...(hbox(u0, v0, z0, u1, v1, z0 + rise) as { planes: { n: Vec; d: number }[] }).planes,
  ];
  const hu = (u1 - u0) / 2;
  const hv = (v1 - v0) / 2;
  const s = rise / Math.min(hu, hv);
  const top: Vec = [u0 + hu, v0 + hv, z0 + rise];
  // Each slope passes through the eave line at its side.
  planes.push(plane([s, 0, 1], [u1, top[1], z0]));
  planes.push(plane([-s, 0, 1], [u0, top[1], z0]));
  planes.push(plane([0, s, 1], [top[0], v1, z0]));
  planes.push(plane([0, -s, 1], [top[0], v0, z0]));
  return { kind: "convex", planes };
}

/**
 * A gable roof whose ridge runs along `axis` at fraction `t` across the span
 * (0.5 is `hgable`; 0 or 1 is a mono-pitch shed roof, high along that edge).
 */
export function hgableAt(
  u0: number,
  v0: number,
  u1: number,
  v1: number,
  z0: number,
  rise: number,
  axis: "u" | "v",
  t: number,
): HdSolid {
  const planes = [
    ...(hbox(u0, v0, z0, u1, v1, z0 + rise) as { planes: { n: Vec; d: number }[] }).planes,
  ];
  const [a0, a1] = axis === "u" ? [v0, v1] : [u0, u1];
  const ridge = a0 + (a1 - a0) * t;
  const at = (r: number): Vec => (axis === "u" ? [u0, r, z0 + rise] : [r, v0, z0 + rise]);
  const n = (k: number): Vec => (axis === "u" ? [0, k, 1] : [k, 0, 1]);
  if (ridge - a0 > 1e-6) planes.push(plane(n(-rise / (ridge - a0)), at(ridge)));
  if (a1 - ridge > 1e-6) planes.push(plane(n(rise / (a1 - ridge)), at(ridge)));
  return { kind: "convex", planes };
}

/**
 * The two pieces of a gambrel (barn) roof over the box: steep lower slopes up
 * to `knee`, then a shallow gable rising `rise` more. The ridge runs along `axis`.
 */
export function hgambrel(
  u0: number,
  v0: number,
  u1: number,
  v1: number,
  z0: number,
  knee: number,
  rise: number,
  axis: "u" | "v",
): [HdSolid, HdSolid] {
  // Lower slopes come in 28% of the half-span over the knee height.
  const inset = (axis === "u" ? v1 - v0 : u1 - u0) * 0.14;
  const steep = hgable(u0, v0, u1, v1, z0, knee * (0.5 / 0.14), axis) as {
    kind: "convex";
    planes: { n: Vec; d: number }[];
  };
  const lower: HdSolid = {
    kind: "convex",
    planes: [...steep.planes, { n: [0, 0, 1], d: z0 + knee }],
  };
  const upper =
    axis === "u"
      ? hgable(u0, v0 + inset, u1, v1 - inset, z0 + knee, rise, axis)
      : hgable(u0 + inset, v0, u1 - inset, v1, z0 + knee, rise, axis);
  return [lower, upper];
}

/** Plane through `at` with normal `n` (normalised), as n·p ≤ d. */
function plane(n: Vec, at: Vec) {
  const m = norm(n);
  return { n: m, d: dot(m, at) };
}

export function hcyl(cu: number, cv: number, r: number, z0: number, z1: number): HdSolid {
  return { kind: "cylinder", cu, cv, r, z0, z1 };
}

export function hsphere(cu: number, cv: number, cz: number, r: number, zMin = -Infinity): HdSolid {
  return { kind: "sphere", cu, cv, cz, r, zMin };
}

/** A pyramid over the box, rising to a point. */
export function hpyramid(u0: number, v0: number, u1: number, v1: number, z0: number, rise: number) {
  return hhip(u0, v0, u1, v1, z0, rise);
}

// Colour helpers -----------------------------------------------------------------

export const rgb = (hex: string): RGB => [
  parseInt(hex.slice(0, 2), 16),
  parseInt(hex.slice(2, 4), 16),
  parseInt(hex.slice(4, 6), 16),
];
export const mul = (c: RGB, k: number): RGB => [c[0] * k, c[1] * k, c[2] * k];
export const mix = (a: RGB, b: RGB, t: number): RGB => [
  a[0] + (b[0] - a[0]) * t,
  a[1] + (b[1] - a[1]) * t,
  a[2] + (b[2] - a[2]) * t,
];
