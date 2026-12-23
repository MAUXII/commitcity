import { Container, FillPattern, Graphics, Matrix, type Texture } from "pixi.js";
import { type RenderItem, type TileSize, screenToWorld, worldToScreen } from "@/core/view";

/** How far the land runs on beyond the map, in tiles: past any view. */
const FAR = 400;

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
