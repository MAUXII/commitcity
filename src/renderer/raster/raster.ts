// Software drawing for pictures made on the server (link previews), where there
// is no WebGL. Pure TypeScript: no PixiJS, no DOM.

/** An RGBA pixel buffer, 4 bytes per pixel, rows top to bottom. */
export interface Raster {
  width: number;
  height: number;
  data: Uint8Array | Uint8ClampedArray;
}

export type Rgb = readonly [number, number, number];

/** A raster filled with one opaque colour, or transparent without one. */
export function createRaster(width: number, height: number, fill?: Rgb): Raster {
  const data = new Uint8Array(width * height * 4);
  if (fill)
    for (let i = 0; i < data.length; i += 4) {
      data[i] = fill[0];
      data[i + 1] = fill[1];
      data[i + 2] = fill[2];
      data[i + 3] = 255;
    }
  return { width, height, data };
}

/** A rectangle of a raster, such as one sprite in an atlas page. */
export interface Region {
  x: number;
  y: number;
  width: number;
  height: number;
}

/**
 * Draws `region` of `src` into `dest` with its top-left at (`dx`, `dy`), each
 * source pixel becoming `scale` × `scale` pixels (`scale` may be below 1 for
 * high-detail art drawn smaller: nearest sampling either way). Art has hard alpha
 * (ART_DIRECTION.md §6): a pixel replaces what is below it or is skipped.
 */
export function blit(dest: Raster, src: Raster, region: Region, dx: number, dy: number, scale = 1) {
  const w = Math.round(region.width * scale);
  const h = Math.round(region.height * scale);
  const x0 = Math.max(0, Math.round(dx));
  const y0 = Math.max(0, Math.round(dy));
  const x1 = Math.min(dest.width, Math.round(dx) + w);
  const y1 = Math.min(dest.height, Math.round(dy) + h);
  for (let y = y0; y < y1; y++) {
    const sy = region.y + Math.min(region.height - 1, Math.floor((y - Math.round(dy)) / scale));
    for (let x = x0; x < x1; x++) {
      const sx = region.x + Math.min(region.width - 1, Math.floor((x - Math.round(dx)) / scale));
      const s = (sy * src.width + sx) * 4;
      if (src.data[s + 3]! < 128) continue;
      const d = (y * dest.width + x) * 4;
      dest.data[d] = src.data[s]!;
      dest.data[d + 1] = src.data[s + 1]!;
      dest.data[d + 2] = src.data[s + 2]!;
      dest.data[d + 3] = 255;
    }
  }
}

/** Draws `src` over `dest` at (`dx`, `dy`) with normal alpha blending (light overlays). */
export function blend(dest: Raster, src: Raster, dx: number, dy: number) {
  for (let y = Math.max(0, dy); y < Math.min(dest.height, dy + src.height); y++)
    for (let x = Math.max(0, dx); x < Math.min(dest.width, dx + src.width); x++) {
      const s = ((y - dy) * src.width + (x - dx)) * 4;
      const a = src.data[s + 3]! / 255;
      if (a === 0) continue;
      const d = (y * dest.width + x) * 4;
      for (let c = 0; c < 3; c++)
        dest.data[d + c] = Math.round(src.data[s + c]! * a + dest.data[d + c]! * (1 - a));
    }
}

type Point = readonly [number, number];

/** Fills a convex polygon (screen pixels of `dest`) with one colour; pixel centres inside. */
export function fillPolygon(dest: Raster, points: readonly Point[], color: Rgb) {
  const ys = points.map((p) => p[1]);
  const y0 = Math.max(0, Math.floor(Math.min(...ys)));
  const y1 = Math.min(dest.height, Math.ceil(Math.max(...ys)));
  for (let y = y0; y < y1; y++) {
    const cy = y + 0.5;
    let lo = Infinity;
    let hi = -Infinity;
    for (let i = 0; i < points.length; i++) {
      const [ax, ay] = points[i]!;
      const [bx, by] = points[(i + 1) % points.length]!;
      if (ay === by || cy < Math.min(ay, by) || cy > Math.max(ay, by)) continue;
      const x = ax + ((cy - ay) * (bx - ax)) / (by - ay);
      lo = Math.min(lo, x);
      hi = Math.max(hi, x);
    }
    for (let x = Math.max(0, Math.round(lo)); x < Math.min(dest.width, Math.round(hi)); x++) {
      const d = (y * dest.width + x) * 4;
      dest.data[d] = color[0];
      dest.data[d + 1] = color[1];
      dest.data[d + 2] = color[2];
      dest.data[d + 3] = 255;
    }
  }
}

/**
 * Draws a triangle of `dest` textured from `src`: each destination pixel centre
 * inside the triangle takes the nearest source pixel at its barycentric position
 * between the three source points. `sample` may return null to skip a pixel.
 */
export function texturedTriangle(
  dest: Raster,
  d: readonly [Point, Point, Point],
  s: readonly [Point, Point, Point],
  sample: (u: number, v: number) => number | null,
) {
  const [[x0, y0], [x1, y1], [x2, y2]] = d;
  const area = (x1 - x0) * (y2 - y0) - (x2 - x0) * (y1 - y0);
  if (area === 0) return;
  const minX = Math.max(0, Math.floor(Math.min(x0, x1, x2)));
  const maxX = Math.min(dest.width, Math.ceil(Math.max(x0, x1, x2)));
  const minY = Math.max(0, Math.floor(Math.min(y0, y1, y2)));
  const maxY = Math.min(dest.height, Math.ceil(Math.max(y0, y1, y2)));
  // A hair of tolerance, so triangles sharing an edge leave no gap between them.
  const eps = -1e-6;
  for (let y = minY; y < maxY; y++)
    for (let x = minX; x < maxX; x++) {
      const px = x + 0.5;
      const py = y + 0.5;
      const w0 = ((x1 - px) * (y2 - py) - (x2 - px) * (y1 - py)) / area;
      const w1 = ((x2 - px) * (y0 - py) - (x0 - px) * (y2 - py)) / area;
      const w2 = 1 - w0 - w1;
      if (w0 < eps || w1 < eps || w2 < eps) continue;
      const u = w0 * s[0][0] + w1 * s[1][0] + w2 * s[2][0];
      const v = w0 * s[0][1] + w1 * s[1][1] + w2 * s[2][1];
      const offset = sample(u, v);
      if (offset === null) continue;
      const o = (y * dest.width + x) * 4;
      dest.data[o] = offset >>> 16;
      dest.data[o + 1] = (offset >>> 8) & 0xff;
      dest.data[o + 2] = offset & 0xff;
      dest.data[o + 3] = 255;
    }
}
