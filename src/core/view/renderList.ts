import type { CityModel, Decoration, GroundTile, RoadTile } from "@/core/model";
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
   * Objects only: a piece of raised ground drawn again among the objects (its
   * tile's texture over `corners`, and its walls), so that it hides the foot of
   * a building standing lower behind it.
   */
  cap?: { walls: Wall[] };
}

/**
 * A retaining wall: the vertical face between a tile and a lower tile in front
 * of it (view +x or +y). Points are screen pixels at 1×: the top edge from left
 * to right, then the bottom edge from right to left.
 */
export interface Wall {
  points: [number, number, number, number, number, number, number, number];
  /** Which way it faces on screen: "left" faces the light, "right" is in shade. */
  face: "left" | "right";
}

/** How high the bridge sprites draw their deck over the tile's ground diamond, in world pixels. */
export const BRIDGE_RISE = 8;

export interface RenderList {
  ground: RenderItem[];
  /**
   * What stands under the roads: the deck and arch of each bridge tile, drawn
   * over the water and under the road surface. Bottom-anchored like objects.
   */
  under: RenderItem[];
  roads: RenderItem[];
  /** Retaining walls, drawn over the ground and roads, under the objects. */
  walls: Wall[];
  objects: RenderItem[];
  /** Decorations of the land around the map, back to front; drawn behind `objects`. */
  far: RenderItem[];
}

/** Land around the map that is drawn with it (generation/outskirts.ts). */
export interface Surroundings {
  ground: readonly GroundTile[];
  /** Roads out of town past the map's edge (generation/routes.ts). */
  roads?: readonly RoadTile[];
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
  // Heights. Natural ground slopes: a corner of it is as high as the average of
  // the tiles that share it. A terrace (a lot, a park) is flat at its own level,
  // and a road is level across and climbs along its length: a corner of it is
  // the average of the road tiles that share it. Where two tiles then disagree
  // along their common edge, a retaining wall fills the step.
  const vk = (x: number, y: number) => `${x},${y}`;
  const heights = new Map<string, number>();
  const level = new Set<string>();
  for (const { item, view } of groundTiles) {
    if (item.h) heights.set(vk(view.x, view.y), item.h);
    if (item.level) level.add(vk(view.x, view.y));
  }
  const allRoads = around?.roads ? [...model.roads, ...around.roads] : model.roads;
  const roadHeights = new Map<string, number>();
  for (const r of allRoads) {
    const v = rotateTile(r, orientation);
    roadHeights.set(vk(v.x, v.y), r.h ?? 0);
  }
  // A road over water is a bridge: its deck is level, and the road on each bank
  // ramps up to it.
  const bridges = new Set([...roadHeights.keys()].filter((k) => waterTiles.has(k)));
  const corner = (x: number, y: number) =>
    ((heights.get(vk(x - 1, y - 1)) ?? 0) +
      (heights.get(vk(x, y - 1)) ?? 0) +
      (heights.get(vk(x - 1, y)) ?? 0) +
      (heights.get(vk(x, y)) ?? 0)) /
    4;
  const roadCorner = (x: number, y: number) => {
    let sum = 0;
    let n = 0;
    let deck = -Infinity;
    for (const k of [vk(x - 1, y - 1), vk(x, y - 1), vk(x - 1, y), vk(x, y)]) {
      const h = roadHeights.get(k);
      if (h === undefined) continue;
      if (bridges.has(k)) deck = Math.max(deck, h);
      sum += h;
      n++;
    }
    return deck > -Infinity ? deck : sum / n;
  };
  const anyHeight = heights.size > 0 || [...roadHeights.values()].some((h) => h !== 0);
  const cornerCache = new Map<string, [number, number, number, number] | null>();
  const cornersOf = (x: number, y: number): [number, number, number, number] | null => {
    if (!anyHeight) return null;
    const k = vk(x, y);
    const hit = cornerCache.get(k);
    if (hit !== undefined) return hit;
    let c: [number, number, number, number];
    const road = roadHeights.get(k);
    if (road !== undefined && bridges.has(k)) c = [road, road, road, road];
    // Water lies flat at sea level, so the walls beside it reach down to it.
    else if (waterTiles.has(k)) c = [0, 0, 0, 0];
    else if (road !== undefined)
      c = [roadCorner(x, y), roadCorner(x + 1, y), roadCorner(x + 1, y + 1), roadCorner(x, y + 1)];
    else if (level.has(k)) {
      const h = heights.get(k) ?? 0;
      c = [h, h, h, h];
    } else c = [corner(x, y), corner(x + 1, y), corner(x + 1, y + 1), corner(x, y + 1)];
    const out = c.some((h) => h !== 0) ? c : null;
    cornerCache.set(k, out);
    return out;
  };
  /** Height of the ground under a tile's center. */
  const lift = (x: number, y: number) => {
    const c = cornersOf(x, y);
    return c ? Math.round((c[0] + c[1] + c[2] + c[3]) / 4) : 0;
  };

  // Retaining walls on the faces turned to the camera: a tile's front edges
  // (toward view +x and +y) where the tile in front is lower.
  const tiles = new Set(groundTiles.map(({ view }) => vk(view.x, view.y)));
  const wallsOf = (x: number, y: number): Wall[] => {
    const out: Wall[] = [];
    // A bridge's sides are its sprite's (`under`).
    if (bridges.has(vk(x, y))) return out;
    const a = cornersOf(x, y) ?? [0, 0, 0, 0];
    const top = worldToScreen({ x, y }, tile);
    const w = tile.width / 2;
    const h = tile.height / 2;
    const right = { x: top.x + w, y: top.y + h };
    const bottom = { x: top.x, y: top.y + 2 * h };
    const left = { x: top.x - w, y: top.y + h };
    if (tiles.has(vk(x + 1, y))) {
      const b = cornersOf(x + 1, y) ?? [0, 0, 0, 0];
      // A's right and bottom corners over B's top and left corners.
      const d1 = a[1] - b[0];
      const d2 = a[2] - b[3];
      if (Math.max(d1, d2) >= 1)
        out.push({
          points: [
            bottom.x,
            bottom.y - a[2],
            right.x,
            right.y - a[1],
            right.x,
            right.y - Math.min(a[1], b[0]),
            bottom.x,
            bottom.y - Math.min(a[2], b[3]),
          ],
          face: "right",
        });
    }
    if (tiles.has(vk(x, y + 1))) {
      const c = cornersOf(x, y + 1) ?? [0, 0, 0, 0];
      // A's left and bottom corners over C's top and right corners.
      const d1 = a[3] - c[0];
      const d2 = a[2] - c[1];
      if (Math.max(d1, d2) >= 1)
        out.push({
          points: [
            left.x,
            left.y - a[3],
            bottom.x,
            bottom.y - a[2],
            bottom.x,
            bottom.y - Math.min(a[2], c[1]),
            left.x,
            left.y - Math.min(a[3], c[0]),
          ],
          face: "left",
        });
    }
    return out;
  };
  const walls: Wall[] = [];
  for (const { view } of groundTiles) walls.push(...wallsOf(view.x, view.y));

  const ground = groundTiles.map(({ item, view }, depth): RenderItem => {
    const screen = worldToScreen(view, tile);
    // Water stays at its level, under a bridge too.
    const corners = item.kind === "water" ? null : cornersOf(view.x, view.y);
    if (corners)
      return {
        layer: "ground",
        textureKey: `ground/${item.kind}/${item.variant}`,
        screenX: screen.x,
        screenY: screen.y,
        depth,
        corners,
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

  const roadTiles = flat(allRoads);
  const roadSet = new Set(roadTiles.map(({ view }) => `${view.x},${view.y}`));
  const roads = roadTiles.map(({ view }, depth): RenderItem => {
    const screen = worldToScreen(view, tile);
    const mask = roadMask(view, roadSet);
    const item: RenderItem = {
      layer: "road",
      textureKey: roadKey(mask),
      screenX: screen.x,
      screenY: screen.y,
      depth,
    };
    const corners = cornersOf(view.x, view.y);
    if (corners) item.corners = corners;
    return item;
  });

  // A bridge tile: its deck and arch under the road surface, its near parapet
  // among the objects. The sprites run along the bridge's view axis.
  const bridgeAxis = (x: number, y: number) =>
    roadSet.has(vk(x + 1, y)) || roadSet.has(vk(x - 1, y)) ? 0 : 1;
  const under = roadTiles
    .filter(({ view }) => bridges.has(vk(view.x, view.y)))
    .map(({ view }, depth): RenderItem => {
      const anchor = footprintAnchor({ x: view.x, y: view.y, size: 1 }, tile);
      return {
        layer: "road",
        textureKey: structureKey("bridge", "back", bridgeAxis(view.x, view.y)),
        screenX: anchor.x,
        screenY: anchor.y - ((roadHeights.get(vk(view.x, view.y)) ?? 0) - BRIDGE_RISE),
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
    ...[...bridges].map((k): ObjectEntry => {
      const [x, y] = k.split(",").map(Number) as [number, number];
      return {
        id: `s:${k}`,
        footprint: { x, y, size: 1 },
        textureKey: structureKey("bridge", "front", bridgeAxis(x, y)),
      };
    }),
  ];
  // Things on a hillside stand on the ground under their footprint's center; a
  // building stands level on its terrace.
  const baseOf = (entry: ObjectEntry) => {
    const f = entry.footprint as Footprint;
    if (entry.id.startsWith("s:")) return lift(f.x, f.y) - BRIDGE_RISE;
    return entry.id.startsWith("b:") || f.size === 1
      ? lift(f.x, f.y)
      : Math.round(corner(f.x + f.size / 2, f.y + f.size / 2));
  };
  // Raised ground in front of a building hides its foot: such tiles are drawn
  // again among the objects, after the building. A tile k steps in front is
  // drawn k - 1 half tiles lower on screen, so it must be that much higher.
  const textureOf = new Map<string, string>();
  ground.forEach((g, i) => {
    const v = groundTiles[i]!.view;
    textureOf.set(vk(v.x, v.y), g.textureKey);
  });
  roads.forEach((r, i) =>
    textureOf.set(vk(roadTiles[i]!.view.x, roadTiles[i]!.view.y), r.textureKey),
  );
  const occupied = new Set<string>();
  for (const e of entries) {
    const f = e.footprint as Footprint;
    for (let dx = 0; dx < f.size; dx++)
      for (let dy = 0; dy < f.size; dy++) occupied.add(vk(f.x + dx, f.y + dy));
  }
  const caps = new Map<string, ObjectEntry>();
  for (const e of entries) {
    if (!e.id.startsWith("b:")) continue;
    const f = e.footprint as Footprint;
    const base = baseOf(e);
    for (let k = 1; k <= 4; k++) {
      const band: [number, number][] = [];
      for (let j = -k; j < f.size + k; j++) band.push([f.x + f.size - 1 + k, f.y + j]);
      for (let i = -k; i < f.size - 1 + k; i++) band.push([f.x + i, f.y + f.size - 1 + k]);
      for (const [x, y] of band) {
        const key = vk(x, y);
        if (caps.has(key) || occupied.has(key) || !textureOf.has(key)) continue;
        const c = cornersOf(x, y);
        if (!c || Math.max(...c) - base <= (tile.height / 2) * (k - 1) + 1) continue;
        caps.set(key, {
          id: `c:${key}`,
          footprint: { x, y, size: 1 },
          textureKey: textureOf.get(key)!,
        });
      }
    }
  }
  entries.push(...caps.values());
  const objects = sortByDepth(entries).map((entry, depth): RenderItem => {
    const f = entry.footprint as Footprint;
    if (entry.id.startsWith("c:")) {
      const screen = worldToScreen(f, tile);
      return {
        layer: "object",
        textureKey: entry.textureKey,
        screenX: screen.x,
        screenY: screen.y,
        depth,
        corners: cornersOf(f.x, f.y)!,
        cap: { walls: wallsOf(f.x, f.y) },
      };
    }
    const anchor = footprintAnchor(f, tile);
    const item: RenderItem = {
      layer: "object",
      textureKey: entry.textureKey,
      screenX: anchor.x,
      screenY: anchor.y - baseOf(entry),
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

  return { ground, under, roads, walls, objects, far };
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

/** A structure's sprite: its part, along view axis 0 (x) or 1 (y). */
export function structureKey(id: string, part: "back" | "front", axis: 0 | 1): string {
  return `structure/${id}/${part}/${axis}`;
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
