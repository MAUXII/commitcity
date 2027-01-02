import { Container, FillPattern, Graphics, Matrix, type Texture } from "pixi.js";
import {
  type Orientation,
  type RenderItem,
  type TileSize,
  inverseOrientation,
  rotateTile,
  screenToWorld,
  worldToScreen,
} from "@/core/view";

/** How far the land runs on beyond the map, in tiles: past any view. */
const FAR = 400;
/**
 * Past the land drawn, the terrain is sampled in cells of `CELL` tiles out to
 * `NEAR` tiles, so coasts and rivers run on unbroken, then in cells of
 * `FAR_CELL` tiles to the horizon, where a tile is a few pixels.
 */
const CELL = 2;
const NEAR = 96;
const FAR_CELL = 16;

type Class = "land" | "water";

/**
 * The world does not end at the map: beyond each edge the land or water at that
 * edge runs on to the horizon, so the city never floats on a dark board. Each
 * run of edge tiles of one class (land or water) extends outward as a strip, and
 * each corner fills from its corner tile; the strips repeat a ground tile
 * texture aligned to the tile grid, so they meet the map without a seam.
 */
export function buildBackdrop(
  ground: readonly RenderItem[],
  tile: TileSize,
  pattern: (c: Class) => { texture: Texture; density: number } | undefined,
  terrain?: { water: (x: number, y: number) => unknown; orientation: Orientation },
): Container {
  const backdrop = new Container();
  if (ground.length === 0) return backdrop;
  const classes = new Map<string, Class>();
  let [minX, minY, maxX, maxY] = [Infinity, Infinity, -Infinity, -Infinity];
  for (const item of ground) {
    const p = screenToWorld({ x: item.screenX, y: item.screenY }, tile);
    const x = Math.round(p.x);
    const y = Math.round(p.y);
    classes.set(`${x},${y}`, item.textureKey.startsWith("water/") ? "water" : "land");
    minX = Math.min(minX, x);
    minY = Math.min(minY, y);
    maxX = Math.max(maxX, x);
    maxY = Math.max(maxY, y);
  }
  const classAt = (x: number, y: number): Class => classes.get(`${x},${y}`) ?? "land";
  /**
   * The class an edge tile carries on past the map: water only where open water
   * reaches the edge (a sea or a wide lake, water for `OPEN` tiles inward), so a
   * river or brook leaving the map does not swell into a sea.
   */
  const OPEN = 6;
  const edgeClass = (x: number, y: number, dx: number, dy: number): Class => {
    for (let k = 0; k < OPEN; k++) if (classAt(x + k * dx, y + k * dy) !== "water") return "land";
    return "water";
  };

  // One Graphics per class, its polygons filled with the class's ground tile as a
  // pattern aligned to the tile grid, so the strips meet the map without a seam
  // and cost no masks.
  const layers = new Map<Class, { g: Graphics; fill: FillPattern }>();
  const layer = (c: Class) => {
    let l = layers.get(c);
    if (!l) {
      const pat = pattern(c);
      if (!pat) return undefined;
      const fill = new FillPattern(pat.texture, "repeat");
      // A tile's sprite starts half a tile left of its top vertex, at world (0, 0) for tile 0.
      fill.setTransform(
        new Matrix().scale(1 / pat.density, 1 / pat.density).translate(-tile.width / 2, 0),
      );
      l = { g: new Graphics(), fill };
      layers.set(c, l);
      backdrop.addChild(l.g);
    }
    return l;
  };

  /** Fills the tile-space rectangle [x0, x1) × [y0, y1) with a class's texture. */
  const fill = (c: Class, x0: number, y0: number, x1: number, y1: number) => {
    const l = layer(c);
    if (!l) return;
    const corners = [
      worldToScreen({ x: x0, y: y0 }, tile),
      worldToScreen({ x: x1, y: y0 }, tile),
      worldToScreen({ x: x1, y: y1 }, tile),
      worldToScreen({ x: x0, y: y1 }, tile),
    ];
    l.g.poly(corners.flatMap((p) => [p.x, p.y])).fill(l.fill);
  };

  if (terrain) {
    // The terrain itself runs on: each cell takes the natural water or land at
    // its centre, so a coast keeps its line and a river flows on to the horizon.
    const back = inverseOrientation(terrain.orientation);
    const waterAt = (vx: number, vy: number) => {
      const w = rotateTile({ x: Math.floor(vx), y: Math.floor(vy) }, back);
      return terrain.water(w.x, w.y);
    };
    const tag = (w: unknown) => (w === "river" || w === "canal" ? 2 : w ? 1 : 0);
    // Near: one sample a cell. Land counts only where it joins the land drawn
    // (across rivers too), so islets past it, which have no beaches there, do
    // not show as green blocks in the sea.
    const gx = minX - NEAR;
    const gy = minY - NEAR;
    const cols = Math.ceil((maxX + 1 + NEAR - gx) / CELL);
    const rows = Math.ceil((maxY + 1 + NEAR - gy) / CELL);
    const INNER = 3;
    const cell = new Uint8Array(cols * rows); // 0 land, 1 open water, 2 river, 3 drawn
    for (let j = 0; j < rows; j++)
      for (let i = 0; i < cols; i++) {
        // Drawn: the cell lies wholly on the land drawn (which covers it).
        const x = gx + i * CELL;
        const y = gy + j * CELL;
        cell[j * cols + i] =
          x >= minX && x + CELL <= maxX + 1 && y >= minY && y + CELL <= maxY + 1
            ? INNER
            : tag(waterAt(x + CELL / 2, y + CELL / 2));
      }
    const mainland = new Uint8Array(cols * rows);
    const queue: number[] = [];
    const steps = [1, -1, cols, -cols];
    const near = (k: number, d: number) => {
      const i = k % cols;
      if ((d === 1 && i === cols - 1) || (d === -1 && i === 0)) return -1;
      const n = k + d;
      return n >= 0 && n < cell.length ? n : -1;
    };
    for (let k = 0; k < cell.length; k++) {
      if (cell[k] === INNER || cell[k] === 1) continue;
      if (steps.some((d) => near(k, d) >= 0 && cell[near(k, d)] === INNER)) {
        mainland[k] = 1;
        queue.push(k);
      }
    }
    for (let h = 0; h < queue.length; h++)
      for (const d of steps) {
        const n = near(queue[h]!, d);
        if (n < 0 || mainland[n] || cell[n] === INNER || cell[n] === 1) continue;
        mainland[n] = 1;
        queue.push(n);
      }
    for (let j = 0; j < rows; j++) {
      let run: { c: Class; from: number } | null = null;
      const y0 = gy + j * CELL;
      const flush = (to: number) => {
        if (run) fill(run.c, gx + run.from * CELL, y0, gx + to * CELL, y0 + CELL);
        run = null;
      };
      for (let i = 0; i < cols; i++) {
        const k = j * cols + i;
        if (cell[k] === INNER) {
          flush(i);
          continue;
        }
        const c: Class = cell[k] === 0 && mainland[k] ? "land" : "water";
        if (run && (run as { c: Class }).c !== c) flush(i);
        run ??= { c, from: i };
      }
      flush(cols);
    }
    // Far: a coarse cell is water wherever the sea or a lake reaches into it.
    const classOf = (x0: number, y0: number, x1: number, y1: number): Class => {
      const qx = (x1 - x0) / 4;
      const qy = (y1 - y0) / 4;
      const cx = (x0 + x1) / 2;
      const cy = (y0 + y1) / 2;
      for (const [dx, dy] of [
        [0, 0],
        [-qx, -qy],
        [qx, -qy],
        [-qx, qy],
        [qx, qy],
      ] as const)
        if (tag(waterAt(cx + dx, cy + dy)) === 1) return "water";
      return "land";
    };
    const cells = (x0: number, y0: number, x1: number, y1: number) => {
      for (let y = y0; y < y1; y += FAR_CELL) {
        const yb = Math.min(y1, y + FAR_CELL);
        let run: { c: Class; from: number } | null = null;
        for (let x = x0; x < x1; x += FAR_CELL) {
          const c = classOf(x, y, Math.min(x1, x + FAR_CELL), yb);
          if (run && run.c !== c) {
            fill(run.c, run.from, y, x, yb);
            run = null;
          }
          run ??= { c, from: x };
        }
        if (run) fill(run.c, run.from, y, x1, yb);
      }
    };
    const inner = { x0: gx, y0: gy, x1: gx + cols * CELL, y1: gy + rows * CELL };
    const outer = {
      x0: minX - FAR,
      y0: minY - FAR,
      x1: maxX + 1 + FAR,
      y1: maxY + 1 + FAR,
    };
    cells(outer.x0, outer.y0, outer.x1, inner.y0);
    cells(outer.x0, inner.y1, outer.x1, outer.y1);
    cells(outer.x0, inner.y0, inner.x0, inner.y1);
    cells(inner.x1, inner.y0, outer.x1, inner.y1);
    return backdrop;
  }

  /** Runs of one class along an edge, from `from` to `to` inclusive. */
  const runs = (from: number, to: number, at: (i: number) => Class) => {
    const out: [Class, number, number][] = [];
    for (let i = from; i <= to; i++) {
      const c = at(i);
      const last = out[out.length - 1];
      if (last && last[0] === c) last[2] = i;
      else out.push([c, i, i]);
    }
    // A narrow run of water is a river mouth, not open water: land carries on.
    for (const run of out) if (run[0] === "water" && run[2] - run[1] + 1 < OPEN) run[0] = "land";
    // A narrow spit of land between open water ends at the map: the sea carries on.
    out.forEach((run, i) => {
      const [before, after] = [out[i - 1], out[i + 1]];
      if (
        run[0] === "land" &&
        run[2] - run[1] + 1 < OPEN &&
        (before?.[0] ?? "water") === "water" &&
        (after?.[0] ?? "water") === "water" &&
        (before || after)
      )
        run[0] = "water";
    });
    return out;
  };
  for (const [c, a, b] of runs(minY, maxY, (y) => edgeClass(maxX, y, -1, 0)))
    fill(c, maxX + 1, a, maxX + 1 + FAR, b + 1);
  for (const [c, a, b] of runs(minY, maxY, (y) => edgeClass(minX, y, 1, 0)))
    fill(c, minX - FAR, a, minX, b + 1);
  for (const [c, a, b] of runs(minX, maxX, (x) => edgeClass(x, maxY, 0, -1)))
    fill(c, a, maxY + 1, b + 1, maxY + 1 + FAR);
  for (const [c, a, b] of runs(minX, maxX, (x) => edgeClass(x, minY, 0, 1)))
    fill(c, a, minY - FAR, b + 1, minY);
  fill(
    edgeClass(maxX, maxY, -1, 0) === "water" && edgeClass(maxX, maxY, 0, -1) === "water"
      ? "water"
      : "land",
    maxX + 1,
    maxY + 1,
    maxX + 1 + FAR,
    maxY + 1 + FAR,
  );
  fill(
    edgeClass(minX, minY, 1, 0) === "water" && edgeClass(minX, minY, 0, 1) === "water"
      ? "water"
      : "land",
    minX - FAR,
    minY - FAR,
    minX,
    minY,
  );
  fill(
    edgeClass(maxX, minY, -1, 0) === "water" && edgeClass(maxX, minY, 0, 1) === "water"
      ? "water"
      : "land",
    maxX + 1,
    minY - FAR,
    maxX + 1 + FAR,
    minY,
  );
  fill(
    edgeClass(minX, maxY, 1, 0) === "water" && edgeClass(minX, maxY, 0, -1) === "water"
      ? "water"
      : "land",
    minX - FAR,
    maxY + 1,
    minX,
    maxY + 1 + FAR,
  );
  return backdrop;
}
