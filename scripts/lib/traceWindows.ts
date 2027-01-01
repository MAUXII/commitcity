// Traces the windows of an imported building sprite, for its night-lights
// overlay (ART_DIRECTION.md §11). The city's own finder (core/assets/lights.ts)
// only trusts dark, bluish glass framed by brighter wall, so buildings whose
// glass is pale, grey or lighter than the wall stay dark. Offline we can afford
// to try every glass colour a sprite has: for each of its common colours, the
// small upright islands of that colour that a clearly different colour frames,
// kept when islands of one size repeat and line up like windows do. The colours
// whose islands line up best are the building's glass.
import { type Pane, type RgbaImage } from "../../src/core/assets";

export interface TraceOptions {
  /** How far (RGB distance) a pixel may be from a glass colour and still be glass. */
  spread?: number;
  /** How different (RGB distance) most of a pane's frame must be. */
  frame?: number;
  /** Fewest aligned panes a colour needs to count as glass. */
  minPanes?: number;
  /**
   * What glass looks like: "auto" tries the sprite's common colours; "blue"
   * takes every clearly blue pixel (textured curtain walls and ribbons, whose
   * glass has no one colour).
   */
  glass?: "auto" | "blue";
  /** Largest pane box, in sprite pixels. */
  maxWidth?: number;
  maxHeight?: number;
}

type Found = { pane: Pane; x: number; y: number; w: number; h: number; strip?: boolean };

const dist = (d: RgbaImage["data"], i: number, c: readonly number[]) =>
  Math.hypot(d[i]! - c[0]!, d[i + 1]! - c[1]!, d[i + 2]! - c[2]!);

/** The sprite's common colours, most common first: means of 4-bit buckets. */
function commonColors(image: RgbaImage, count: number): number[][] {
  const buckets = new Map<number, [number, number, number, number]>();
  const { data } = image;
  for (let i = 0; i < data.length; i += 4) {
    if (data[i + 3] !== 255) continue;
    const key = ((data[i]! >> 4) << 8) | ((data[i + 1]! >> 4) << 4) | (data[i + 2]! >> 4);
    const b = buckets.get(key) ?? [0, 0, 0, 0];
    b[0] += data[i]!;
    b[1] += data[i + 1]!;
    b[2] += data[i + 2]!;
    b[3]++;
    buckets.set(key, b);
  }
  return [...buckets.entries()]
    .sort((a, b) => b[1][3] - a[1][3] || a[0] - b[0])
    .slice(0, count)
    .map(([, b]) => [b[0] / b[3], b[1] / b[3], b[2] / b[3]]);
}

const lum = (d: RgbaImage["data"], i: number) => 0.3 * d[i]! + 0.59 * d[i + 1]! + 0.11 * d[i + 2]!;

/** Islands of glass (pixels `isGlass` accepts) shaped and framed like window panes. */
function islands(
  image: RgbaImage,
  isGlass: (i: number) => boolean,
  o: Required<TraceOptions>,
): Found[] {
  const { width, height, data } = image;
  const inGlass = (p: number) => data[p * 4 + 3] === 255 && isGlass(p * 4);
  const seen = new Uint8Array(width * height);
  const found: Found[] = [];
  for (let start = 0; start < width * height; start++) {
    if (seen[start] || !inGlass(start)) continue;
    const pane: Pane = [];
    const queue = [start];
    seen[start] = 1;
    let [x0, x1, y0, y1] = [width, 0, height, 0];
    let big = false;
    while (queue.length) {
      const p = queue.pop()!;
      pane.push(p);
      const x = p % width;
      const y = (p - x) / width;
      x0 = Math.min(x0, x);
      x1 = Math.max(x1, x);
      y0 = Math.min(y0, y);
      y1 = Math.max(y1, y);
      if (pane.length > 4000) big = true;
      for (const [nx, ny] of [
        [x + 1, y],
        [x - 1, y],
        [x, y + 1],
        [x, y - 1],
      ] as const) {
        if (nx < 0 || ny < 0 || nx >= width || ny >= height) continue;
        const n = ny * width + nx;
        if (seen[n] || !inGlass(n)) continue;
        seen[n] = 1;
        queue.push(n);
      }
    }
    const w = x1 - x0 + 1;
    const h = y1 - y0 + 1;
    if (big) continue;
    // A ribbon window: a long band along a wall, no taller than a window in
    // any column.
    let strip = false;
    if (w > o.maxWidth) {
      const tall = new Map<number, number>();
      for (const p of pane) tall.set(p % width, (tall.get(p % width) ?? 0) + 1);
      const most = Math.max(...tall.values());
      strip = w >= 12 && most <= 8 && tall.size >= w * 0.9 && pane.length >= w * 2;
      if (!strip) continue;
    } else if (h > o.maxHeight || w < 2 || h < 3 || h < w - 1) continue;
    else if (pane.length < Math.max(6, w * h * 0.6)) continue;
    const inPane = new Set(pane);
    let border = 0;
    let framed = 0;
    let glassLum = 0;
    let frameLum = 0;
    let green = 0;
    let open = false;
    for (const p of pane) {
      const x = p % width;
      const y = (p - x) / width;
      glassLum += lum(data, p * 4);
      for (const [nx, ny] of [
        [x + 1, y],
        [x - 1, y],
        [x, y + 1],
        [x, y - 1],
      ] as const) {
        const n = ny * width + nx;
        if (nx < 0 || ny < 0 || nx >= width || ny >= height || data[n * 4 + 3] !== 255) {
          open = true;
          continue;
        }
        if (inPane.has(n)) continue;
        border++;
        const [r, g, b] = [data[n * 4]!, data[n * 4 + 1]!, data[n * 4 + 2]!];
        if ((g > r + 8 && g > b + 8) || (r > g + 25 && b > g + 15)) green++;
        const gap = Math.hypot(
          data[n * 4]! - data[p * 4]!,
          data[n * 4 + 1]! - data[p * 4 + 1]!,
          data[n * 4 + 2]! - data[p * 4 + 2]!,
        );
        if (!isGlass(n * 4) && gap >= o.frame) framed++;
        frameLum += lum(data, n * 4);
      }
    }
    if (open || green > border * 0.3 || framed < border * 0.75) continue;
    // A ribbon is dark glass between lighter bands; a light band between
    // dark ribbons is the wall.
    if (strip && glassLum / pane.length > frameLum / border - 20) continue;
    found.push({ pane: pane.sort((a, b) => a - b), x: x0, y: y0, w, h, strip });
  }
  return found;
}

/** The width of one room along a ribbon window, in sprite pixels. */
const ROOM = 7;

/**
 * Ribbon windows stacked floor above floor (at least three overlapping), each
 * cut into rooms along its length so they light a room at a time.
 */
function ribbons(found: Found[], width: number): Found[] {
  const strips = found.filter((f) => f.strip);
  const out: Found[] = [];
  for (const a of strips) {
    const stacked = strips.filter(
      (b) => b !== a && b.x < a.x + a.w && a.x < b.x + b.w && b.y !== a.y,
    ).length;
    if (stacked < 2) continue;
    const rooms = new Map<number, Pane>();
    for (const p of a.pane) {
      const k = Math.floor(((p % width) - a.x) / ROOM);
      let room = rooms.get(k);
      if (!room) rooms.set(k, (room = []));
      room.push(p);
    }
    for (const [k, pane] of rooms)
      if (pane.length >= 6) out.push({ pane, x: a.x + k * ROOM, y: a.y, w: ROOM, h: a.h });
  }
  return out;
}

/**
 * Panes on a grid, as windows are: at least three others of the pane's size
 * (within a pixel), one above or below it (a floor away) and one along its
 * wall. Speckles of a texture seldom line up both ways.
 */
function repeating(found: Found[]): Found[] {
  return found.filter((a) => {
    const same = found.filter(
      (b) => b !== a && Math.abs(b.w - a.w) <= 1 && Math.abs(b.h - a.h) <= 1,
    );
    if (same.length < 3) return false;
    const column = same.some((b) => Math.abs(b.x - a.x) <= 1 && Math.abs(b.y - a.y) >= a.h);
    const along = same.some((b) => {
      const dx = b.x - a.x;
      const dy = b.y - a.y;
      return Math.abs(dx) >= a.w && (Math.abs(dy - dx / 2) <= 1.5 || Math.abs(dy + dx / 2) <= 1.5);
    });
    return column && along;
  });
}

/**
 * The window panes of a sprite, from every colour that makes at least
 * `minPanes` aligned panes, best colour first; a pixel belongs to one pane.
 */
export function traceWindows(image: RgbaImage, options: TraceOptions = {}): Pane[] {
  const o: Required<TraceOptions> = {
    spread: 22,
    frame: 45,
    minPanes: 4,
    maxWidth: 8,
    maxHeight: 14,
    glass: "auto",
    ...options,
  };
  const { data } = image;
  const blue = (i: number) => data[i + 2]! > data[i]! + 24 && data[i + 2]! > data[i + 1]! + 12;
  const tests =
    o.glass === "blue"
      ? [blue]
      : [...commonColors(image, 48).map((c) => (i: number) => dist(data, i, c) <= o.spread), blue];
  const byColor = tests
    .map((isGlass) => {
      const found = islands(image, isGlass, o);
      return [...repeating(found.filter((f) => !f.strip)), ...ribbons(found, image.width)];
    })
    .filter((f) => f.length >= o.minPanes)
    .sort((a, b) => b.length - a.length)
    .slice(0, 3);
  const taken = new Uint8Array(image.width * image.height);
  const panes: Found[] = [];
  for (const group of byColor)
    for (const f of group) {
      if (f.pane.some((p) => taken[p])) continue;
      for (const p of f.pane) taken[p] = 1;
      panes.push(f);
    }
  return solid(panes, image)
    .sort((a, b) => a.y - b.y || a.x - b.x)
    .map((f) => f.pane);
}

/**
 * Whole windows: a pane's holes filled (a reflection or a curtain in another
 * colour, between its pixels along a row or a column), and panes that touch
 * joined, so a window lights as one.
 */
function solid(panes: Found[], image: RgbaImage): Found[] {
  const { width, data } = image;
  const owner = new Int32Array(width * image.height).fill(-1);
  panes.forEach((f, i) => {
    // The tightest parallelogram round the pane, with upright sides and a top
    // level or along either wall (slope ±½), filled where the sprite is opaque.
    let best: number[] | null = null;
    for (const slope of [0, 0.5, -0.5]) {
      let top = Infinity;
      let bottom = -Infinity;
      let x0 = Infinity;
      let x1 = -Infinity;
      for (const p of f.pane) {
        const x = p % width;
        const k = (p - x) / width - slope * x;
        top = Math.min(top, k);
        bottom = Math.max(bottom, k);
        x0 = Math.min(x0, x);
        x1 = Math.max(x1, x);
      }
      const box: number[] = [];
      for (let x = x0; x <= x1; x++)
        for (let y = Math.ceil(top + slope * x - 1e-9); y <= bottom + slope * x + 1e-9; y++)
          if (data[(y * width + x) * 4 + 3] === 255) box.push(y * width + x);
      if (!best || box.length < best.length) best = box;
    }
    const set = new Set(f.pane);
    if (best && f.pane.length >= best.length * 0.55) for (const p of best) set.add(p);
    f.pane = [...set];
    for (const p of f.pane) if (owner[p]! < 0) owner[p] = i;
  });
  // Join panes that touch.
  const parent = panes.map((_, i) => i);
  const root = (i: number): number => (parent[i] === i ? i : (parent[i] = root(parent[i]!)));
  panes.forEach((f, i) => {
    for (const p of f.pane)
      for (const n of [p + 1, p + width]) {
        const j = owner[n];
        if (j !== undefined && j >= 0 && root(j) !== root(i)) parent[root(j)] = root(i);
      }
  });
  const joined = new Map<number, Found>();
  panes.forEach((f, i) => {
    const r = root(i);
    const into = joined.get(r);
    if (!into) joined.set(r, { ...f, pane: f.pane.filter((p) => owner[p] === i) });
    else {
      into.pane.push(...f.pane.filter((p) => owner[p] === i));
      into.x = Math.min(into.x, f.x);
      into.y = Math.min(into.y, f.y);
    }
  });
  return [...joined.values()].map((f) => ({ ...f, pane: f.pane.sort((a, b) => a - b) }));
}
