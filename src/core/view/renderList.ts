import type { CityModel, Decoration, GroundTile } from "@/core/model";
import { type DepthItem, sortByDepth } from "./depth";
import { rotateFootprint, rotateSide, rotateTile } from "./orientation";
import { footprintAnchor, worldToScreen } from "./projection";
import type { Footprint, Orientation, Side, TileSize } from "./types";

/** One sprite to draw (ARCHITECTURE.md §4.4). Lists are already in draw order. */
export interface RenderItem {
  layer: "ground" | "road" | "object";
  /** Which texture to draw; see the key helpers below for the formats. */
  textureKey: string;
  /**
   * Integer screen pixels at 1×. Ground and road items: the tile's top vertex.
   * Objects: the footprint's front vertex, where the sprite's bottom-center goes.
   */
  screenX: number;
  screenY: number;
  /** Draw order within the layer, from back to front. */
  depth: number;
  /** Repository id for hit testing; buildings only. */
  pickId?: string;
  /**
   * Ground on a slope: heights in world pixels of the tile's top, right, bottom
   * and left corners. The renderer tilts the tile between them. Absent when flat.
   */
  corners?: [number, number, number, number];
  /**
   * How the ground rises around a sloped tile, in world pixels per tile along view
   * x and y, measured over its neighbours too so the light changes smoothly.
   */
  slope?: [number, number];
}

export interface RenderList {
  ground: RenderItem[];
  roads: RenderItem[];
  objects: RenderItem[];
  /** Decorations of the land around the map, back to front; drawn behind `objects`. */
  far: RenderItem[];
}

/** Land around the map that is drawn with it (generation/outskirts.ts). */
export interface Surroundings {
  ground: readonly GroundTile[];
  decorations: readonly Decoration[];
  /** Inclusive tile bounds of the map and the land around it. */
  bounds: { minX: number; minY: number; maxX: number; maxY: number };
}

/** Neighbor bits in view space: 1 = +x, 2 = +y, 4 = -x, 8 = -y (same order as `Side`). */
export type RoadMask = number;

const SIDE_OFFSETS: readonly { x: number; y: number }[] = [
  { x: 1, y: 0 },
  { x: 0, y: 1 },
  { x: -1, y: 0 },
  { x: 0, y: -1 },
];

/**
 * CityModel + orientation → sorted render list. Pure: the renderer only creates
 * sprites for these items and never sorts or projects anything itself.
 */
export function buildRenderList(
  model: CityModel,
  orientation: Orientation,
  tile: TileSize,
  around?: Surroundings,
): RenderList {
  const flat = <T extends { x: number; y: number }>(items: readonly T[]) =>
    items
      .map((item) => ({ item, view: rotateTile(item, orientation) }))
      .sort((a, b) => a.view.y - b.view.y || a.view.x - b.view.x);

  const groundTiles = flat(around ? [...model.ground, ...around.ground] : model.ground);
  // Water is auto-tiled like roads: shores face the neighbors that are land. Past
  // the edge of the map the sea goes on (the renderer's backdrop), so only land
  // tiles of the map make a shore.
  const land = new Set(
    groundTiles
      .filter(({ item }) => item.kind !== "water")
      .map(({ view }) => `${view.x},${view.y}`),
  );
  const waterSet: TileSet = { has: (k) => !land.has(k) };
  const waterTiles = new Set(
    groundTiles
      .filter(({ item }) => item.kind === "water")
      .map(({ view }) => `${view.x},${view.y}`),
  );
  // Heights: a corner is as high as the average of the tiles that share it.
  const heights = new Map<string, number>();
  for (const { item, view } of groundTiles) if (item.h) heights.set(`${view.x},${view.y}`, item.h);
  const corner = (x: number, y: number) =>
    ((heights.get(`${x - 1},${y - 1}`) ?? 0) +
      (heights.get(`${x},${y - 1}`) ?? 0) +
      (heights.get(`${x - 1},${y}`) ?? 0) +
      (heights.get(`${x},${y}`) ?? 0)) /
    4;
  const cornersOf = (x: number, y: number): [number, number, number, number] | null => {
    if (heights.size === 0) return null;
    const c: [number, number, number, number] = [
      corner(x, y),
      corner(x + 1, y),
      corner(x + 1, y + 1),
      corner(x, y + 1),
    ];
    return c.some((h) => h !== 0) ? c : null;
  };
  const height = (x: number, y: number) => heights.get(`${x},${y}`) ?? 0;
  /** Central differences over a 3 × 3 neighbourhood: a smooth gradient. */
  const slopeAt = (x: number, y: number): [number, number] => {
    let sx = 0;
    let sy = 0;
    for (let d = -1; d <= 1; d++) {
      sx += height(x + 1, y + d) - height(x - 1, y + d);
      sy += height(x + d, y + 1) - height(x + d, y - 1);
    }
    return [sx / 6, sy / 6];
  };
  /** Height of the ground under a tile's center. */
  const lift = (x: number, y: number) => {
    const c = cornersOf(x, y);
    return c ? Math.round((c[0] + c[1] + c[2] + c[3]) / 4) : 0;
  };

  const ground = groundTiles.map(({ item, view }, depth): RenderItem => {
    const screen = worldToScreen(view, tile);
    const corners = cornersOf(view.x, view.y);
    if (corners)
      return {
        layer: "ground",
        textureKey: `ground/${item.kind}/${item.variant}`,
        screenX: screen.x,
        screenY: screen.y,
        depth,
        corners,
        slope: slopeAt(view.x, view.y),
      };
    return {
      layer: "ground",
      textureKey:
        item.kind === "water"
          ? waterKey(waterMask(view, waterSet))
          : `ground/${item.kind}/${item.variant}`,
      screenX: screen.x,
      screenY: screen.y,
      depth,
    };
  });

  const roadTiles = flat(model.roads);
  const roadSet = new Set(roadTiles.map(({ view }) => `${view.x},${view.y}`));
  const roads = roadTiles.map(({ view }, depth): RenderItem => {
    const screen = worldToScreen(view, tile);
    const mask = roadMask(view, roadSet);
    return {
      layer: "road",
      // A road over water is a bridge.
      textureKey: waterTiles.has(`${view.x},${view.y}`) ? bridgeKey(mask) : roadKey(mask),
      screenX: screen.x,
      screenY: screen.y,
      depth,
    };
  });

  interface ObjectEntry extends DepthItem {
    textureKey: string;
    pickId?: string;
  }
  const entries: ObjectEntry[] = [
    ...model.buildings.map((b): ObjectEntry => ({
      id: b.wing ? `b:${b.repoId}:${b.wing}` : `b:${b.repoId}`,
      footprint: rotateFootprint({ ...b.origin, size: b.footprint }, orientation),
      textureKey: buildingKey({
        manifestId: b.manifestId,
        view: rotateSide(b.facing, orientation),
        variant: b.variant,
        level: b.level,
      }),
      pickId: b.repoId,
    })),
    ...model.decorations.map((d): ObjectEntry => ({
      id: `d:${d.x},${d.y}`,
      footprint: rotateFootprint({ x: d.x, y: d.y, size: d.size ?? 1 }, orientation),
      textureKey: `decoration/${d.kind}/${d.variant}`,
    })),
  ];
  const objects = sortByDepth(entries).map((entry, depth): RenderItem => {
    const anchor = footprintAnchor(entry.footprint as Footprint, tile);
    // Things on a hillside stand on the ground under their footprint's center.
    const f = entry.footprint as Footprint;
    const up = entry.id.startsWith("b:")
      ? 0
      : f.size === 1
        ? lift(f.x, f.y)
        : Math.round(corner(f.x + f.size / 2, f.y + f.size / 2));
    const item: RenderItem = {
      layer: "object",
      textureKey: entry.textureKey,
      screenX: anchor.x,
      screenY: anchor.y - up,
      depth,
    };
    if (entry.pickId !== undefined) item.pickId = entry.pickId;
    return item;
  });

  // Far decorations stand on single tiles, so plain back-to-front order is exact
  // among them; they are drawn behind everything on the map.
  // Larger ones sort by their front corner.
  const far = (around?.decorations ?? [])
    .map((item) => ({ item, f: rotateFootprint({ ...item, size: item.size ?? 1 }, orientation) }))
    .sort((a, b) => a.f.x + a.f.y + 2 * a.f.size - (b.f.x + b.f.y + 2 * b.f.size) || a.f.x - b.f.x)
    .map(({ item, f }, depth): RenderItem => {
      const anchor = footprintAnchor(f, tile);
      const up =
        f.size === 1 ? lift(f.x, f.y) : Math.round(corner(f.x + f.size / 2, f.y + f.size / 2));
      return {
        layer: "object",
        textureKey: `decoration/${item.kind}/${item.variant}`,
        screenX: anchor.x,
        screenY: anchor.y - up,
        depth,
      };
    });

  return { ground, roads, objects, far };
}

/** Which of the four view-space neighbors are also roads. */
/** A set of tiles, as far as the masks need one. */
type TileSet = Pick<ReadonlySet<string>, "has">;

export function roadMask(view: { x: number; y: number }, roads: TileSet): RoadMask {
  let mask = 0;
  SIDE_OFFSETS.forEach((offset, side) => {
    if (roads.has(`${view.x + offset.x},${view.y + offset.y}`)) mask |= 1 << side;
  });
  return mask;
}

/**
 * Water's neighbour mask: the four sides as for roads, and bits 16, 32, 64, 128
 * for the diagonal neighbours (+x+y, -x+y, -x-y, +x-y) that are land while both
 * sides next to them are water: the inner corners of a shore.
 */
export function waterMask(view: { x: number; y: number }, water: TileSet): number {
  let mask = roadMask(view, water);
  const corners: [number, number, number, number][] = [
    [1, 1, 1, 2],
    [-1, 1, 2, 4],
    [-1, -1, 4, 8],
    [1, -1, 8, 1],
  ];
  corners.forEach(([dx, dy, a, b], i) => {
    if (mask & a && mask & b && !water.has(`${view.x + dx},${view.y + dy}`)) mask |= 16 << i;
  });
  return mask;
}

export function roadKey(mask: RoadMask): string {
  return `road/${mask}`;
}

export function bridgeKey(mask: RoadMask): string {
  return `bridge/${mask}`;
}

/** Water tiles use the same neighbor mask as roads, counting water neighbors. */
export function waterKey(mask: RoadMask): string {
  return `water/${mask}`;
}

export interface BuildingKey {
  manifestId: string;
  /** View of the sprite: the facing side in view space (ART_DIRECTION.md §8). */
  view: Side;
  variant: string;
  level: number;
}

/** `building/<manifestId>/view-<view>/<variant>/level-<level>` */
export function buildingKey(key: BuildingKey): string {
  return `building/${key.manifestId}/view-${key.view}/${key.variant}/level-${key.level}`;
}

export function parseBuildingKey(textureKey: string): BuildingKey | null {
  const match = /^building\/([^/]+)\/view-([0-3])\/([^/]+)\/level-(\d+)$/.exec(textureKey);
  if (!match) return null;
  return {
    manifestId: match[1]!,
    view: Number(match[2]) as Side,
    variant: match[3]!,
    level: Number(match[4]),
  };
}
