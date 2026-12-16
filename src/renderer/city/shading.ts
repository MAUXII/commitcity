import { type RenderItem, type TileSize, screenToWorld } from "@/core/view";

/**
 * Light on the hills (ADR: the renderer may shade, the art stays flat-lit). Each
 * corner of the ground gets a light from the slope around it, light coming from
 * the upper left; the light is then spread smoothly over each tile between its
 * corners, the way 3D terrain is Gouraud-shaded, so a hillside brightens and
 * darkens gradually instead of tile by tile. The result is painted per chunk as
 * two overlays drawn over the ground: one multiplied (shade), one added (light).
 */
export interface Shading {
  /** Light of the ground drawn by `items` (one chunk's), or null where it is all flat. */
  paint(items: readonly RenderItem[]): {
    left: number;
    top: number;
    shade: ImageData;
    light: ImageData | null;
  } | null;
}

/** How much a rise of one world pixel per tile brightens or darkens, along view x and y. */
const ALONG_X = 0.045;
const ALONG_Y = 0.018;
const DARKEST = 0.7;
const BRIGHTEST = 1.22;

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
        x0 = Math.min(x0, i.screenX - w2 - 1);
        x1 = Math.max(x1, i.screenX + w2 + 1);
        y0 = Math.min(y0, i.screenY - Math.max(0, ...(i.corners ?? [0])) - 1);
        y1 = Math.max(y1, i.screenY + tile.height + 1);
      }
      const left = Math.floor(x0);
      const top = Math.floor(y0);
      const width = Math.ceil(x1) - left;
      const height = Math.ceil(y1) - top;
      // Light per pixel, NaN where no ground is drawn (the overlay must stay
      // clear there, or blending would paint over the neighbouring chunk); the
      // items come back to front.
      const buffer = new Float32Array(width * height).fill(NaN);
      let lit = false;
      for (const item of items) {
        const { x, y } = viewOf(item);
        const [t, r, b, l] = item.corners ?? [0, 0, 0, 0];
        const sx = item.screenX - left;
        const sy = item.screenY - top;
        const flat = !item.corners;
        const lt = flat ? 1 : lightAt(x, y);
        const lr = flat ? 1 : lightAt(x + 1, y);
        const lb = flat ? 1 : lightAt(x + 1, y + 1);
        const ll = flat ? 1 : lightAt(x, y + 1);
        if (lt !== 1 || lr !== 1 || lb !== 1 || ll !== 1) lit = true;
        const T = [sx, sy - t, lt] as const;
        const R = [sx + w2, sy + tile.height / 2 - r, lr] as const;
        const B = [sx, sy + tile.height - b, lb] as const;
        const L = [sx - w2, sy + tile.height / 2 - l, ll] as const;
        triangle(buffer, width, height, T, R, B);
        triangle(buffer, width, height, T, B, L);
      }
      if (!lit) return null;
      const shade = new ImageData(width, height);
      let bright = false;
      for (let i = 0; i < buffer.length; i++) {
        const v = buffer[i]!;
        // Only where the light changes: a gap between two ground sprites stays
        // clear instead of turning black under the multiply.
        if (!(Math.abs(v - 1) > 0.004)) continue;
        const g = Math.round(255 * Math.min(1, v));
        shade.data[i * 4] = g;
        shade.data[i * 4 + 1] = g;
        shade.data[i * 4 + 2] = g;
        shade.data[i * 4 + 3] = 255;
        if (v > 1) bright = true;
      }
      let light: ImageData | null = null;
      if (bright) {
        light = new ImageData(width, height);
        for (let i = 0; i < buffer.length; i++) {
          if (!(buffer[i]! > 1)) continue;
          const g = Math.round(255 * (buffer[i]! - 1) * 0.6);
          light.data[i * 4] = g;
          light.data[i * 4 + 1] = g;
          light.data[i * 4 + 2] = g;
          light.data[i * 4 + 3] = 255;
        }
      }
      return { left, top, shade, light };
    },
  };
}

type Vertex = readonly [x: number, y: number, light: number];

/** Fills a triangle's pixels (by their centers) with its corners' light, interpolated. */
function triangle(
  buffer: Float32Array,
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
  for (let py = minY; py <= maxY; py++)
    for (let px = minX; px <= maxX; px++) {
      const x = px + 0.5;
      const y = py + 0.5;
      const w0 = ((b[0] - x) * (c[1] - y) - (c[0] - x) * (b[1] - y)) / area;
      const w1 = ((c[0] - x) * (a[1] - y) - (a[0] - x) * (c[1] - y)) / area;
      const w2 = 1 - w0 - w1;
      const slack = 1e-9;
      if (w0 < -slack || w1 < -slack || w2 < -slack) continue;
      buffer[py * width + px] = w0 * a[2] + w1 * b[2] + w2 * c[2];
    }
}
