import { type RenderItem, type TileSize, screenToWorld } from "@/core/view";

/**
 * Light on the hills (ADR: the renderer may shade, the art stays flat-lit). Each
 * corner of the ground gets a light from the slope around it, light coming from
 * the upper left; the light is then spread smoothly over each tile between its
 * corners, the way 3D terrain is Gouraud-shaded, so a hillside brightens and
 * darkens gradually instead of tile by tile. The result is painted per chunk as
 * one overlay drawn over the ground.
 */
export interface Shading {
  /** Light of the ground drawn by `items` (one chunk's), or null where it is all flat. */
  paint(items: readonly RenderItem[]): {
    left: number;
    top: number;
    /** Drawn over the ground with normal blending. */
    shade: ImageData;
  } | null;
}

/** How much a rise of one world pixel per tile brightens or darkens, along view x and y. */
const ALONG_X = 0.06;
const ALONG_Y = 0.025;
const DARKEST = 0.64;
const BRIGHTEST = 1.26;
/** Colour of the sunlight on slopes facing the light, and how strongly it shows. */
const SUN = [255, 246, 206];
const SUN_STRENGTH = 1.2;

export function shading(ground: readonly RenderItem[], tile: TileSize): Shading {
  // Heights of the ground's corners, by view vertex.
  const heights = new Map<number, number>();
  const vkey = (x: number, y: number) => (x + 8192) * 16384 + (y + 8192);
  const viewOf = (item: RenderItem) => {
    const p = screenToWorld({ x: item.screenX, y: item.screenY }, tile);
    return { x: Math.round(p.x), y: Math.round(p.y) };
  };
  for (const item of ground) {
    if (!item.corners) continue;
    const { x, y } = viewOf(item);
    const [t, r, b, l] = item.corners;
    heights.set(vkey(x, y), t);
    heights.set(vkey(x + 1, y), r);
    heights.set(vkey(x + 1, y + 1), b);
    heights.set(vkey(x, y + 1), l);
  }
  const h = (x: number, y: number) => heights.get(vkey(x, y)) ?? 0;
  /** View tiles that are sloped (a tile's key is its top vertex's). */
  const sloped = new Set<number>();
  for (const item of ground)
    if (item.corners) {
      const { x, y } = viewOf(item);
      sloped.add(vkey(x, y));
    }
  /** A flat tile beside no slope stays clear: no light, no slope reaching into it. */
  const lone = (x: number, y: number) => {
    for (let dy = -1; dy <= 1; dy++)
      for (let dx = -1; dx <= 1; dx++) if (sloped.has(vkey(x + dx, y + dy))) return false;
    return true;
  };
  const lights = new Map<number, number>();
  /** Light at a vertex from the slope over two vertices each way. */
  const lightAt = (x: number, y: number) => {
    const k = vkey(x, y);
    let v = lights.get(k);
    if (v === undefined) {
      let gx = 0;
      let gy = 0;
      for (let d = -1; d <= 1; d++) {
        const w = d === 0 ? 2 : 1;
        gx += w * (h(x + 1, y + d) - h(x - 1, y + d) + (h(x + 2, y + d) - h(x - 2, y + d)) / 2);
        gy += w * (h(x + d, y + 1) - h(x + d, y - 1) + (h(x + d, y + 2) - h(x + d, y - 2)) / 2);
      }
      // Each sum is about 4 × 4 = 16 times the rise per tile.
      v = 1 + (ALONG_X * gx + ALONG_Y * gy) / 16;
      v = Math.max(DARKEST, Math.min(BRIGHTEST, v));
      lights.set(k, v);
    }
    return v;
  };

  return {
    paint(items) {
      if (!items.some((i) => i.corners)) return null;
      const w2 = tile.width / 2;
      let x0 = Infinity;
      let y0 = Infinity;
      let x1 = -Infinity;
      let y1 = -Infinity;
      for (const i of items) {
        x0 = Math.min(x0, i.screenX - w2 - 2);
        x1 = Math.max(x1, i.screenX + w2 + 2);
        y0 = Math.min(y0, i.screenY - Math.max(0, ...(i.corners ?? [0])) - 2);
        y1 = Math.max(y1, i.screenY + tile.height + 2);
      }
      const left = Math.floor(x0);
      const top = Math.floor(y0);
      const width = Math.ceil(x1) - left;
      const height = Math.ceil(y1) - top;
      // The overlay, written as each tile's light is rasterized, back to front:
      // pixels no ground covers stay clear (or blending would paint over the
      // neighbouring chunk). One overlay in normal blending: black at 1 - light
      // where the ground is in shade (the ground times the light, as a multiply
      // would give), warm sunlight where it faces the light. Blend modes are
      // avoided: switching between multiply and add inside a cached chunk left
      // black hairlines.
      const shade = new ImageData(width, height);
      const pixels = new Uint32Array(shade.data.buffer);
      let lit = false;
      for (const item of items) {
        const { x, y } = viewOf(item);
        if (!item.corners && lone(x, y)) continue;
        const [t, r, b, l] = item.corners ?? [0, 0, 0, 0];
        const sx = item.screenX - left;
        const sy = item.screenY - top;
        // A terrace is level: no light from the slopes around it.
        const c = item.corners;
        const flat = !c || (c[0] === c[1] && c[1] === c[2] && c[2] === c[3]);
        const lt = flat ? 1 : lightAt(x, y);
        const lr = flat ? 1 : lightAt(x + 1, y);
        const lb = flat ? 1 : lightAt(x + 1, y + 1);
        const ll = flat ? 1 : lightAt(x, y + 1);
        if (lt !== 1 || lr !== 1 || lb !== 1 || ll !== 1) lit = true;
        // Pushed out as far as the slope's mesh reaches past its diamond
        // (CityRenderer.slopeMesh): ground a tile draws over its neighbour in
        // another chunk is lit as well, instead of leaving an unlit hairline.
        const e = flat ? 0 : 2;
        const T = [sx, sy - t - e, lt] as const;
        const R = [sx + w2 + e, sy + tile.height / 2 - r, lr] as const;
        const B = [sx, sy + tile.height - b + e, lb] as const;
        const L = [sx - w2 - e, sy + tile.height / 2 - l, ll] as const;
        triangle(pixels, width, height, T, R, B);
        triangle(pixels, width, height, T, B, L);
      }
      if (!lit) return null;
      return { left, top, shade };
    },
  };
}

type Vertex = readonly [x: number, y: number, light: number];

/** Overlay pixels (RGBA in memory order) by light, in steps of 1 / LEVELS. */
const LEVELS = 4096;
const COLOURS = (() => {
  const out = new Uint32Array(Math.ceil(BRIGHTEST * LEVELS) + 1);
  const bytes = new Uint8Array(4);
  const word = new Uint32Array(bytes.buffer);
  for (let i = 0; i < out.length; i++) {
    const v = i / LEVELS;
    bytes.fill(0);
    if (!(Math.abs(v - 1) > 0.004)) continue;
    if (v < 1) bytes[3] = Math.round(255 * (1 - v));
    else {
      bytes.set(SUN);
      bytes[3] = Math.round(255 * Math.min(1, (v - 1) * SUN_STRENGTH));
    }
    out[i] = word[0]!;
  }
  return out;
})();

/** Fills a triangle's pixels (by their centers) with its corners' light, interpolated. */
function triangle(
  pixels: Uint32Array,
  width: number,
  height: number,
  a: Vertex,
  b: Vertex,
  c: Vertex,
) {
  const area = (b[0] - a[0]) * (c[1] - a[1]) - (c[0] - a[0]) * (b[1] - a[1]);
  if (area === 0) return;
  // Pixels whose centers lie inside or on an edge: triangles sharing an edge leave no gap.
  const minX = Math.max(0, Math.floor(Math.min(a[0], b[0], c[0]) - 0.5));
  const maxX = Math.min(width - 1, Math.ceil(Math.max(a[0], b[0], c[0]) + 0.5));
  const minY = Math.max(0, Math.floor(Math.min(a[1], b[1], c[1]) - 0.5));
  const maxY = Math.min(height - 1, Math.ceil(Math.max(a[1], b[1], c[1]) + 0.5));
  // Barycentric weights change by a constant step along a row.
  const d0 = (b[1] - c[1]) / area;
  const d1 = (c[1] - a[1]) / area;
  const slack = 1e-9;
  for (let py = minY; py <= maxY; py++) {
    const y = py + 0.5;
    const x = minX + 0.5;
    let w0 = ((b[0] - x) * (c[1] - y) - (c[0] - x) * (b[1] - y)) / area;
    let w1 = ((c[0] - x) * (a[1] - y) - (a[0] - x) * (c[1] - y)) / area;
    for (let px = minX, o = py * width + minX; px <= maxX; px++, o++, w0 += d0, w1 += d1) {
      const w2 = 1 - w0 - w1;
      if (w0 < -slack || w1 < -slack || w2 < -slack) continue;
      const v = w0 * a[2] + w1 * b[2] + w2 * c[2];
      pixels[o] = COLOURS[Math.round(v * LEVELS)]!;
    }
  }
}
