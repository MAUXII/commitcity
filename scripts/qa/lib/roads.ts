// Road audits on the render list, the way the city is drawn: where two road
// tiles meet, the pavement must carry on at the same width and height, a road
// must not open toward a tile with no road, and a dirt road must not turn a
// paved one into a junction (04.3 invariants, docs/visual-reviews/04.3.md).
import {
  type Orientation,
  type RenderItem,
  TILE_32,
  inverseOrientation,
  rotateTile,
  screenToWorld,
} from "../../../src/core/view";
import type { RgbaImage } from "../../../src/core/assets";
import type { Finding } from "./report";

type Image = RgbaImage;
type Bounds = { minX: number; minY: number; maxX: number; maxY: number };

const inside = (b: Bounds | undefined, w: { x: number; y: number }) =>
  !b || (w.x >= b.minX && w.x <= b.maxX && w.y >= b.minY && w.y <= b.maxY);

const LOWER: Record<string, Finding["severity"]> = { P0: "P1", P1: "P2", P2: "P3", P3: "P3" };

/** Number of bins along a tile edge; a bin is about 1 px of a 32 px tile edge at 1×. */
export const BINS = 32;
/** How far into the tile (fraction of the tile) the edge band reaches. */
const BAND = 0.06;
/** Carriageway: a bin whose opaque pixels average darker than this (kerbs, sidewalks and verges are lighter). */
const ASPHALT_LUM = 140;
/** Least share of a bin's pixels that must be opaque for it to count. */
const FILL = 0.5;

export interface EdgeProfile {
  /** First and last carriageway bin along the edge, or null when the edge is closed. */
  span: [number, number] | null;
}

const OFFSETS = [
  { x: 1, y: 0 },
  { x: 0, y: 1 },
  { x: -1, y: 0 },
  { x: 0, y: -1 },
] as const;

/** The carriageway across a sprite's edge toward view side `side` (as roadMask's bits). */
export function edgeProfile(
  png: Image,
  side: number,
  mode: "opaque" | "dark" = "dark",
): EdgeProfile {
  const total = new Array<number>(BINS).fill(0);
  const opaque = new Array<number>(BINS).fill(0);
  const lum = new Array<number>(BINS).fill(0);
  for (let py = 0; py < png.height; py++)
    for (let px = 0; px < png.width; px++) {
      const sx = (px + 0.5) / png.width;
      const sy = (py + 0.5) / png.height;
      const u = sx - 0.5 + sy;
      const v = sy - (sx - 0.5);
      if (u < 0 || u > 1 || v < 0 || v > 1) continue;
      if ([1 - u, 1 - v, u, v][side]! > BAND) continue;
      const t = side % 2 === 0 ? v : u;
      const bin = Math.min(BINS - 1, Math.floor(t * BINS));
      total[bin]!++;
      const i = (py * png.width + px) * 4;
      if (!png.data[i + 3]) continue;
      opaque[bin]!++;
      lum[bin]! += (png.data[i]! + png.data[i + 1]! + png.data[i + 2]!) / 3;
    }
  let first = -1;
  let last = -1;
  for (let b = 0; b < BINS; b++)
    if (
      total[b]! > 0 &&
      opaque[b]! / total[b]! >= FILL &&
      (mode === "opaque" || lum[b]! / opaque[b]! < ASPHALT_LUM)
    ) {
      if (first < 0) first = b;
      last = b;
    }
  // A closed edge may still show a few dark pixels (shadow, ruts): needs 4 bins.
  return { span: first >= 0 && last - first >= 3 ? [first, last] : null };
}

const DIRT = new Set(["track", "lane"]);
/**
 * Kinds drawn with sidewalks: the tile is opaque to its edges, so the
 * carriageway is measured by colour. Their crossings carry light zebra
 * markings at the edges, so seams at a junction are not measured.
 */
const SIDEWALK = new Set(["street", "residential"]);

/** Connections of a plain road key (`road/<kind>/<mask>[-endN]`), or null for fork pieces. */
function maskOf(key: string): number | null {
  const m = /^road\/[a-z]+\/(\d+)/.exec(key);
  return m ? Number(m[1]) : null;
}
const bits = (mask: number) =>
  (mask & 1) + ((mask >> 1) & 1) + ((mask >> 2) & 1) + ((mask >> 3) & 1);
const isFork = (key: string) => key.includes("/fork");

interface RoadAt {
  key: string;
  kind: string;
  world: { x: number; y: number };
  corners: [number, number, number, number];
}

/** Shared edge corners: indices into A's and B's corners for A's side s. */
const SHARED: [[number, number], [number, number]][] = [
  [
    [1, 2],
    [0, 3],
  ],
  [
    [3, 2],
    [0, 1],
  ],
  [
    [0, 3],
    [1, 2],
  ],
  [
    [0, 1],
    [3, 2],
  ],
];

export interface RoadAuditOptions {
  /** Width difference in bins tolerated at a seam. */
  widthTolerance?: number;
  /** Height difference in world pixels tolerated at a shared corner. */
  heightTolerance?: number;
  /** World bounds of the map: the camera's centre stays over it. */
  map?: Bounds;
  /** World bounds of the drawn land around the map; past it is the backdrop. */
  land?: Bounds;
}

/** Every road seam problem of one orientation of a city. */
export function auditRoads(
  roads: readonly RenderItem[],
  o: Orientation,
  tiles: ReadonlyMap<string, Image>,
  options: RoadAuditOptions = {},
): Finding[] {
  const widthTolerance = options.widthTolerance ?? 2;
  const heightTolerance = options.heightTolerance ?? 1;
  const back = inverseOrientation(o);
  const at = new Map<string, RoadAt>();
  for (const r of roads) {
    const v = screenToWorld({ x: r.screenX, y: r.screenY }, TILE_32);
    const view = { x: Math.round(v.x), y: Math.round(v.y) };
    at.set(`${view.x},${view.y}`, {
      key: r.textureKey,
      kind: r.textureKey.split("/")[1] ?? "street",
      world: rotateTile(view, back),
      corners: r.corners ?? [0, 0, 0, 0],
    });
  }
  const profiles = new Map<string, EdgeProfile>();
  const profile = (key: string, side: number): EdgeProfile | undefined => {
    const id = `${key}@${side}`;
    let p = profiles.get(id);
    if (p) return p;
    const png = tiles.get(key);
    if (!png) return undefined;
    const kind = key.split("/")[1] ?? "street";
    profiles.set(id, (p = edgeProfile(png, side, SIDEWALK.has(kind) ? "dark" : "opaque")));
    return p;
  };

  const findings: Finding[] = [];
  const seen = new Set<string>();
  for (const [k, a] of at) {
    const [x, y] = k.split(",").map(Number) as [number, number];
    for (let s = 0; s < 4; s++) {
      const off = OFFSETS[s]!;
      const nk = `${x + off.x},${y + off.y}`;
      const b = at.get(nk);
      const pa = profile(a.key, s);
      if (!pa) {
        if (s === 0)
          findings.push({
            check: "road-art",
            severity: "P1",
            message: `no sprite for ${a.key}`,
            world: a.world,
            o,
          });
        continue;
      }
      if (!b) {
        // Opening toward a tile with no road at all.
        if (pa.span)
          findings.push({
            check: "road-open-end",
            severity: "P1",
            message: `${a.key} opens toward side ${s}, where there is no road`,
            world: a.world,
            o,
            detail: { key: a.key, side: s },
          });
        continue;
      }
      const pair = [k, nk].sort().join("|");
      if (seen.has(pair)) continue;
      seen.add(pair);
      const pb = profile(b.key, (s + 2) % 4);
      if (!pb) continue;
      const aDirt = DIRT.has(a.kind);
      const bDirt = DIRT.has(b.kind);
      // Height: the two tiles' surfaces meet along their shared edge.
      const [ia, ib] = SHARED[s]!;
      const dh = Math.max(
        Math.abs(a.corners[ia[0]]! - b.corners[ib[0]]!),
        Math.abs(a.corners[ia[1]]! - b.corners[ib[1]]!),
      );
      if (dh > heightTolerance && (pa.span || pb.span))
        findings.push({
          check: "road-height-step",
          // A rut track over a terrace edge shows less than asphalt with lines.
          severity: aDirt && bDirt ? "P2" : "P1",
          message: `${a.key} and ${b.key} meet ${dh} px apart in height`,
          world: a.world,
          o,
          detail: { a: a.key, b: b.key, side: s, step: dh },
        });
      if (aDirt !== bDirt) {
        // A dirt road meets a paved one at its edge; the paved tile stays closed.
        const paved = aDirt ? pb : pa;
        const pavedKey = aDirt ? b.key : a.key;
        if (paved.span)
          findings.push({
            check: "road-dirt-junction",
            severity: "P1",
            message: `${pavedKey} opens toward a dirt road: the paved road changes shape there`,
            world: aDirt ? b.world : a.world,
            o,
            detail: { paved: pavedKey, dirt: aDirt ? a.key : b.key },
          });
        continue;
      }
      if (!pa.span && !pb.span) continue; // two closed edges side by side
      // Inside a fork the carriageways cross tile edges at a slant; the fork
      // drawings have their own pixel test (scripts/import/road-forks.test.ts).
      if (isFork(a.key) && isFork(b.key)) continue;
      if (!pa.span || !pb.span) {
        findings.push({
          check: "road-one-sided",
          severity: "P1",
          message: `${pa.span ? a.key : b.key} opens toward ${pa.span ? b.key : a.key}, which is closed on that side`,
          world: a.world,
          o,
          detail: { a: a.key, b: b.key, side: s },
        });
        continue;
      }
      if (SIDEWALK.has(a.kind) || SIDEWALK.has(b.kind)) {
        const junction = (key: string) => {
          const m = maskOf(key);
          return m === null || bits(m) >= 3;
        };
        if (junction(a.key) || junction(b.key)) continue;
      }
      const dFirst = Math.abs(pa.span[0] - pb.span[0]);
      const dLast = Math.abs(pa.span[1] - pb.span[1]);
      const step = Math.max(dFirst, dLast);
      if (step > widthTolerance) {
        const wa = pa.span[1] - pa.span[0] + 1;
        const wb = pb.span[1] - pb.span[0] + 1;
        const kindChange = a.kind !== b.kind;
        findings.push({
          check: "road-width-step",
          // A change of road kind may change width on purpose (a sidewalk taper,
          // a lane joining a track); within one kind it may not.
          severity: kindChange ? "P3" : "P1",
          message: `${a.key} (${wa}) meets ${b.key} (${wb}) with a ${step}-bin step${kindChange ? " (road kind changes)" : ""}`,
          world: a.world,
          o,
          detail: { a: a.key, b: b.key, side: s, widthA: wa, widthB: wb, step },
        });
      }
    }
  }
  // Where the player can look: the camera's centre stays over the map, so the
  // land around it shows only at the screen's edge, and the backdrop beyond it
  // only far off. Findings there count one and two levels lower.
  for (const f of findings) {
    if (!f.world || inside(options.map, f.world)) continue;
    const backdrop = !inside(options.land, f.world);
    f.severity = backdrop ? LOWER[LOWER[f.severity]!]! : LOWER[f.severity]!;
    f.message += backdrop ? " (backdrop)" : " (outside the map)";
  }
  return findings;
}
